import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createServer } from 'node:http';
import { createApp } from '../server/api.mjs';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';
import { createThinQ } from '../server/thinq.mjs';
import { orden } from '../server/asistente/hogar.mjs';

async function conectar(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const bien = body => ({ status:200, body });
    const airFlow = { windStrength:{ value:{ w:['LOW','MID','HIGH'] } }, windStrengthDetail:{ value:{ w:['LOW','LOW_MID','MID','MID_HIGH','HIGH','AUTO'] } } };
    const api = {
        asyncGetDeviceList:async () => bien([{ deviceId:'a', deviceInfo:{ deviceType:'DEVICE_AIR_CONDITIONER' } }]),
        asyncGetDeviceProfile:async () => bien({ property:{ airFlow } }),
        asyncGetDeviceStatus:async () => bien({ airFlow:{ windStrengthDetail:'MID_HIGH' } }),
        asyncPostDeviceControl:async (_, payload) => bien(api.enviado = payload)
    };
    const lg = createThinQ({ store, secret:'prueba', apiFactory:() => api, discoverLocal:async () => [] });
    await lg.connect({ token:'thinqpat_' + 'a'.repeat(35) });
    return { lg, api, airFlow };
}
const control = { entity_id:'a', action:'fan', confirmed:true, value:'LOW_MID' };

test('ThinQ limita 1222 por equipo y hora sin ocultar los demás', async t => {
    const { lg, api } = await conectar(t);
    const log = t.mock.method(console,'log',()=>{});
    let ahora = Date.now();
    t.mock.method(Date,'now',()=>ahora);
    api.asyncGetDeviceList = async () => ({status:200,body:['uno','dos','tres'].map(deviceId=>({deviceId}))});
    api.asyncGetDeviceStatus = async id => id === 'tres' ? {status:200,body:{}} : {status:503,errorCode:1222};
    for (const n of [2,2,4]) {
        const { devices } = await lg.overview();
        assert.match(devices[0].detail,/desconectado de LG ThinQ/);
        assert.equal(devices[2].online,true);
        assert.equal(log.mock.callCount(),n);
        ahora += 1800000;
    }
});

test('ThinQ distingue rechazos, autenticación y red, y conserva el detalle', async t => {
    const { lg, api } = await conectar(t);
    for (const [status, errorCode, motivo] of [[400,1103,'token'],[400,1218,'token'],[403,1302,'valor'],[401,1103,'token'],[503,0,'red']]) {
        api.asyncGetDeviceList = async () => ({ status, errorCode, errorMessage:'prueba' });
        for (const r of [await lg.status(), await lg.act(control), await lg.overview()]) {
            assert.equal(r.ok, false);
            assert.equal(r.motivo, motivo);
            if (motivo === 'valor') assert.match(r.detalle, new RegExp('LG no aceptó la orden.*' + errorCode));
        }
    }
    api.asyncGetDeviceList = async () => { throw Error('sin conexión'); };
    assert.equal((await lg.status()).motivo, 'red');
});

test('diagnóstico y control respetan el perfil detallado y el sencillo', async t => {
    const { lg, api, airFlow } = await conectar(t);
    for (const campo of ['windStrengthDetail','windStrength']) {
        const opciones = airFlow[campo].value.w;
        const [d] = await lg.entities();
        assert.deepEqual((await lg.diagnostico()).equipos[0].escribibles['airFlow.' + campo], opciones);
        assert.deepEqual(d.actions[0].options, opciones);
        for (let i = 1; i <= 5; i++) {
            const o = orden('pon el ventilador del aire en ' + i, d);
            const nivel=['LOW','LOW_MID','MID','MID_HIGH','HIGH'][i-1];
            if (!opciones.includes(nivel)) assert.ok(o.error);
            else assert.equal(o.value,nivel);
        }
        await lg.act({ ...control, value:opciones[1] });
        assert.deepEqual(api.enviado, { airFlow:{ [campo]:opciones[1] } });
        delete airFlow[campo];
    }
    const d = { actions:[{ id:'fan', options:['AUTO','LOW_MID','LOW','MID'] }] };
    assert.equal(orden('ventilador bajo', d).value, 'LOW');
    assert.equal(orden('ventilador medio', d).value, 'MID');
    assert.equal(orden('ventilador en 1', d).value, 'LOW'); // nivel de ThinQ, aunque las opciones vengan desordenadas
    assert.equal(orden('ventilador en 2', d).value, 'LOW_MID');
});

