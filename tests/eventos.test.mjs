// Cambios en vivo: /api/events avisa a las pantallas abiertas cuando se guarda algo, sin enviar datos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp, anunciaCambio } from '../server/api.mjs';

async function boot(extra = {}) {
    const store = openStore(':memory:');
    const gmail = { testGmail: async () => ({ ok: true }), fetchReceiptEmails: async () => [] };
    const app = createApp({ store, ...extra, ai: { name: 'Fake', ask: async () => ({}) }, gmail, pdfText: async () => '', env: { APP_SECRET: 'test-secret' }, log: { error() {} } });
    const srv = createServer((req, res) => app.handle(req, res));
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    let cookie = '';
    const call = async (path, { method = 'GET', body } = {}) => {
        const r = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
        const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
        return { status: r.status, body: await r.json().catch(() => null) };
    };
    // Abre /api/events y junta lo que llega; devuelve los mensajes "data:" recibidos.
    const listen = async () => {
        const controller = new AbortController();
        const r = await fetch(base + '/api/events', { headers: cookie ? { Cookie: cookie } : {}, signal: controller.signal });
        const seen = [];
        if (r.ok) (async () => {
            const decoder = new TextDecoder();
            try { for await (const chunk of r.body) for (const line of decoder.decode(chunk).split('\n')) if (line.startsWith('data:')) seen.push(line.slice(5).trim()); } catch {}
        })();
        return { status: r.status, type: r.headers.get('content-type'), seen, stop: () => controller.abort() };
    };
    return { call, listen, close: () => { srv.closeAllConnections(); srv.close(); } };
}
const wait = ms => new Promise(r => setTimeout(r, ms));

test('Equipos devuelve el último estado mientras renueva y conserva el arreglo de Alexa', async t => {
    const gate = Promise.withResolvers();
    let calls = 0;
    const app = await boot({
        devices: { overview: async () => ++calls === 1 ? { devices: [{ state: 'A' }] } : gate.promise },
        alexa: { status: () => ({ connected: true }), devices: async () => [{ serial: 'A' }] },
    });
    t.after(app.close);
    await app.call('/api/auth/setup', { method: 'POST', body: { user: 'local', password: 'una-clave-larga' } });
    const get = async path => (await app.call('/api/' + path)).body;
    const first = await get('devices/overview');
    assert.equal(first.stale, false);
    assert.ok(first.updatedAt);
    assert.deepEqual(await get('devices/overview'), { ...first, stale: true });
    assert.deepEqual(await get('devices/overview'), { ...first, stale: true });
    assert.equal(calls, 2);
    gate.resolve({ devices: [{ state: 'B' }] });
    assert.equal((await get('devices/overview?mode=snapshot')).devices[0].state, 'B');
    assert.equal((await get('alexa/status')).connected, true);
    assert.equal((await get('alexa/status')).stale, true);
    assert.deepEqual(await get('alexa/devices'), [{ serial: 'A' }]);
    assert.equal((await get('alexa/devices?meta')).stale, true);
});

test('Sin sesión, /api/events no se abre', async () => {
    const t = await boot();
    try {
        const events = await t.listen();
        assert.equal(events.status, 401);
    } finally { t.close(); }
});

test('Guardar un gasto avisa a las pantallas abiertas; leer no avisa', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'gabriel', password: 'una-clave-larga' } });
        const events = await t.listen();
        assert.equal(events.status, 200);
        assert.match(events.type, /text\/event-stream/);
        await t.call('/api/summary');
        await wait(400);
        assert.deepEqual(events.seen, [], 'una lectura no debe avisar');
        assert.equal((await t.call('/api/expenses', { method: 'POST', body: { amount: 5, vendor: 'Café' } })).status, 200);
        assert.equal((await t.call('/api/expenses', { method: 'POST', body: { amount: 7, vendor: 'Pan' } })).status, 200);
        await wait(400);
        assert.deepEqual(events.seen, ['cambio'], 'dos cambios seguidos van en un solo aviso, sin datos');
        events.stop();
    } finally { t.close(); }
});

