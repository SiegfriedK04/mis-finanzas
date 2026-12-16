import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createWebOsRemote, magicPacket, normalizeMac } from '../server/webos-control.mjs';
import { openStore } from '../server/db.mjs';

test('webOS recuerda TLS incluso sin emparejar y solo permite ws en otra TV sin TLS', async t => {
    const store = openStore(':memory:'), urls = [];
    t.after(() => store.db.close());
    let ofreceTLS = true;
    class Socket extends EventEmitter {
        constructor(url) {
            super();
            urls.push(url);
            queueMicrotask(() => {
                if (url.startsWith('wss:')) {
                    if (!ofreceTLS) return this.emit('error', new Error());
                    this.emit('upgrade', { socket: { getPeerCertificate: () => ({ fingerprint256: 'AA:BB' }) } });
                }
                this.emit('open');
            });
        }
        send() {
            const respuesta = ofreceTLS ? { type: 'error', id: 'register_0' }
                : { type: 'registered', payload: { 'client-key': 'prueba' } };
            this.emit('message', JSON.stringify(respuesta));
        }
        close() {}
    }
    const conectar = (ip, force) => createWebOsRemote({ store, WebSocketImpl: Socket }).connect(ip, force);
    const tv = '192.168.1.20';
    await assert.rejects(conectar(tv), /rechazó/);
    ofreceTLS = false;
    const error = { message: 'La TV no respondió por conexión segura' };
    await assert.rejects(conectar(tv, true), error);
    store.setSetting('webOsClientKeys', { '192.168.1.21': { secure: true }, '192.168.1.22': { fingerprint: 'AA:BB' } });
    await assert.rejects(conectar('192.168.1.21'), error);
    await assert.rejects(conectar('192.168.1.22'), error);
    await conectar('192.168.1.23');
    assert.deepEqual(urls, [20, 20, 21, 22, 23].map(n => `wss://192.168.1.${n}:3001`).concat('ws://192.168.1.23:3000'));
});

test('webOS uses TLS, saves sealed key, lists launch points and rejects failed commands', async () => {
    const store = openStore(':memory:'), calls = [];
    class FakeSocket extends EventEmitter {
        readyState = 1;
        constructor(url) {
            super(); calls.push(url);
            queueMicrotask(() => {
                this.emit('upgrade', {socket:{getPeerCertificate:()=>({fingerprint256:'AA:BB'})}});
                this.emit('open');
            });
        }
        send(raw, enviado) {
            const data=JSON.parse(raw); calls.push(data);
            if (data.uri?.endsWith('turnOff')) { enviado(); this.close(); return; }
            queueMicrotask(() => {
                const response = data.type==='register' ? {type:'registered',payload:{'client-key':'fake-key'}}
                    : data.uri.endsWith('listLaunchPoints') ? {id:data.id,payload:{launchPoints:[{id:'app',title:'App'},{id:'app',title:'Duplicate'},{id:'hidden',title:'Hidden',visible:false}]}}
                    : {id:data.id,payload:{returnValue:false,errorText:'Denied'}};
                this.emit('message',JSON.stringify(response));
            });
        }
        close(){this.readyState=3;this.emit('close')}
    }
    let remote=createWebOsRemote({store,secret:'test-secret',WebSocketImpl:FakeSocket});
    assert.equal((await remote.apps('192.168.1.20')).length,1);
    assert.equal(calls[0],'wss://192.168.1.20:3001');
    assert.ok(!JSON.stringify(store.getSetting('webOsClientKeys')).includes('fake-key'));
    remote=createWebOsRemote({store,secret:'test-secret',WebSocketImpl:FakeSocket});
    await assert.rejects(remote.act('192.168.1.20','volume_up'),/Denied/);
    assert.ok(calls.some(call=>call?.payload?.['client-key']==='fake-key'));
    await assert.rejects(remote.connect('8.8.8.8'),/local/);
    await remote.act('192.168.1.20','power_off');
    assert.equal(calls.filter(c=>c.uri?.endsWith('turnOff')).length,1);
});