test('solo el administrador diagnostica y edita apodos, visibles incluso con caché', async t => {
    const store = openStore(':memory:');
    const env = { APP_SECRET:'prueba', TAILSCALE_USER:'owner@example.org', TAILSCALE_MEMBER:'member@example.org', TAILSCALE_HOST:'test.ts.net' };
    const devices = { diagnostico:async () => ({ ok:true, equipos:[] }), overview:async () => ({ devices:[{ id:'tv' }] }) };
    const app = createApp({ store, env, devices });
    const srv = createServer(app.handle);
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    t.after(() => { srv.close(); store.db.close(); });
    const device = deviceCookies(store);
    async function pedir(who, path, body) {
        const headers = { 'content-type':'application/json', cookie:withDevice('', device(who)), 'tailscale-user-login':who + '@example.org',
            'x-forwarded-for':who === 'owner' ? '100.65.0.1' : '100.65.0.2', 'x-forwarded-host':'test.ts.net' };
        return fetch('http://127.0.0.1:' + srv.address().port + '/api/' + path, { headers, method:body ? 'PUT' : 'GET', body:JSON.stringify(body) });
    }
    const alta = await fetch('http://127.0.0.1:' + srv.address().port + '/api/auth/setup', {
        method:'POST', headers:{ 'content-type':'application/json' },
        body:JSON.stringify({ user:'local', password:crypto.randomUUID() })
    });
    assert.equal(alta.status, 200);
    const cambio = { id:'tv', alias:['Estivi'] };
    assert.equal((await pedir('member','devices/alias',cambio)).status, 403);
    assert.equal((await pedir('member','thinq/diagnostico')).status, 403);
    assert.equal((await pedir('owner','thinq/diagnostico')).status, 200);
    const ver = async () => (await (await pedir('member','devices/overview?mode=snapshot')).json()).devices[0].alias;
    assert.deepEqual(await ver(), []);
    for (const alias of [[' '],['x'.repeat(31)],Array(6).fill('tv')])
        assert.equal((await pedir('owner','devices/alias',{ id:'tv', alias })).status, 400);
    assert.deepEqual(await (await pedir('owner','devices/alias',cambio)).json(), cambio);
    assert.deepEqual(await ver(), ['Estivi']);
});

test('ThinQ guarda perfiles 6 h, pausa 10 min un 1222 y las órdenes reusan la lista reciente', async t => {
    const { lg, api } = await conectar(t);
    t.mock.method(console,'log',()=>{});
    let ahora = Date.now();
    t.mock.method(Date,'now',()=>ahora);
    const llamadas = { perfil:0, estado:0, lista:0 };
    api.asyncGetDeviceList = async () => { llamadas.lista++; return { status:200, body:[{ deviceId:'a', deviceInfo:{ deviceType:'DEVICE_AIR_CONDITIONER' } }, { deviceId:'b' }] }; };
    api.asyncGetDeviceProfile = async () => { llamadas.perfil++; return { status:200, body:{ property:{} } }; };
    let desconectado = true;
    api.asyncGetDeviceStatus = async id => {
        llamadas.estado++;
        return id === 'b' && desconectado ? { status:503, errorCode:1222 } : { status:200, body:{} };
    };
    await lg.overview();
    assert.deepEqual(llamadas, { perfil:2, estado:2, lista:1 });
    ahora += 5 * 60000;
    const { devices } = await lg.overview();
    // 'b' sigue pausado: ni estado ni perfil nuevos, y su detalle sigue siendo el de desconexión
    assert.equal(llamadas.estado, 3);
    assert.match(devices.find(d => d.id === 'b').detail, /desconectado/);
    ahora += 6 * 60000;
    desconectado = false;
    await lg.overview();
    assert.equal(llamadas.estado, 5);
    assert.equal(llamadas.perfil, 2);
    // La orden usa la lista de hace menos de 60 s y el perfil guardado.
    const antes = llamadas.lista;
    await lg.act({ entity_id:'a', action:'power', value:'POWER_ON', confirmed:true });
    assert.equal(llamadas.lista, antes);
    assert.equal(llamadas.perfil, 2);
    ahora += 7 * 3600000;
    await lg.overview();
    assert.equal(llamadas.perfil, 4);
});