test('El sondeo se comparte, ignora el progreso y se detiene con la última pantalla', async t => {
    let music = 0, devices = 0, playing = true, input = 'TV', online = true;
    const app = await boot({
        spotify: { connected: id => id === 'member', nowPlaying: async () =>
            ({ title: 'Canción', playing, progressMs: ++music, device: { id: 'tv' } }) },
        devices: { overview: async () => { devices++; return { devices: [{ id: 'tv', remote: true, online: true }] }; },
            nowPlaying: async () => ({ name: input }) },
        alexa: { status: () => ({ connected: true }), devices: async () => [{ serial: '1', online }] },
    });
    t.after(app.close);
    await app.call('/api/auth/setup', { method: 'POST', body: { user: 'local', password: 'una-clave-larga' } });
    t.mock.timers.enable({ apis: ['setInterval'] });
    const tick = async ms => { t.mock.timers.tick(ms); await wait(320); };
    await tick(30000);
    assert.deepEqual([music, devices], [0, 0]);
    const a = await app.listen(), b = await app.listen();
    await tick(15000);
    assert.deepEqual([music, devices], [2, 0]); // solo eventos, sin señal de visibilidad
    let ahora = Date.now();
    t.mock.method(Date, 'now', () => ahora);
    await app.call('/api/auth/state');
    await app.call('/api/auth/state');
    assert.equal(devices, 1);
    assert.deepEqual(a.seen, []);
    playing = false;
    await tick(5000);
    assert.deepEqual(a.seen, ['musica']);
    input = 'HDMI';
    ahora += 59999;
    await app.call('/api/auth/state');
    assert.equal(devices, 1);
    ahora++;
    await app.call('/api/auth/state');
    assert.equal(devices, 2);
    await tick(10000);
    assert.deepEqual(b.seen, ['musica', 'equipos']);
    a.stop();
    online = false;
    await tick(15000);
    assert.deepEqual(b.seen, ['musica', 'equipos', 'equipos']);
    b.stop();
    await wait(80);
    const counts = [music, devices];
    await tick(30000);
    assert.deepEqual([music, devices], counts);
});

test('Un cambio rechazado no avisa', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'gabriel', password: 'una-clave-larga' } });
        const events = await t.listen();
        const bad = await t.call('/api/expenses', { method: 'POST', body: { amount: 'nada' } });
        assert.ok(bad.status >= 400);
        await wait(400);
        assert.deepEqual(events.seen, []);
        events.stop();
    } finally { t.close(); }
});

test('Las rutas de música y voz no anuncian cambios generales', () => {
    for (const ruta of ['assistant/warm','assistant/ask','assistant/feedback','alexa/command','spotify/play','voz/decir'])
        assert.equal(anunciaCambio('/api/' + ruta), false);
    assert.equal(anunciaCambio('/api/assistant/actions/confirm'), true);
});

test('Un equipo que rechaza la orden responde 502 desde la tarjeta y el chat', async t => {
    const app = await boot({devices:{act:async () => ({ok:false,detalle:'Sin conexión'})}});
    t.after(app.close);
    await app.call('/api/auth/setup', {method:'POST', body:{user:'local',password:crypto.randomUUID()}});
    for (const ruta of ['devices/action','assistant/actions/confirm']) {
        const r = await app.call('/api/'+ruta, {method:'POST',body:{type:'device_action',confirmed:true}});
        assert.equal(r.status,502);
        assert.match(r.body.error,/Sin conexión/);
        assert.equal(r.body.detalle,'Sin conexión');
    }
});

test('Inicio y resumen comparten la foto y el aviso de LG sin volver a consultar', async t => {
    let llamadas = 0;
    const app = await boot({devices:{
        publicConfig:()=>({connected:true}),
        overview:async()=>{ llamadas++; return {devices:[{id:'a'}],stale:true,aviso:'LG está saturado'}; },
    }});
    t.after(app.close);
    await app.call('/api/auth/setup', {method:'POST',body:{user:'local',password:crypto.randomUUID()}});
    for (const ruta of ['devices/overview?mode=snapshot','home/devices']) {
        const r = await app.call('/api/'+ruta);
        assert.equal(r.status,200);
        assert.equal(r.body.stale,true);
        assert.match(r.body.aviso,/LG/);
        assert.equal((r.body.items || r.body.devices)[0].id,'a');
    }
    assert.equal(llamadas,1);
});
