import test from 'node:test';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { createNotifier } from '../server/notify.mjs';
import { createReminders } from '../server/reminders.mjs';
import { createBriefing } from '../server/briefing.mjs';

async function setup(t) {
    const store = openStore(':memory:');
    const env = { APP_SECRET: 'testing', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org',
        HOME_EMAIL: 'home@example.org', TAILSCALE_HOST: 'test.ts.net' };
    const notifier = createNotifier({ store, secret: env.APP_SECRET, send: async () => {} });
    const reminders = createReminders({ db: store.db });
    const briefing = createBriefing({ store, reminders });
    const monitors = { status: () => ({ disk: { free: 1 } }) };
    const app = createApp({ store, env, notifier, reminders, briefing, monitors, assistant: { ask: async () => ({ answer: 'ok' }) } });
    const srv = createServer(app.handle);
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    t.after(() => { srv.close(); store.db.close(); });
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    const init = await fetch(base + 'auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user: 'local', password: 'testing-only-123' }) });
    const cookie = init.headers.get('set-cookie').split(';')[0];
    const device = deviceCookies(store);
    return async (path, who = 'owner', method = 'GET', body) => {
        const headers = { cookie: withDevice(cookie, device(who)), 'content-type': 'application/json', 'tailscale-user-login': who + '@example.org',
            'x-forwarded-for': who === 'owner' ? '100.65.0.1' : '100.65.0.2', 'x-forwarded-host': 'test.ts.net' };
        const res = await fetch(base + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : method !== 'GET' ? { body: '{}' } : {}) });
        return { status: res.status, body: await res.json() };
    };
}

test('avisos, recordatorios y resumen: cada perfil ve y cambia solo lo suyo', async t => {
    const call = await setup(t);
    // la clave privada nunca sale; la pública sí (el teléfono la necesita)
    const state = await call('notify/state');
    assert.equal(state.status, 200);
    assert.ok(state.body.publicKey && !JSON.stringify(state.body).includes('privateKey'));
    assert.equal(state.body.prefs.enabled, false);
    const member = await call('notify/state', 'member');
    assert.ok(!member.body.categories.some(c => c.id === 'disco'));
    await call('notify/prefs', 'member', 'POST', { enabled: true, categories: { agenda: true } });
    assert.equal((await call('notify/state')).body.prefs.enabled, false);

    assert.equal((await call('monitor/status', 'member')).status, 403);
    assert.equal((await call('monitor/status')).status, 200);

    const mine = await call('reminders', 'owner', 'POST', { title: 'Mi medicina', every: 1, unit: 'dias', next_due: '2026-12-14', owner: 'propio' });
    assert.equal(mine.status, 200);
    await call('reminders', 'member', 'POST', { title: 'Pagar el agua', every: 1, unit: 'meses', next_due: '2026-12-14' });
    assert.deepEqual((await call('reminders', 'member')).body.items.map(r => r.title), ['Pagar el agua']);
    assert.equal((await call('reminders', 'owner')).body.items.length, 2);
    assert.equal((await call('reminders/' + mine.body.id, 'member', 'DELETE')).status, 400);
    assert.equal((await call('reminders', 'owner', 'POST', { title: 'x', every: 0, unit: 'dias', next_due: '2026-12-14' })).body.error, 'Cada cuánto: un número del 1 al 365.');

    await call('briefing', 'member', 'POST', { time: '06:30', sections: { pagos: false } });
    assert.equal((await call('briefing', 'member')).body.settings.time, '06:30');
    assert.equal((await call('briefing')).body.settings.time, '07:00');
    assert.equal((await call('briefing', 'member', 'POST', { enabled: true })).body.error, 'Elige en qué Echo quieres oír el resumen.');
    assert.match((await call('briefing/preview', 'member')).body.text, /^Buen/);
});