test('el lanzador de la TV solo consulta tras una orden de encendido y con espera escalonada', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const tv = { id:'webos:sala', name:'TV sala', address:'192.168.1.20', mac:'aa:bb:cc:dd:ee:ff', type:'DEVICE_TV' };
    store.setSetting('webOsDevices', [tv]);
    store.setSetting('webOsLauncherAutoStart', { [tv.id]:true });
    store.setSetting('webOsClientKeys', { [tv.address]:'llave' });
    let estado = 'off';
    const consultas = [], lanzamientos = [], esperas = [], pendientes = [];
    const remote = { powerState:async () => { consultas.push(estado); return estado; }, launchCasita:async a => { lanzamientos.push(a); } };
    const programar = (fn, ms) => { esperas.push(ms); pendientes.push(fn); return { unref() {} }; };
    const lg = createThinQ({ store, secret:'prueba', discoverLocal:async () => [], remote, wake:async () => {}, programar });
    await new Promise(r => setTimeout(r, 20));
    assert.equal(consultas.length, 0);   // sin orden no hay sondeo
    assert.equal(pendientes.length, 0);
    await lg.act({ entity_id:tv.id, action:'mute', value:true, confirmed:true }).catch(() => {});
    assert.equal(pendientes.length, 0);  // una orden que no es encender tampoco lo inicia
    await lg.act({ entity_id:tv.id, action:'power_on', confirmed:true });
    assert.deepEqual(esperas, [2000]);
    await pendientes.shift()();
    estado = 'on';
    await pendientes.shift()();
    assert.deepEqual(esperas, [2000, 3000]);
    assert.deepEqual(lanzamientos, [tv.address]);
    assert.equal(pendientes.length, 0);  // ya lanzó: no programa más consultas
});

test('Una orden exitosa levanta la pausa 1222 del sondeo', async t => {
    const {lg,api} = await conectar(t);
    const estado = api.asyncGetDeviceStatus;
    api.asyncGetDeviceStatus = async () => ({status:503,errorCode:1222});
    await lg.overview();
    api.asyncGetDeviceStatus = estado;
    assert.equal((await lg.act(control)).ok,true);
    assert.equal((await lg.overview()).devices[0].online,true);
});

for (const errorCode of [1314,1306]) test('LG conserva la foto y acepta órdenes durante la pausa '+errorCode, async t => {
    const {lg,api} = await conectar(t);
    let ahora = Date.now(), llamadas = 0;
    t.mock.method(Date,'now',()=>ahora);
    const foto = await lg.overview(), estado = api.asyncGetDeviceStatus;
    api.asyncGetDeviceStatus = async () => { llamadas++; return {status:429,errorCode}; };
    for (let i=0; i<2; i++) {
        const r = await lg.overview();
        assert.deepEqual(r.devices,foto.devices);
        assert.equal(r.stale,true);
        assert.match(r.aviso,/LG/);
    }
    assert.equal(llamadas,1);
    assert.equal((await lg.act(control)).ok,true);
    ahora += 600001;
    api.asyncGetDeviceStatus = estado;
    assert.ok(!(await lg.overview()).stale);
});
