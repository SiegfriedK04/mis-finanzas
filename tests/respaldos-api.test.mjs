import test from 'node:test';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';

const last = { file: 'casita-2026-12-12-0300.db', at: Date.UTC(2026, 11, 12, 8), bytes: 4096 };
const state = { last, count: 3, failed: null, dir: 'C:\\privado\\copias\\' };

async function setup(t, backups) {
    const store = openStore(':memory:');
    const env = { APP_SECRET: 'testing', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org',
        HOME_EMAIL: 'home@example.org', TAILSCALE_HOST: 'test.ts.net' };
    const app = createApp({ store, env, backups, assistant: { ask: async () => ({ answer: 'ok' }) } });
    const srv = createServer(app.handle);
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    t.after(() => { srv.close(); store.db.close(); });
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    const init = await fetch(base + 'auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user: 'local', password: 'testing-only-123' }) });
    assert.equal(init.status, 200);
    const cookie = init.headers.get('set-cookie').split(';')[0];
    const device = deviceCookies(store);
    async function request(action, who = 'owner', body = {}) {
        const headers = { cookie: withDevice(cookie, device(who)), 'content-type': 'application/json', 'tailscale-user-login': who + '@example.org',
            'x-forwarded-for': who === 'owner' ? '100.65.0.1' : '100.65.0.2', 'x-forwarded-host': 'test.ts.net' };
        const res = await fetch(base + 'backups/' + action, { headers, ...(action !== 'status' ? { method: 'POST', body: JSON.stringify(body) } : {}) });
        return { status: res.status, body: await res.json() };
    }
    return { request, srv };
}

test('Activar la copia externa ejecuta un respaldo y desactivarla no ejecuta otro', async t => {
    const run = t.mock.fn(async () => {});
    const { request } = await setup(t, { run, status: () => state });
    assert.equal((await request('mirror', 'owner', { dir: 'D:/Copias' })).status, 200);
    assert.equal(run.mock.callCount(), 1);
    assert.equal((await request('mirror', 'owner', { dir: null })).status, 200);
    assert.equal(run.mock.callCount(), 1);
});

test('solo el administrador consulta y ejecuta respaldos, sin exponer la ruta', async t => {
    const failed = { at: last.at + 86400000, error: 'Sin espacio disponible.' };
    let calls = 0;
    const { request } = await setup(t, { status: () => ({ ...state, failed }), run: () => calls++ });
    assert.deepEqual(await request('status'), { status: 200, body: { ...state, failed, dir: 'copias', suggested: null } });
    for (const action of ['status', 'run']) assert.equal((await request(action, 'member')).status, 403);
    assert.equal(calls, 0);
});

test('dos pedidos juntos esperan una sola copia y reciben el estado actualizado', async t => {
    const gate = Promise.withResolvers();
    let calls = 0, count = 0, arrivals = 0;
    const { request, srv } = await setup(t, {
        run: async () => { calls++; await gate.promise; count++; },
        status: () => ({ ...state, count, dir: '/privado/copias' }),
    });
    // Soltar la copia después de que el servidor procese ambas solicitudes, sin depender de un retardo fijo.
    srv.on('request', () => { if (++arrivals === 2) setImmediate(gate.resolve); });
    const results = await Promise.all([request('run'), request('run')]);
    assert.equal(calls, 1);
    for (const result of results) assert.deepEqual(result, { status: 200, body: { ...state, count: 1, dir: 'copias', suggested: null } });
    assert.equal((await request('run')).body.count, 2);
});

test('sin servicio de respaldos ambas rutas responden 503', async t => {
    const { request } = await setup(t);
    for (const action of ['status', 'run']) {
        const result = await request(action);
        assert.equal(result.status, 503);
        assert.match(result.body.error, /respaldos no está disponible/);
    }
});

test('un error inesperado no revela rutas ni bloquea el siguiente intento', async t => {
    let attempts = 0;
    const { request } = await setup(t, {
        run: async () => { if (!attempts++) throw new Error(state.dir); },
        status: () => state,
    });
    const first = await request('run');
    assert.equal(first.status, 500);
    assert.doesNotMatch(first.body.error, /privado/);
    assert.equal((await request('run')).status, 200);
});
