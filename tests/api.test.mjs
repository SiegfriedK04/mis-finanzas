import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { request } from 'node:http';

import { EventEmitter } from 'node:events';
import { fetchReceiptEmails, testGmail } from '../server/gmail.mjs';

async function boot({ gmail = {}, env = {} } = {}) {
    const store = openStore(':memory:');
    const asked = [];
    const ai = { name: 'Fake', ask: async ({ input }) => { asked.push(input); return { is_receipt: true, kind: 'groceries', vendor: 'Super 99', date: '2026-11-20', total: 42.1, currency: 'USD', items: [], summary: 'Compra' }; }, status: async () => ({ ok: true }) };
    const app = createApp({ store, ai, gmail, pdfText: async () => '', env: { APP_SECRET: 'test-secret', ...env }, log: { error() {} } });
    const srv = createServer((req, res) => app.handle(req, res));
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    let cookie = '';
    const call = async (path, { method = 'GET', body, headers = {} } = {}) => {
        const r = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
        const set = r.headers.get('set-cookie'); if (set) { cookie = set.split(';')[0]; }
        return { status: r.status, body: await r.json().catch(() => null) };
    };
    return { store, app, call, asked, base, cookie: () => cookie, close: () => srv.close() };
}

test('first visit creates the account; everything else needs a session', async () => {
    const t = await boot();
    try {
        assert.equal((await t.call('/api/auth/state')).body.setup, true);
        assert.equal((await t.call('/api/summary')).status, 401);
        assert.equal((await t.call('/api/auth/setup', { method: 'POST', body: { user: 'gabriel', password: 'corta' } })).status, 400);
        assert.equal((await t.call('/api/auth/setup', { method: 'POST', body: { user: 'gabriel', password: 'una-clave-larga' } })).status, 200);
        assert.equal((await t.call('/api/summary')).status, 200);
        assert.equal((await t.call('/api/auth/setup', { method: 'POST', body: { user: 'otro', password: 'una-clave-larga' } })).status, 400);
        await t.call('/api/auth/logout', { method: 'POST', body: {} });
        assert.equal((await t.call('/api/summary')).status, 401);
        assert.equal((await t.call('/api/auth/login', { method: 'POST', body: { user: 'gabriel', password: 'mal' } })).status, 400);
        assert.equal((await t.call('/api/auth/login', { method: 'POST', body: { user: 'gabriel', password: 'una-clave-larga' } })).status, 200);
    } finally { t.close(); }
});

test('Tailscale: la cabecera sola no da acceso; el equipo nuevo espera a que Gabriel lo apruebe con su código', async () => {
    const t = await boot({ env: { TAILSCALE_USER: 'owner@example.com' } });
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'gabriel', password: 'una-clave-larga' } });
        const local = t.cookie();
        const ts = { 'Tailscale-User-Login': 'owner@example.com' };
        // un programa local que finge la cabecera no entra: solo recibe un código que nadie va a aprobar
        const phone = await fetch(t.base + '/api/auth/state', { headers: ts });
        const pending = await phone.json(), device = phone.headers.get('set-cookie');
        assert.equal(pending.signedIn, false);
        assert.match(pending.pending.code, /^\d{4}$/);
        assert.match(device, /^ch_device=[\w-]{40,}; Path=\/; HttpOnly; Secure; SameSite=Strict/);
        const asPhone = { ...ts, Cookie: device.split(';')[0] };
        assert.equal((await t.call('/api/summary', { headers: ts })).status, 401);
        assert.equal((await fetch(t.base + '/api/summary', { headers: asPhone })).status, 401);
        assert.equal((await t.call('/api/summary', { headers: { 'Tailscale-User-Login': 'intruso@example.com' } })).status, 401);
        // Gabriel aprueba desde su sesión local: el código equivocado no sirve
        const list = (await t.call('/api/security', { headers: { Cookie: local } })).body.devices;
        const row = list.find(d => !d.approved);
        const approve = code => t.call('/api/security', { method: 'POST', headers: { Cookie: local }, body: { approve: row.id, code, confirmed: true } });
        assert.equal((await approve(pending.pending.code === '0000' ? '1111' : '0000')).status, 400);
        assert.equal((await approve(pending.pending.code)).status, 200);
        const state = await (await fetch(t.base + '/api/auth/state', { headers: asPhone })).json();
        assert.equal(state.signedIn, true);
        assert.equal(state.provider, 'tailscale');
        assert.equal((await fetch(t.base + '/api/summary', { headers: asPhone })).status, 200);
        // la cookie de Gabriel no sirve con la cabecera de otra cuenta
        assert.equal((await fetch(t.base + '/api/summary', { headers: { ...asPhone, 'Tailscale-User-Login': 'intruso@example.com' } })).status, 401);
    } finally { t.close(); }
});

