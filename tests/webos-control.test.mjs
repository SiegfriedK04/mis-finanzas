import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createWebOsRemote, magicPacket, normalizeMac } from '../server/webos-control.mjs';
import { openStore } from '../server/db.mjs';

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
        send(raw) {
            const data=JSON.parse(raw); calls.push(data);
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
