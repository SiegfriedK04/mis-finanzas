import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { enrollDevice } from '../server/household.mjs';
import { createApp } from '../server/api.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { request } from 'node:http';

import { EventEmitter } from 'node:events';
import { fetchReceiptEmails, testGmail } from '../server/gmail.mjs';

async function boot({ gmail = {}, env = {}, servicios = {}, crearServicios, log = { error() {} } } = {}) {
    const store = openStore(':memory:');
    if (crearServicios) servicios = crearServicios(store);
    const asked = [];
    const ai = { name: 'Fake', ask: async ({ input }) => { asked.push(input); return { is_receipt: true, kind: 'groceries', vendor: 'Super 99', date: '2026-11-20', total: 42.1, currency: 'USD', items: [], summary: 'Compra' }; }, status: async () => ({ ok: true }) };
    const app = createApp({ store, ai, gmail, ...servicios, pdfText: async () => '', env: { APP_SECRET: 'test-secret', ...env }, log });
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

test('la foto inicial se comparte y un fallo de Codex con recibos devuelve 400', async t => {
    let fotos = 0;
    const servicio = await boot({ servicios:{
        devices:{ overview:async () => { fotos++; return { devices:[] }; } },
        ai:{ name:'Codex', ask:async () => { throw Error('Fallo interno'); } }
    } });
    t.after(() => { servicio.close(); servicio.store.db.close(); });
    await servicio.app.prepararEquipos();
    await servicio.app.prepararEquipos();
    assert.equal(fotos,1);
    const method = 'POST';
    await servicio.call('/api/auth/setup',{ method,body:{ user:'local',password:'clave-de-prueba' } });
    const resultado = await servicio.call('/api/expenses/photo',{ method,body:{ type:'image/png',data:'YWJj' } });
    assert.equal(resultado.status,400);
    assert.match(resultado.body.error,/Codex no pudo leer/);
});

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

test('Siri › Compras: lo dictado va a la lista con más pendientes, sin repetir lo que ya está', async () => {
    const t=await boot();
    try {
        await t.call('/api/auth/setup',{method:'POST',body:{user:'gabriel',password:'una-clave-larga'}});
        const device=(await t.call('/api/atajos/devices',{method:'POST',body:{name:'iPhone'}})).body;
        const decir=(text,list)=>t.call('/api/ingest/compras',{method:'POST',body:{text,list},headers:{Authorization:`Bearer ${device.token}`}});
        const vacia=await decir('agrega leche');
        assert.equal(vacia.status,200);
        assert.match(vacia.body.message,/agregué leche a «Compras»/);   // sin listas: crea «Compras»
        const otra=t.store.addList('PriceSmart');
        t.store.addItems(otra,[{name:'Papel toalla'},{name:'Detergente'}]);
        const r=await decir('Agrega leche, huevos y 2 panes a la lista');
        assert.equal(r.body.list,'PriceSmart');
        assert.equal(r.body.added,3);
        const repetida=await decir('huevos','priceSMART');
        assert.equal(repetida.body.added,0);
        assert.match(repetida.body.message,/ya estaba/);
        assert.equal((await decir('   ')).status,400);
        assert.equal((await t.call('/api/ingest/compras',{method:'POST',body:{text:'pan'},headers:{Authorization:'Bearer casita_falsa'}})).status,401);
    } finally { t.close(); }
});

test('Siri y Wallet comparten el límite horario y Siri explica el bloqueo con 200', async () => {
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
        const bloqueo = await send('dictado', { text: 'Anota un gasto' });
        assert.equal(bloqueo.status,200);
        assert.match(bloqueo.body.message,/Demasiados dictados/);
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

test('Fechas inválidas devuelven 400 sin guardar gastos, ingresos ni aportes', async t => {
    const { store, call, close } = await boot();
    t.after(close);
    await call('/api/auth/setup', { method: 'POST', body: { user: 'local', password: 'solo-para-pruebas' } });
    const proyecto = store.saveProject({ name: 'Prueba', target_amount: 50 });
    const aporte = '/api/projects/' + proyecto + '/contributions';
    for (const path of ['/api/expenses', '/api/incomes', aporte, '/api/income-sources']) {
        const campo = path === '/api/income-sources' ? 'start_date' : 'date';
        for (const fecha of ['2026-02-29', '2026-13-01', 'ayer', '', null]) {
            const r = await call(path, { method: 'POST', body: { name: 'Prueba', amount: 5, [campo]: fecha } });
            assert.equal(r.status, 400, path);
            assert.match(r.body.error, /fecha/i);
        }
    }
    assert.equal(store.expenses().length + store.incomes().length + store.incomeSources().length
        + store.getProject(proyecto).contributions.length, 0);
    const gasto = await call('/api/expenses', { method: 'POST', body: { amount: 5 } });
    assert.equal(gasto.status, 200);
    assert.equal((await call('/api/expenses/' + gasto.body.id, { method: 'PATCH', body: { date: '2026-04-31' } })).status, 400);
    assert.equal(store.getExpense(gasto.body.id).date, gasto.body.date);
});

test('El CSV exporta el mes completo aunque la lista se limite a mil gastos', async t => {
    const a = await boot();
    t.after(a.close);
    await a.call('/api/auth/setup', { method: 'POST', body: { user: 'prueba', password: 'solo-para-pruebas' } });
    for (let i = 0; i < 1200; i++) a.store.addExpense({ date: '2026-11-01', amount: 1 });
    a.store.addExpense({ date: '2026-12-01', amount: 1 });
    assert.equal(a.store.expenses().length, 1000);
    const r = await fetch(a.base + '/api/export.csv?month=2026-11', { headers: { Cookie: a.cookie() } });
    assert.equal(r.status, 200);
    assert.equal((await r.text()).trim().split('\n').length, 1201);
});

test('Solo POST inicia el asistente, fuerza Equipo AI o inicia Spotify', async t => {
    const llamadas = [];
    const a = await boot({ servicios: {
        assistant: { status: opciones => { if (opciones?.start) llamadas.push('inicio'); return {}; } },
        aiTeam: { snapshot: ({ refresh }) => { if (refresh) llamadas.push('equipo'); return {}; }, resets: () => [] },
        spotify: { authUrl: () => { llamadas.push('spotify'); return 'https://example.org/'; } }
    } });
    t.after(a.close);
    const post = { method: 'POST', body: {} };
    await a.call('/api/auth/setup', { ...post, body: { user: 'prueba', password: 'solo-para-pruebas' } });
    assert.equal((await a.call('/api/assistant/status?start=1')).status, 200);
    assert.equal((await a.call('/api/ai/team?refresh=1')).status, 200);
    assert.equal((await a.call('/api/spotify/auth')).status, 405);
    assert.deepEqual(llamadas, []);
    await a.call('/api/assistant/start', post);
    await a.call('/api/ai/team', post);
    assert.deepEqual((await a.call('/api/spotify/auth', post)).body, { url: 'https://example.org/' });
    assert.deepEqual(llamadas, ['inicio', 'equipo', 'spotify']);
});

test('Siri conserva la respuesta completa y solo activa el guardado directo para gastos', async () => {
    const llamadas = [];
    const answer = '## Clima\n- **Hoy** llueve.\n- Mañana sale el sol. Otra frase.';
    const assistant = { local:async ({question, direct}) => {
        llamadas.push(direct);
        if (question === 'Confirma el cambio') return { answer:'¿Confirmas?', action:{ type:'event_update', label:'Mover' } };
        if (question === 'Confirma el pedido') return { answer:'¿Agrego la película? Toca Confirmar.', choices:[{ text:'confirmo' }] };
        return { answer, resumenVoz:question.includes('reporte') ? 'Todo en orden.' : null };
    } };
    const t = await boot({ servicios:{ assistant } });
    try {
        await t.call('/api/auth/setup', { method:'POST', body:{ user:'h', password:'una-clave-larga' } });
        const device = (await t.call('/api/atajos/devices', { method:'POST', body:{ name:'Prueba' } })).body;
        const pedir = async text => (await t.call('/api/ingest/dictado', {
            method:'POST', body:{ text }, headers:{ Authorization:'Bearer ' + device.token },
        })).body;
        assert.deepEqual(await pedir('¿Cómo está el clima?'), { answer, message:'Hoy llueve. Mañana sale el sol.', saved:0 });
        assert.equal((await pedir('Dame un reporte')).message, 'Todo en orden.');
        await pedir('Pon Golden en la Echo');
        await pedir('Compré una hamburguesa por 6.99');
        assert.deepEqual(llamadas, [false, false, false, true]);
        assert.match((await pedir('Confirma el cambio')).message, /confirmación.*chat/);
        assert.equal((await pedir('Confirma el pedido')).message, '¿Agrego la película? Di «confirmo» o «cancelar».');
    } finally { t.close(); }
});

test('TV apagada por dictado y chat, con y sin dirección o duplicado ThinQ', async ctx => {
    const ordenes = [];
    let lista, reloj = Date.now();
    ctx.mock.method(Date, 'now', () => reloj);   // la foto de equipos dura 60 s: cada cambio de lista avanza el reloj
    const poner = nueva => { lista = nueva; reloj += 61000; };
    const devices = { entities:async () => lista, act:async o => { ordenes.push(o); return { ok:true }; } };
    const t = await boot({ crearServicios:store => ({
        assistant:createOllamaAssistant({ store, devices, fetchImpl:async () => { throw Error('Sin red'); }, startService:async () => {} }),
    }) });
    try {
        const method = 'POST';
        await t.call('/api/auth/setup', { method, body:{ user:'h', password:'una-clave-larga' } });
        const device = (await t.call('/api/atajos/devices', { method, body:{ name:'Prueba' } })).body;
        const siri = async text => (await t.call('/api/ingest/dictado', {
            method, body:{ text }, headers:{ Authorization:'Bearer ' + device.token },
        })).body.message;
        const chat = async question => (await t.call('/api/assistant/ask', { method, body:{ question } })).body.answer;
        const tv = { id:'webos:sala', name:'TV de la sala', type:'DEVICE_TV', source:'local', state:'Apagado', actions:[], wake_available:true };
        const nube = { id:'lg', name:'Jarvis', type:'DEVICE_TV', actions:[] };
        const aire = { id:'ac', name:'Ultron', type:'DEVICE_AIR_CONDITIONER', actions:[] };
        poner([aire, nube]);
        await chat('¿Está prendida la tele?');
        for (const duplicada of [true, false]) for (const wake_available of [true, false]) {
            poner([aire, ...(duplicada ? [nube] : []), { ...tv, wake_available }]);
            for (const frase of ['enciende la tele','enciende la televisión','prende la tv','enciende la televisión, por favor','Casita, enciende la tele']) {
                for (const pedir of [siri, chat]) {
                    const respuesta = await pedir(frase);
                    assert.match(respuesta, wake_available ? /Mandé la señal para encender/i : /dirección.*Hogar/i);
                    assert.deepEqual(ordenes.splice(0), wake_available ? [{ entity_id:tv.id, action:'power_on', value:null, confirmed:true }] : []);
                }
            }
        }
        poner([tv, { ...tv, id:'webos:cuarto', name:'TV del cuarto' }]);
        const mensaje = await siri('enciende la tele');
        assert.match(mensaje, /sala.*cuarto.*Di «(.+)»/i);
        assert.equal(ordenes.length, 0);
        await siri(mensaje.match(/«(.+)»/)[1]);
        assert.deepEqual(ordenes.splice(0).map(o => o.entity_id), [tv.id]);
        poner([aire]);
        assert.match(await siri('enciende Ultron'), /ThinQ/);
    } finally { t.close(); }
});

test('Dictado devuelve un mensaje aun si falla o continúa en segundo plano y ask registra los errores', async ctx => {
    const lineas = [], anotar = linea=>lineas.push(linea);
    const espera = Promise.withResolvers(), esperaFalla = Promise.withResolvers();
    const avisos = [];
    const notifier = {notify:async (categoria,mensaje)=>{avisos.push({categoria,...mensaje})}};
    const assistant = {local:async ({question})=>{
        if (question==='Espera privada') return espera.promise;
        if (question==='Espera y falla') return esperaFalla.promise;
        throw new TypeError(question);
    }};
    const t = await boot({servicios:{assistant,notifier,plazoSiriMs:25},log:{log:anotar,error:anotar}});
    ctx.after(t.close);
    const method = 'POST';
    await t.call('/api/auth/setup',{method,body:{user:'h',password:'una-clave-larga'}});
    const d = (await t.call('/api/atajos/devices',{method,body:{name:'Prueba'}})).body;
    const siri = (text,llave=d.token)=>t.call('/api/ingest/dictado',{method,body:{text},headers:{Authorization:'Bearer '+llave}});
    assert.equal((await siri('Privado','invalida')).status,401);
    const fallo = await siri('Privado');
    assert.equal(fallo.status,200);
    assert.ok(fallo.body.message);
    assert.match(lineas.at(-1),/^Atajo dictado · Prueba · 200 · \d+ ms · error TypeError$/);
    for (const [question,status] of [['',400],['Privado',500]]) {
        const r = await t.call('/api/assistant/ask',{method,body:{question}});
        assert.equal(r.status,status);
        assert.ok(r.body.error);
        assert.ok(lineas.at(-1).startsWith('Asistente · error '+status+' · /api/assistant/ask · '));
    }
    for (const texto of ['sí','ok']) assert.equal((await siri(texto)).body.message,'No te escuché bien');
    const vacio = await siri('   ');
    assert.equal(vacio.body.message,'No te escuché; intenta de nuevo.');
    assert.equal(avisos.length,0);
    assert.match((await siri('Espera privada')).body.message,/Sigo en eso; te aviso en el teléfono/);
    const historial = ()=>t.store.db.prepare('SELECT role,text FROM ai_message ORDER BY id').all();
    assert.equal(historial().length,0);
    espera.resolve({answer:'Terminé'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(historial().map(r=>r.text),['Espera privada','Terminé']);
    assert.equal(avisos.length,1);
    assert.equal(avisos[0].categoria,'asistente');
    assert.deepEqual(avisos[0].profiles,[d.profile ?? avisos[0].profiles[0]]);
    assert.equal(avisos[0].body,'Terminé');
    const antes = lineas.length;
    assert.match((await siri('Espera y falla')).body.message,/Sigo en eso/);
    esperaFalla.reject(new RangeError('privado'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(avisos.length,2);
    assert.match(avisos[1].body,/No pude completar/);
    const nuevas = lineas.slice(antes).filter(l=>/error RangeError/.test(l));
    assert.equal(nuevas.length,1);
    assert.doesNotMatch(nuevas[0],/privado|\n/);
    assert.doesNotMatch(lineas.join(' '),/privad/i);
});

test('Reproduce El Sonidito responde ante Spotify fallido y Alexa colgada sin turnos huérfanos', async ctx => {
    const spotify = {devices:async()=>[],search:async()=>{throw new Error('fallo simulado')}};
    const alexa = {devices:()=>new Promise(()=>{})};
    const t = await boot({crearServicios:store=>({assistant:createOllamaAssistant({store,spotify,alexa,fetchImpl:()=>assert.fail()})})});
    ctx.after(t.close);
    const method = 'POST';
    await t.call('/api/auth/setup',{method,body:{user:'h',password:'una-clave-larga'}});
    const preguntar = ()=>t.call('/api/assistant/ask',{method,body:{question:'Reproduce la canción El Sonidito'}});
    assert.ok((await preguntar()).body.answer);
    spotify.search = async()=>({tracks:[{title:'El Sonidito',artists:['Prueba'],uri:'uno'}]});
    assert.match((await preguntar()).body.answer,/Alexa no respondió/);
    assert.deepEqual(t.store.db.prepare('SELECT role FROM ai_message ORDER BY id').all().map(r=>r.role),['user','assistant','user','assistant']);
});

test('Interruptor de Ollama apagado por defecto, sin arranque ni precarga', async t => {
    const visitas = [];
    const login = 'miembro@example.org';
    const casa = await boot({ env:{ TAILSCALE_USER:'principal@example.org', TAILSCALE_MEMBER:login }, crearServicios:store => ({
        assistant:createOllamaAssistant({ store, startService:() => visitas.push('inicio'),
            fetchImpl:async url => { visitas.push(url); return Response.json({models:[{name:'qwen3.5:9b',size_vram:1048576}]}); } }),
    }) });
    t.after(() => { casa.close(); casa.store.db.close(); });
    await casa.call('/api/auth/setup',{method:'POST',body:{user:'prueba',password:'una-clave-larga'}});
    const ruta = '/api/sistema/ollama';
    const cambiar = activo => casa.call(ruta,{method:'PUT',body:{activo}});
    assert.deepEqual((await casa.call(ruta)).body,{activo:false, instalado:false, cargado:false});
    for (const op of ['warm','start']) await casa.call('/api/assistant/'+op,{method:'POST',body:{}});
    const headers = { 'Tailscale-User-Login':login, Cookie:enrollDevice(casa.store.db,{login,profile:'member'}) };
    assert.equal((await casa.call(ruta,{method:'PUT',headers,body:{activo:true}})).status,403);
    assert.equal((await cambiar('true')).status,400);
    assert.deepEqual(visitas,[]);
    assert.deepEqual((await cambiar(true)).body,{activo:true, instalado:true, cargado:true});
    visitas.length = 0;
    assert.deepEqual((await cambiar(false)).body,{activo:false, instalado:true, cargado:false});
    assert.deepEqual(visitas,[]);
});

test('Vocabulario privado, permisos de administración, corrección y cobertura sin texto',async t=>{
    const login='miembro@example.org';
    let vocab;
    const casa=await boot({env:{TAILSCALE_USER:'principal@example.org',TAILSCALE_MEMBER:login},
        crearServicios:store=>{
            const assistant=createOllamaAssistant({store});
            vocab=assistant.motor.vocabulario;
            return {assistant};
        }});
    t.after(()=>{casa.close();casa.store.db.close();});
    await casa.call('/api/auth/setup',{method:'POST',body:{user:'prueba',password:'una-clave-larga'}});
    const headers={'Tailscale-User-Login':login,Cookie:enrollDevice(casa.store.db,{login,profile:'member'})};
    const ruta='/api/asistente/propuestas', cobertura='/api/asistente/cobertura';
    vocab.proponer('owner','consulta sintética','codex','agenda');
    const {propuestas,total,intenciones}=(await casa.call(ruta+'?estado=pendiente')).body;
    assert.equal(total,0);
    assert.deepEqual(propuestas,[]);
    for (const p of [ruta,cobertura]) assert.equal((await casa.call(p,{headers})).status,403);
    assert.equal((await casa.call('/api/asistente/probar',{headers,method:'POST',body:{modo:'equipos'}})).status,403);
    const aprendidas='/api/asistente/aprendidas';
    casa.store.setSetting('vocabulario:musica:owner',[{title:'Tema',artists:['Artista'],uri:'pista',elegida:true,creada:1}]);
    casa.store.db.prepare("INSERT INTO ai_ejemplo(profile,frase,intent,origen,creado) VALUES(?,?,?,?,?)").run('owner','consulta','agenda','eleccion',0);
    const [tema,ejemplo]=(await casa.call(aprendidas)).body;
    assert.equal(ejemplo.entendio,'Agenda');
    assert.equal((await casa.call(aprendidas+'/'+ejemplo.id,{method:'DELETE',headers,body:{}})).status,204);
    assert.equal((await casa.call(aprendidas)).body.length,2);
    assert.equal((await casa.call(aprendidas+'/'+ejemplo.id,{method:'DELETE',body:{}})).status,204);
    assert.equal(tema.origen,'musica');
    assert.deepEqual((await casa.call(aprendidas,{headers})).body,[]);
    for (const h of [headers,{}]) {
        assert.equal((await casa.call(aprendidas+'/'+tema.id,{method:'DELETE',headers:h,body:{}})).status,204);
        assert.equal((await casa.call(aprendidas)).body.length,h===headers?1:0);
    }
    const informe=(await casa.call(cobertura)).body;
    assert.deepEqual(informe.semana,{reglas:0,clasificador:0,respaldo:0});
    assert.ok(informe.porIntencion.length>30);
    assert.ok(!JSON.stringify(informe).includes('consulta sintética'));
});

test('Solo el administrador puede consultar y optimizar la memoria', async t => {
    const login = 'miembro@example.org';
    const casa = await boot({ env:{ TAILSCALE_USER:'principal@example.org', TAILSCALE_MEMBER:login } });
    t.after(() => { casa.close(); casa.store.db.close(); });
    await casa.call('/api/auth/setup',{method:'POST',body:{user:'prueba',password:'una-clave-larga'}});
    const ruta = '/api/sistema/optimizar';
    const headers = { 'Tailscale-User-Login':login, Cookie:enrollDevice(casa.store.db,{login,profile:'member'}) };
    assert.equal((await casa.call('/api/sistema/memoria',{headers})).status,403);
    assert.equal((await casa.call(ruta,{method:'POST',headers,body:{apps:[],voz:false}})).status,403);
    assert.equal((await casa.call(ruta,{method:'POST',body:{apps:['chrome'],voz:false}})).status,400);
});