test('Host desconocido, otra web, Origin null y rutas raras no pasan', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'h', password: 'una-clave-larga' } });
        const raw = (path, headers = {}, method = 'GET', body) => new Promise((resolve, reject) => {
            const req = request({ host: '127.0.0.1', port: new URL(t.base).port, path, method, headers: { Cookie: t.cookie(), ...headers } }, res => { res.resume(); resolve(res); });
            req.on('error', reject); req.end(body);
        });
        assert.equal((await raw('/api/summary', { Host: 'evil.example' })).statusCode, 421);
        assert.equal((await raw('/', { Host: 'evil.example:4300' })).statusCode, 421);
        assert.equal((await raw('/api/summary')).statusCode, 200);
        assert.equal((await raw('/api/summary', { 'Sec-Fetch-Site': 'cross-site' })).statusCode, 403);
        assert.equal((await raw('/api/summary', { 'Sec-Fetch-Site': 'same-origin' })).statusCode, 200);
        const json = { 'Content-Type': 'application/json' };
        assert.equal((await raw('/api/expenses', { ...json, Origin: 'null' }, 'POST', '{"amount":1}')).statusCode, 403);
        assert.equal((await raw('/api/expenses', { 'Content-Type': 'text/plain; x=application/json' }, 'POST', '{"amount":1}')).statusCode, 403);
        assert.equal((await raw('/api/assistant/status?start=1')).statusCode, 200);
        assert.notEqual((await raw('/..%5c..%5cpackage.json')).statusCode, 500);
        assert.notEqual((await raw('/%E0%A4%A')).statusCode, 500);
    } finally { t.close(); }
});

test('a change from another site is refused', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'h', password: 'una-clave-larga' } });
        const r = await t.call('/api/expenses', { method: 'POST', body: { amount: 5 }, headers: { Origin: 'https://evil.example' } });
        assert.equal(r.status, 403);
        const ok = await t.call('/api/expenses', { method: 'POST', body: { amount: 5, vendor: 'Café' } });
        assert.equal(ok.status, 200);
        assert.equal(ok.body.amount, 5);
    } finally { t.close(); }
});

test('projects API creates a goal, contribution, task and calendar events', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'h', password: 'una-clave-larga' } });
        const made = await t.call('/api/projects', { method: 'POST', body: { name: 'Viaje familiar', target_amount: 1800, deadline: '2027-05-15', priority: 'medium' } });
        assert.equal(made.status, 200);
        await t.call(`/api/projects/${made.body.id}/contributions`, { method: 'POST', body: { amount: 200, date: '2026-12-05' } });
        await t.call(`/api/projects/${made.body.id}/tasks`, { method: 'POST', body: { title: 'Comparar hospedajes', due_date: '2026-12-20', reminder_days: 7 } });
        const detail = (await t.call(`/api/projects/${made.body.id}`)).body;
        assert.equal(detail.saved, 200);
        assert.equal(detail.tasks.length, 1);
        const agenda = (await t.call('/api/agenda?from=2026-12-01&to=2027-05-31')).body;
        assert.deepEqual(agenda.events.map(e => e.type), ['task', 'project']);
    } finally { t.close(); }
});

test('income API registers people, sources, received money and monthly balance', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'h', password: 'una-clave-larga' } });
        const people = (await t.call('/api/people')).body, gabriel = people.find(p => p.name === 'Gabriel');
        const source = await t.call('/api/income-sources', { method: 'POST', body: { name: 'Salario', person_id: gabriel.id, amount: 1200, cadence: 'monthly', start_date: '2026-12-01' } });
        assert.equal(source.status, 200);
        assert.equal((await t.call('/api/incomes', { method: 'POST', body: { source_id: source.body.id, date: '2026-12-02' } })).status, 200);
        const balance = (await t.call('/api/summary?month=2026-12')).body;
        assert.equal(balance.incomesExpected, 1200);
        assert.equal(balance.incomesReceived, 1200);
        assert.equal((await t.call('/api/incomes?month=2026-12')).body.length, 1);
    } finally { t.close(); }
});

