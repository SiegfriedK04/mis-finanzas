import test from 'node:test';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { excludedPatterns } from '../server/media-policy.mjs';

const ago = hours => new Date(Date.now() - hours * 3600000).toISOString();
const item = { title: 'Ready.Player.One', state: 'en revisión', reason: 'Esperando metadatos', date: ago(0.5) };
const fail = () => { throw Error('D:\\privado\\reservado'); };

async function setup(t) {
    const store = openStore(':memory:');
    const prefs = { start_paused_enabled: true, autorun_enabled: false, autorun_on_torrent_added_enabled: false,
        excluded_file_names_enabled: true, excluded_file_names: excludedPatterns.join('\n'), proxy_password: 'reservado' };
    const calls = [];
    async function listen(handle) {
        const server = createServer(handle);
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => server.close());
        return 'http://127.0.0.1:' + server.address().port;
    }
    const url = await listen((req, res) => {
        calls.push(req.method + ' ' + req.url);
        if (req.url.endsWith('/login')) res.writeHead(204, { 'set-cookie': 'QBT_SID_8080=reservado' }).end();
        else if (req.url.endsWith('/preferences')) res.end(JSON.stringify(prefs));
        else res.end();
    });
    const env = { APP_SECRET: 'testing', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org',
        TAILSCALE_HOST: 'test.ts.net', QBITTORRENT_URL: url, QBITTORRENT_USER: 'prueba', QBITTORRENT_PASSWORD: 'reservado' };
    const gate = { status: () => ({ items: [item] }) }, guard = { quarantined: () => [] };
    const app = createApp({ store, env, media: { gate }, guard });
    t.after(() => store.db.close());
    const base = await listen(app.handle);
    const setup = await fetch(base + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user: 'local', password: 'testing-only-123' }) });
    assert.equal(setup.status, 200);
    const device = deviceCookies(store);
    async function read(user = 'owner') {
        const res = await fetch(base + '/api/media/security', { headers: { cookie: device(user), 'tailscale-user-login': user + '@example.org',
            'x-forwarded-for': '100.65.0.1', 'x-forwarded-host': 'test.ts.net' } });
        assert.equal(res.status, user === 'owner' ? 200 : 403);
        const data = await res.text();
        assert.doesNotMatch(data, /reservado|privado|proxy_password|QBT_SID|QBITTORRENT_PASSWORD/i);
        return JSON.parse(data);
    }
    return { read, gate, guard, calls, prefs, env };
}

test('seguridad solo para administrador, consulta sin cambiar ajustes ni devolver claves', async t => {
    const { read, calls, gate, guard } = await setup(t);
    await read('member');
    assert.deepEqual(calls, []);
    gate.status = () => ({ warning: 'reservado', items: [{ ...item, hash: 'reservado' }, { ...item, title: 'D:\\privado', reason: 'token=reservado' }] });
    guard.quarantined = () => [{ name: '/privado', reason: 'Extensión', date: ago(25), id: 'reservado' }];
    const data = await read();
    assert.deepEqual(data.alerts, ['Sin información']);
    assert.deepEqual(data.gate.items[0], item);
    assert.deepEqual(data.protections, { stopped: true, programsDisabled: true, exclusions: true, count: excludedPatterns.length });
    assert.deepEqual(calls, ['POST /api/v2/auth/login', 'GET /api/v2/app/preferences', 'POST /api/v2/auth/logout']);
});

test('una descarga en curso y una cuarentena antigua no disparan alertas', async t => {
    const { read, guard, gate } = await setup(t);
    guard.quarantined = () => [{ name: 'Serie', reason: 'Cabecera inválida', date: ago(25) }];
    gate.status = () => ({ items: [{ ...item, date: ago(3), reason: 'Descargando archivos permitidos' }, item] });
    assert.deepEqual((await read()).alerts, []);
});

test('cada bloque tolera fallos de los demás', async t => {
    const { read, guard, gate, env } = await setup(t);
    guard.quarantined = fail;
    let data = await read();
    assert.equal(data.quarantine, 'Sin información');
    assert.equal(data.protections.stopped, true);
    assert.deepEqual(data.gate.items, [item]);
    guard.quarantined = () => [];
    env.QBITTORRENT_URL = 'https://example.org';
    data = await read();
    assert.equal(data.protections, 'Sin información');
    assert.deepEqual(data.gate.items, [item]);
    gate.status = fail;
    data = await read();
    assert.equal(data.gate, 'Sin información');
    assert.deepEqual(data.quarantine, []);
});

test('alertas de cuarentena, Defender, espera prolongada y cada protección', async t => {
    const { read, prefs, guard, gate } = await setup(t);
    guard.quarantined = () => [{ name: 'Serie', reason: 'Cabecera inválida', date: ago(23) }];
    gate.status = () => ({ items: [{ ...item, reason: 'Defender no completó el análisis. En espera.', date: ago(2) },
        ...Array(21).fill(item)], libraryWarning: 'Biblioteca pendiente' });
    Object.assign(prefs, { add_stopped_enabled: false, autorun_on_torrent_added_enabled: true, excluded_file_names_enabled: false });
    const data = await read();
    assert.equal(data.gate.items.length, 22);
    for (const re of [/24 horas/, /Defender/, /una hora/, /automáticamente/, /programas/, /exclusiones/, /Biblioteca/])
        assert.match(data.alerts.join(' '), re);
    prefs.excluded_file_names_enabled = true;
    prefs.excluded_file_names = '*.exe';
    assert.equal((await read()).protections.exclusions, false);
});
