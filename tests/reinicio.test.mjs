import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';

// Reiniciar desde el teléfono: solo el administrador, con confirmación y después de un respaldo que sí se hizo.
test('reiniciar la app: admin, confirmación, respaldo antes y aviso de cambios sin aplicar', async t => {
    const store = openStore(':memory:');
    let respaldo = { file: 'casita.db' }, respaldos = 0, reinicios = 0, pendiente = true;
    const backups = { run: async () => { respaldos++; return respaldo; }, status: () => ({}) };
    const reinicio = { pendiente: () => pendiente, reiniciar: () => { reinicios++; } };
    const env = { APP_SECRET: 'testing', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org', TAILSCALE_HOST: 'test.ts.net' };
    const app = createApp({ store, env, backups, reinicio, sistema: { snapshot: async () => ({}), history: () => [] } });
    const srv = createServer(app.handle);
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    t.after(() => { srv.close(); store.db.close(); });
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    const device = deviceCookies(store);
    const setup = await fetch(base + 'auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'local', password: 'solo-pruebas-123' }) });
    const session = setup.headers.get('set-cookie').split(';')[0];
    const request = (who, path, body) => fetch(base + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
        headers: { 'content-type': 'application/json', cookie: withDevice(session, device(who)),
            'tailscale-user-login': who + '@example.org', 'x-forwarded-for': who === 'owner' ? '100.65.0.1' : '100.65.0.2', 'x-forwarded-host': 'test.ts.net' } });
    const esperar = () => new Promise(r => setTimeout(r, 400));

    assert.equal((await (await request('owner', 'sistema')).json()).pendiente, true);
    pendiente = false;
    assert.equal((await (await request('owner', 'sistema')).json()).pendiente, false);

    assert.equal((await request('member', 'sistema/reiniciar', { confirmed: true })).status, 403);
    assert.equal((await request('owner', 'sistema/reiniciar', {})).status, 400);
    respaldo = null;   // el respaldo falló: no se reinicia
    const fallo = await request('owner', 'sistema/reiniciar', { confirmed: true });
    assert.equal(fallo.status, 500);
    await esperar();
    assert.equal(reinicios, 0);
    respaldo = { file: 'casita.db' };
    assert.equal((await request('owner', 'sistema/reiniciar', { confirmed: true })).status, 202);
    await esperar();
    assert.equal(reinicios, 1);
    assert.equal(respaldos, 2);
});