test('shopping lists delete with JSON protection and agenda events support the full flow', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'h', password: 'una-clave-larga' } });
        const list = await t.call('/api/lists', { method: 'POST', body: { name: 'Compra semanal' } });
        assert.equal((await t.call(`/api/lists/${list.body.id}`, { method: 'DELETE', body: {} })).status, 200);
        assert.equal((await t.call('/api/lists')).body.length, 0);

        const made = await t.call('/api/agenda/events', { method: 'POST', body: { title: 'Reunión familiar', date: '2026-12-14', time: '18:30', description: 'Revisar el presupuesto' } });
        assert.equal(made.status, 200);
        let agenda = (await t.call('/api/agenda?from=2026-12-01&to=2026-12-31')).body.events;
        assert.equal(agenda[0].title, 'Reunión familiar');
        assert.equal(agenda[0].time, '18:30');
        await t.call(`/api/agenda/events/event/${made.body.id}`, { method: 'PATCH', body: { title: 'Reunión del hogar', date: '2026-12-15', time: '19:00' } });
        agenda = (await t.call('/api/agenda?from=2026-12-01&to=2026-12-31')).body.events;
        assert.equal(agenda[0].date, '2026-12-15');
        assert.equal((await t.call(`/api/agenda/events/event/${made.body.id}`, { method: 'DELETE', body: {} })).status, 200);
        assert.equal((await t.call('/api/agenda?from=2026-12-01&to=2026-12-31')).body.events.length, 0);
    } finally { t.close(); }
});

test('Gmail con IMAP simulado crea un solo borrador, omite avisos y cifra la contraseña', async () => {
    const downloaded = [];
    const createClient = () => Object.assign(new EventEmitter(), {
        async connect() {}, async logout() {}, async list() { return []; },
        async getMailboxLock() { return { release() {} }; },
        async search() { return [1, 2]; },
        async *fetch() {
            yield { uid: 1, envelope: { subject: 'Gracias por tu compra', messageId: '<1@x>' } };
            yield { uid: 2, envelope: { subject: 'Tu pedido en camino', messageId: '<2@x>' } };
        },
        async fetchOne(uid) {
            downloaded.push(uid);
            return { source: Buffer.from('From: Super 99 <tienda@example.test>\r\nSubject: Gracias por tu compra\r\n\r\nTotal: 42.10') };
        },
    });
    const t = await boot({ gmail: {
        testGmail: cfg => testGmail(cfg, createClient),
        fetchReceiptEmails: (cfg, opts) => fetchReceiptEmails(cfg, { ...opts, createClient }),
    } });
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'h', password: 'una-clave-larga' } });
        assert.equal((await t.call('/api/gmail', { method: 'POST', body: { user: 'yo@gmail.com', appPassword: 'abcd efgh' } })).status, 400);
        assert.equal((await t.call('/api/gmail', { method: 'POST', body: { user: 'yo@gmail.com', appPassword: 'abcd efgh ijkl mnop' } })).status, 200);
        assert.ok(!JSON.stringify(t.store.getSetting('gmail')).includes('abcdefghijklmnop'));
        for (let i = 0; i < 100 && !t.store.getSetting('gmail:lastResult'); i++) {
            await new Promise(r => setTimeout(r, 10));
        }
        await t.call('/api/gmail/sync', { method: 'POST', body: {} });
        const drafts = (await t.call('/api/drafts')).body;
        assert.deepEqual(downloaded, ['1']);
        assert.equal(drafts.length, 1);
        assert.equal(drafts[0].amount, 42.1);
        assert.equal(t.asked.length, 1);
        const c = await t.call(`/api/expenses/${drafts[0].id}`, { method: 'PATCH', body: { status: 'confirmed' } });
        assert.equal(c.body.status, 'confirmed');
        assert.equal((await t.call('/api/summary?month=2026-11')).body.total, 42.1);
    } finally { t.close(); }
});

