// Cambios en vivo: /api/events avisa a las pantallas abiertas cuando se guarda algo, sin enviar datos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';

async function boot() {
    const store = openStore(':memory:');
    const gmail = { testGmail: async () => ({ ok: true }), fetchReceiptEmails: async () => [] };
    const app = createApp({ store, ai: { name: 'Fake', ask: async () => ({}) }, gmail, pdfText: async () => '', env: { APP_SECRET: 'test-secret' }, log: { error() {} } });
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