test('volume commands read the exact value, step by five and clamp without repeated clicks',async()=>{
    const store=openStore(':memory:'), writes=[];
    class FakeSocket extends EventEmitter {
        readyState=1;volume=98;
        constructor(){super();queueMicrotask(()=>{this.emit('upgrade',{socket:{getPeerCertificate:()=>({fingerprint256:'AA:BB'})}});this.emit('open')})}
        send(raw){const data=JSON.parse(raw);queueMicrotask(()=>{
            let response={id:data.id,payload:{returnValue:true}};
            if(data.type==='register')response={type:'registered',payload:{'client-key':'key'}};
            else if(data.uri.endsWith('getVolume'))response.payload.volume=this.volume;
            else if(data.uri.endsWith('setVolume')){this.volume=data.payload.volume;writes.push(this.volume)}
            this.emit('message',JSON.stringify(response));
        })}
        close(){}
    }
    const remote=createWebOsRemote({store,WebSocketImpl:FakeSocket});
    await Promise.all([remote.act('192.168.1.20','volume_up'),remote.act('192.168.1.20','volume_down'),remote.act('192.168.1.20','volume_down')]);
    assert.deepEqual(writes,[100,95,90]);
});
test('Wake-on-LAN constructs a valid packet for a unicast network address',()=>{
    assert.equal(normalizeMac('00-11-22-33-44-55'),'001122334455');
    assert.equal(normalizeMac('ff:ff:ff:ff:ff:ff'),null);
    const packet=magicPacket('00:11:22:33:44:55');
    assert.equal(packet.length,102);
    assert.equal(packet.subarray(0,6).toString('hex'),'ffffffffffff');
    assert.equal(packet.subarray(6).toString('hex'),'001122334455'.repeat(16));
});

test('webOS renueva la sesión una sola vez ante espera agotada o cierre', async t => {
    const store = openStore(':memory:');
    t.after(()=>store.db.close());
    let sesiones = 0, modo = 'espera';
    class Socket extends EventEmitter {
        readyState = 1;
        constructor() {
            super();
            sesiones++;
            queueMicrotask(()=>{
                this.emit('upgrade',{socket:{getPeerCertificate:()=>({fingerprint256:'AA'})}});
                this.emit('open');
            });
        }
        send(raw) {
            const {id} = JSON.parse(raw);
            if (id === 'register_0') return this.emit('message',JSON.stringify({type:'registered',payload:{'client-key':'prueba'}}));
            if (modo === 'cierre') return this.close();
            if (sesiones === 2) this.emit('message',JSON.stringify({id,payload:{returnValue:true}}));
        }
        close() { this.readyState = 3; this.emit('close'); }
    }
    const tv = createWebOsRemote({store,secret:'prueba',WebSocketImpl:Socket,requestTimeout:15});
    await tv.act('192.168.1.22','mute',true);
    assert.equal(sesiones,2);
    modo = 'cierre';
    await assert.rejects(tv.act('192.168.1.22','mute',true),/cerró/);
    assert.equal(sesiones,3);
});

test('webOS envía ping cada 25 segundos solo con la pantalla encendida', async t => {
    const store = openStore(':memory:');
    t.after(()=>store.db.close());
    t.mock.timers.enable({apis:['setInterval']});
    let estado = 'Active', pings = 0;
    class Socket extends EventEmitter {
        readyState = 1;
        constructor() {
            super();
            queueMicrotask(()=>{
                this.emit('upgrade',{socket:{getPeerCertificate:()=>({fingerprint256:'AA'})}});
                this.emit('open');
            });
        }
        send(raw) {
            const {id} = JSON.parse(raw);
            this.emit('message', JSON.stringify(id === 'register_0'
                ? {type:'registered',payload:{'client-key':'prueba'}} : {id,payload:{state:estado}}));
        }
        ping() { pings++; }
    }
    const tv = createWebOsRemote({store,secret:'prueba',WebSocketImpl:Socket});
    const ip = '192.168.1.22';
    await tv.connect(ip);
    assert.equal(await tv.powerState(ip),'on');
    t.mock.timers.tick(50000);
    assert.equal(pings,2);
    estado = 'Standby';
    assert.equal(await tv.powerState(ip),'off');
    t.mock.timers.tick(50000);
    assert.equal(pings,2);
});