test('Gmail cierra IMAP ante un fallo y no propaga la contraseña al registro', async t => {
    const cfg = { appPassword: 'dato-simulado' };
    const log = t.mock.method(console, 'error', () => {});
    const createClient = () => Object.assign(new EventEmitter(), {
        async connect() {
            const error = new Error('Fallo ' + cfg.appPassword);
            this.emit('error', error);
            throw error;
        },
        close() { this.closed = true; },
    });
    for (const run of [client => testGmail(cfg, client), client => fetchReceiptEmails(cfg, { createClient: client })]) {
        const client = createClient();
        await assert.rejects(run(() => client), { message: 'No se pudo completar la conexión con Gmail. Inténtalo de nuevo.' });
        assert.ok(client.closed);
    }
    assert.equal(log.mock.callCount(), 0);
});

test('assistant confirmations create expenses and complete only pending tasks', async () => {
    const t=await boot();
    try {
        await t.call('/api/auth/setup',{method:'POST',body:{user:'gabriel',password:'una-clave-larga'}});
        const category=t.store.categoryByName('Otros'),family=t.store.people().find(person=>person.scope==='household');
        const expense=await t.call('/api/assistant/actions/confirm',{method:'POST',body:{type:'create_expense',payload:{date:'2026-12-11',amount:12.5,vendor:'Almuerzo',category_id:category.id,person_id:family.id}}});
        assert.equal(expense.status,200);
        assert.equal(t.store.expenses({month:'2026-12'})[0].vendor,'Almuerzo');
        const project=t.store.saveProject({name:'Casa',target_amount:100,deadline:'2026-12-30',priority:'medium',status:'active'});
        const task=t.store.saveTask({project_id:project,title:'Comprar pintura',status:'pending'});
        const completed=await t.call('/api/assistant/actions/confirm',{method:'POST',body:{type:'complete_task',task_id:task}});
        assert.equal(completed.status,200);
        assert.equal(t.store.openTasks().length,0);
    } finally { t.close(); }
});

test('undo only removes recent expenses dictated to the assistant', async () => {
    const t=await boot();
    try {
        await t.call('/api/auth/setup',{method:'POST',body:{user:'gabriel',password:'una-clave-larga'}});
        const dictated=t.store.addExpense({date:'2026-12-11',amount:6.99,vendor:'Hamburguesa',source:'assistant',status:'confirmed'});
        const manual=t.store.addExpense({date:'2026-12-11',amount:5,vendor:'Café',source:'manual',status:'confirmed'});
        const undo=await t.call('/api/assistant/actions/confirm',{method:'POST',body:{type:'undo_expenses',ids:[dictated,manual]}});
        assert.equal(undo.status,200);
        assert.equal(undo.body.removed,1);
        assert.equal(t.store.getExpense(dictated),undefined);
        assert.equal(t.store.getExpense(manual).vendor,'Café');
        assert.equal((await t.call('/api/assistant/actions/confirm',{method:'POST',body:{type:'undo_expenses',ids:[manual]}})).status!==200,true);
    } finally { t.close(); }
});

test('iPhone shortcuts: a device key records Wallet payments; a revoked or fake key does not', async () => {
    const t=await boot();
    try {
        await t.call('/api/auth/setup',{method:'POST',body:{user:'gabriel',password:'una-clave-larga'}});
        const device=(await t.call('/api/atajos/devices',{method:'POST',body:{name:'iPhone de prueba'}})).body;
        assert.match(device.token,/^casita_/);
        assert.equal((await t.call('/api/atajos/devices')).body[0].token,undefined);
        const pay=body=>t.call('/api/ingest/wallet',{method:'POST',body,headers:{Authorization:`Bearer ${device.token}`}});
        const probe=await pay({amount:'',merchant:'',card:'',name:''});
        assert.equal(probe.status,200);
        assert.match(probe.body.message,/Conexión correcta.*iPhone de prueba/);
        assert.equal(t.store.expenses({month:new Date().toISOString().slice(0,7)}).length,0);
        const paid=await pay({amount:'$12.40',merchant:'Super 99',card:'BG Visa'});
        assert.equal(paid.status,200);
        assert.match(paid.body.message,/Super 99/);
        assert.equal(t.store.getExpense(paid.body.id).source,'wallet');
        assert.equal((await t.call('/api/ingest/wallet',{method:'POST',body:{amount:'5'},headers:{Authorization:'Bearer casita_falsa'}})).status,401);
        const bad=await pay({amount:'mucho',merchant:'X'});
        assert.equal(bad.status,400);
        assert.match(bad.body.message,/^No se registró/);
        assert.equal((await t.call(`/api/atajos/devices/${device.id}`,{method:'DELETE',body:{}})).status,200);
        assert.equal((await pay({amount:'$1.00',merchant:'Café'})).status,401);
    } finally { t.close(); }
});

test('Siri y Wallet comparten el límite horario de la llave y responden 429', async () => {
    const t = await boot();
    try {
        await t.call('/api/auth/setup', { method: 'POST', body: { user: 'h', password: 'una-clave-larga' } });
        const device = (await t.call('/api/atajos/devices', { method: 'POST', body: { name: 'Prueba' } })).body;
        const send = (route, body) => t.call('/api/ingest/' + route, {
            method: 'POST', body, headers: { Authorization: 'Bearer ' + device.token },
        });
        for (let amount = 1; amount <= 30; amount++) {
            const result = await send('wallet', { amount, profile: 'member' });
            assert.equal(result.status, 200);
            assert.equal(t.store.getExpense(result.body.id).created_by, 'owner');
        }
        assert.equal((await send('dictado', { text: 'Anota un gasto' })).status, 429);
        assert.equal((await send('wallet', { amount: 31 })).status, 429);
        assert.equal(t.store.expenses().length, 30);
    } finally { t.close(); }
});

test('the reviewed chat card saves edited expenses for the speaker, never for a person sent by the browser', async () => {
    const t=await boot();
    try {
        await t.call('/api/auth/setup',{method:'POST',body:{user:'gabriel',password:'una-clave-larga'}});
        const category=t.store.categoryByName('Suscripciones');
        const saved=await t.call('/api/assistant/actions/confirm',{method:'POST',body:{type:'create_expenses',items:[
            {date:'2026-12-12',amount:'5.80',vendor:'Suscripción de Claude Code',category_id:category.id,method:'',person_id:999}]}});
        assert.equal(saved.status,200);
        const row=t.store.getExpense(saved.body.ids[0]);
        assert.deepEqual([row.vendor,row.amount,row.category_id,row.source],['Suscripción de Claude Code',5.8,category.id,'assistant']);
        assert.notEqual(row.person_id,999);
        assert.notEqual((await t.call('/api/assistant/actions/confirm',{method:'POST',body:{type:'create_expenses',items:[{date:'2026-12-12',amount:0,vendor:'X'}]}})).status,200);
        assert.notEqual((await t.call('/api/assistant/actions/confirm',{method:'POST',body:{type:'create_expenses',items:[]}})).status,200);
    } finally { t.close(); }
});

test('los archivos de la página no salen de dist y el HTML lleva CSP', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const root = mkdtempSync(join(tmpdir(), 'casita-static-'));
    const dist = join(root, 'dist');
    mkdirSync(dist); mkdirSync(join(root, 'dist-old'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html><p>app</p>');
    writeFileSync(join(dist, '.secreto'), 'no');
    writeFileSync(join(root, 'dist-old', 'filtrado.txt'), 'no');
    writeFileSync(join(root, 'privado.txt'), 'no');
    const store = openStore(':memory:');
    const app = createApp({ store, ai: { name: 'x' }, gmail: {}, pdfText: async () => '', env: {}, staticDir: dist, log: { error() {} } });
    const srv = createServer((req, res) => app.handle(req, res));
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const get = path => new Promise((resolve, reject) => {
        const req = request({ host: '127.0.0.1', port, path }, res => { let body = ''; res.on('data', c => { body += c; }); res.on('end', () => resolve({ status: res.statusCode, csp: res.headers['content-security-policy'], body })); });
        req.on('error', reject); req.end();
    });
    try {
        const home = await get('/');
        assert.equal(home.status, 200);
        assert.match(home.csp, /default-src 'self'/);
        for (const path of ['/..%5cprivado.txt', '/..%5cdist-old%5cfiltrado.txt', '/.secreto', '/%2e%2e/privado.txt', '/%E0%A4%A']) {
            const r = await get(path);
            assert.equal(r.status, 200, path);
            assert.match(r.body, /<p>app<\/p>/, path);   // cae en index.html, nunca en el archivo pedido
        }
    } finally { srv.close(); store.db.close(); rmSync(root, { recursive: true, force: true }); }
});
