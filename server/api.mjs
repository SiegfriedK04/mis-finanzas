// Las rutas de la app (/api/…) y la lectura de Gmail. createApp() recibe sus piezas (base de datos, IA, Gmail, lector de
// PDF) para que las pruebas usen versiones falsas.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { KIND_CATEGORY } from './db.mjs';
import { readEmailReceipt, readPhotoReceipt, rereadDraft } from './receipts.mjs';
import { auth as makeAuth, sealer } from './auth.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);

export function createApp({ store, ai, assistant = null, devices = null, gmail, pdfText, env = {}, staticDir = null, log = console }) {
    const secure = env.COOKIE_SECURE === '1' || env.COOKIE_SECURE === 'true';
    // the address people open it at when a proxy in front rewrites Host: "https://finanzas.example"
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    const auth = makeAuth(store, { secure });
    const box = sealer(env.APP_SECRET);
    const categoryFor = (kind) => store.categoryByName(KIND_CATEGORY[kind] || 'Otros')?.id ?? null;
    const sync = { running: false, last: null };

    /* ---------- Gmail ---------- */
    const gmailCfg = () => { const g = store.getSetting('gmail'); return g?.user && g.password ? { user: g.user, appPassword: box.open(g.password) } : null; };
    async function syncGmail({ days = null } = {}) {
        const cfg = gmailCfg();
        if (!cfg) { throw new Error('Conecta Gmail primero (Ajustes)'); }
        if (sync.running) { return sync.last; }
        sync.running = true;
        const t0 = Date.now(), r = { ts: t0, read: 0, added: 0, confirmed: 0, skipped: 0, unread: 0, error: null };
        try {
            const back = days ?? (store.getSetting('gmail:lastSync') ? 7 : Number(store.getSetting('gmail:firstDays', 30)));
            const mails = await gmail.fetchReceiptEmails(cfg, { days: back, seen: (id) => store.seen(id) });
            const autoConfirm = store.getSetting('autoConfirmExact', true);
            for (const { msgId, message } of mails) {
                r.read++;
                try {
                    const got = await readEmailReceipt(message, { ask: ai.ask, pdfText, categoryFor, by: ai.name });
                    if (got.skip) { r.skipped++; store.markSeen(msgId, `skip: ${got.skip}`); continue; }
                    const confirm = got.exact && autoConfirm && got.draft.amount != null;
                    const id = store.addExpense({ ...got.draft, source: 'email', status: confirm ? 'confirmed' : 'draft', source_key: got.key || `msg:${msgId}` });
                    if (id) { r.added++; if (confirm) { r.confirmed++; store.markRecurringPaid(store.getExpense(id)); } if (got.unread) { r.unread++; } }
                    store.markSeen(msgId, id ? `expense ${id}` : 'already saved');
                } catch (e) { log.error?.(`receipt ${msgId}: ${e.message}`); r.unread++; }
            }
            store.setSetting('gmail:lastSync', Date.now());
        } catch (e) { r.error = e.message; throw e; }
        finally { r.ms = Date.now() - t0; sync.last = r; sync.running = false; store.setSetting('gmail:lastResult', r); }
        return r;
    }

    /* ---------- HTTP ---------- */
    const send = (res, code, body, headers = {}) => {
        const buf = Buffer.from(JSON.stringify(body));
        res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', ...headers });
        res.end(buf);
    };
    const readJson = (req, limit = 1e6) => new Promise((resolve, reject) => {
        let size = 0; const chunks = [];
        req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Demasiado grande'), { code: 413 })); req.destroy(); } else { chunks.push(c); } });
        req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('JSON inválido'), { code: 400 })); } });
        req.on('error', reject);
    });
    function serveStatic(req, res, path) {
        if (!staticDir) { return false; }
        const file = normalize(join(staticDir, decodeURIComponent(path === '/' ? '/index.html' : path)));
        const target = file.startsWith(normalize(staticDir)) && existsSync(file) && statSync(file).isFile() ? file : join(staticDir, 'index.html');
        if (!existsSync(target)) { return false; }
        const long = /\/assets\//.test(target.replaceAll('\\', '/'));
        res.writeHead(200, { 'Content-Type': TYPES[extname(target)] || 'application/octet-stream', 'Cache-Control': long ? 'public, max-age=31536000, immutable' : 'no-cache',
            'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
        res.end(readFileSync(target));
        return true;
    }
    const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

    async function handle(req, res) {
        const url = new URL(req.url, 'http://local'), p = url.pathname, m = req.method;
        if (!p.startsWith('/api/')) { if (m === 'GET' && serveStatic(req, res, p)) { return; } return send(res, 404, { error: 'No existe' }); }
        // a change only from this app's own pages: JSON body (a form on another site can't send one) and no foreign Origin
        if (m !== 'GET') {
            const origin = req.headers.origin, hosts = [req.headers['x-forwarded-host'], req.headers.host].filter(Boolean);
            const okOrigin = !origin || hosts.includes(new URL(origin).host) || allowed.includes(origin.replace(/\/$/, ''));
            if (!/application\/json/.test(req.headers['content-type'] || '') || !okOrigin) { return send(res, 403, { error: 'Solo desde la app' }); }
        }
        try {
            /* -- sign-in -- */
            if (p === '/api/auth/state' && m === 'GET') { return send(res, 200, { setup: !auth.account(), signedIn: auth.signedIn(req), user: auth.signedIn(req) ? auth.account()?.user : null }); }
            if (p === '/api/auth/setup' && m === 'POST') { return send(res, 200, { ok: true }, { 'Set-Cookie': auth.setup(await readJson(req)) }); }
            if (p === '/api/auth/login' && m === 'POST') { return send(res, 200, { ok: true }, { 'Set-Cookie': auth.login(await readJson(req), ipOf(req)) }); }
            if (p === '/api/auth/logout' && m === 'POST') { return send(res, 200, { ok: true }, { 'Set-Cookie': auth.logout(req) }); }
            if (!auth.signedIn(req)) { return send(res, 401, { error: 'Inicia sesión' }); }
            if (p === '/api/auth/password' && m === 'POST') { return send(res, 200, { ok: true }, { 'Set-Cookie': auth.changePassword(await readJson(req)) }); }

            /* -- overview -- */
            if (p === '/api/summary' && m === 'GET') {
                const month = /^\d{4}-\d{2}$/.test(url.searchParams.get('month') || '') ? url.searchParams.get('month') : thisMonth();
                const soon = new Date(Date.now() + 14 * 86400e3).toLocaleDateString('en-CA');
                return send(res, 200, { ...store.summary(month, url.searchParams.get('person') || null), drafts: store.drafts().length, upcoming: store.recurring().filter(r => r.next_due <= soon),
                    projects: store.projects().slice(0, 4), alerts: store.alerts(), sync: store.getSetting('gmail:lastResult') });
            }
            if (p === '/api/people' && m === 'GET') { return send(res, 200, store.people()); }
            if (p === '/api/people' && m === 'POST') { return send(res, 200, { id: store.savePerson(await readJson(req)) }); }
            let r = p.match(/^\/api\/people\/(\d+)$/);
            if (r && m === 'PATCH') { return send(res, 200, { id: store.savePerson({ ...(await readJson(req)), id: Number(r[1]) }) }); }
            if (r && m === 'DELETE') { store.archivePerson(r[1]); return send(res, 200, { ok: true }); }
            if (p === '/api/income-sources' && m === 'GET') { return send(res, 200, store.incomeSources()); }
            if (p === '/api/income-sources' && m === 'POST') { return send(res, 200, { id: store.saveIncomeSource(await readJson(req)) }); }
            r = p.match(/^\/api\/income-sources\/(\d+)$/);
            if (r && m === 'PATCH') { return send(res, 200, { id: store.saveIncomeSource({ ...(await readJson(req)), id: Number(r[1]) }) }); }
            if (r && m === 'DELETE') { store.stopIncomeSource(r[1]); return send(res, 200, { ok: true }); }
            if (p === '/api/incomes' && m === 'GET') { return send(res, 200, store.incomes({ month: url.searchParams.get('month') || null, person_id: url.searchParams.get('person') || null })); }
            if (p === '/api/incomes' && m === 'POST') { return send(res, 200, { id: store.addIncome(await readJson(req)) }); }
            r = p.match(/^\/api\/incomes\/(\d+)$/);
            if (r && m === 'DELETE') { store.deleteIncome(r[1]); return send(res, 200, { ok: true }); }
            if (p === '/api/categories' && m === 'GET') { return send(res, 200, store.categories()); }
            if (p === '/api/categories' && m === 'POST') { return send(res, 200, { id: store.saveCategory(await readJson(req)) }); }
            r = p.match(/^\/api\/categories\/(\d+)$/);
            if (r && m === 'DELETE') { store.archiveCategory(r[1]); return send(res, 200, { ok: true }); }
            if (p === '/api/budget' && m === 'POST') { const b = await readJson(req); store.setBudget(b.category_id, b.amount, b.month || null, b.person_id || null); return send(res, 200, { ok: true }); }

            /* -- expenses -- */
            if (p === '/api/expenses' && m === 'GET') {
                return send(res, 200, store.expenses({ month: url.searchParams.get('month') || null, category_id: url.searchParams.get('category') || null,
                    from: url.searchParams.get('from') || null, to: url.searchParams.get('to') || null,
                    person_id: url.searchParams.get('person') || null, q: (url.searchParams.get('q') || '').slice(0, 60) }));
            }
            if (p === '/api/expenses' && m === 'POST') { const id = store.addExpense({ ...(await readJson(req)), source: 'manual', status: 'confirmed', source_key: null }); return send(res, 200, store.getExpense(id)); }
            if (p === '/api/drafts' && m === 'GET') { return send(res, 200, store.drafts()); }
            r = p.match(/^\/api\/expenses\/(\d+)$/);
            if (r && m === 'PATCH') { return send(res, 200, store.updateExpense(r[1], await readJson(req))); }
            if (r && m === 'DELETE') { store.deleteExpense(r[1]); return send(res, 200, { ok: true }); }
            r = p.match(/^\/api\/expenses\/(\d+)\/reread$/);
            if (r && m === 'POST') {
                const d = store.getExpense(r[1]);
                const got = await rereadDraft(d, { ask: ai.ask, categoryFor, by: ai.name });
                store.db.prepare('UPDATE expense SET date = ?, amount = ?, vendor = ?, category_id = ?, note = NULL, data = ?, updated = ? WHERE id = ?')
                    .run(got.date, got.amount, got.vendor, got.category_id, JSON.stringify(got.data), Date.now(), d.id);
                return send(res, 200, store.getExpense(d.id));
            }
            if (p === '/api/expenses/photo' && m === 'POST') {
                const b = await readJson(req, 9e6);
                if (!['image/jpeg', 'image/png', 'image/webp'].includes(b.type) || typeof b.data !== 'string') { throw Object.assign(new Error('Manda una foto JPG, PNG o WebP'), { code: 400 }); }
                const d = await readPhotoReceipt({ data: b.data, type: b.type }, { ask: ai.ask, categoryFor, by: ai.name });
                const id = store.addExpense({ ...d, source: 'photo', status: 'draft' });
                return send(res, 200, { ...store.getExpense(id), duplicate: store.possibleDuplicate(store.getExpense(id)) });
            }
            if (p === '/api/export.csv' && m === 'GET') {
                const cats = new Map(store.categories().map(c => [c.id, c.name]));
                const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
                const rows = store.expenses({ month: url.searchParams.get('month') || null }).map(e => [e.date, e.amount, q(e.vendor), q(cats.get(e.category_id) || ''), q(e.note), e.source].join(','));
                res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="gastos.csv"', 'Cache-Control': 'no-store' });
                return res.end('﻿fecha,monto,comercio,categoria,nota,origen\n' + rows.join('\n'));
            }

            /* -- shopping lists -- */
            if (p === '/api/lists' && m === 'GET') { return send(res, 200, store.lists()); }
            if (p === '/api/lists' && m === 'POST') { return send(res, 200, { id: store.addList(await readJson(req)) }); }
            r = p.match(/^\/api\/lists\/(\d+)$/);
            if (r && m === 'PATCH') { store.updateList(r[1], await readJson(req)); return send(res, 200, { ok: true }); }
            if (r && m === 'DELETE') { store.deleteList(r[1]); return send(res, 200, { ok: true }); }
            r = p.match(/^\/api\/lists\/(\d+)\/items$/);
            if (r && m === 'POST') { return send(res, 200, { id: store.addItem(r[1], await readJson(req)) }); }
            r = p.match(/^\/api\/lists\/(\d+)\/checkout$/);
            if (r && m === 'POST') { return send(res, 200, { id: store.checkout(r[1], await readJson(req)) }); }
            r = p.match(/^\/api\/lists\/(\d+)\/clear$/);
            if (r && m === 'POST') { store.clearDone(r[1]); return send(res, 200, { ok: true }); }
            r = p.match(/^\/api\/lists\/(\d+)\/reset$/);
            if (r && m === 'POST') { store.resetList(r[1]); return send(res, 200, { ok: true }); }
            r = p.match(/^\/api\/lists\/(\d+)\/duplicate$/);
            if (r && m === 'POST') { return send(res, 200, { id: store.duplicateList(r[1], await readJson(req)) }); }
            r = p.match(/^\/api\/items\/(\d+)$/);
            if (r && m === 'PATCH') { store.updateItem(r[1], await readJson(req)); return send(res, 200, { ok: true }); }
            if (r && m === 'DELETE') { store.deleteItem(r[1]); return send(res, 200, { ok: true }); }

            /* -- bills and subscriptions -- */
            if (p === '/api/recurring' && m === 'GET') { return send(res, 200, store.recurring(url.searchParams.get('all') === '1')); }
            if (p === '/api/recurring' && m === 'POST') { return send(res, 200, { id: store.saveRecurring(await readJson(req)) }); }
            r = p.match(/^\/api\/recurring\/(\d+)$/);
            if (r && m === 'PATCH') { const b = await readJson(req); b.active ? store.resumeRecurring(r[1]) : store.stopRecurring(r[1]); return send(res, 200, { ok: true }); }
            if (r && m === 'DELETE') { store.stopRecurring(r[1]); return send(res, 200, { ok: true }); }
            r = p.match(/^\/api\/recurring\/(\d+)\/pay$/);
            if (r && m === 'POST') { return send(res, 200, { id: store.payRecurring(r[1], await readJson(req)) }); }

            /* -- household projects, tasks and local agenda -- */
            if (p === '/api/projects' && m === 'GET') { return send(res, 200, store.projects()); }
            if (p === '/api/projects' && m === 'POST') { const id = store.saveProject(await readJson(req)); return send(res, 200, store.getProject(id)); }
            r = p.match(/^\/api\/projects\/(\d+)$/);
            if (r && m === 'GET') { const got = store.getProject(r[1]); return got ? send(res, 200, got) : send(res, 404, { error: 'Ese proyecto ya no existe' }); }
            if (r && m === 'PATCH') { const id = store.saveProject({ ...(await readJson(req)), id: Number(r[1]) }); return send(res, 200, store.getProject(id)); }
            if (r && m === 'DELETE') { store.archiveProject(r[1]); return send(res, 200, { ok: true }); }
            r = p.match(/^\/api\/projects\/(\d+)\/contributions$/);
            if (r && m === 'POST') { return send(res, 200, { id: store.addContribution(r[1], await readJson(req)) }); }
            r = p.match(/^\/api\/projects\/(\d+)\/tasks$/);
            if (r && m === 'POST') { return send(res, 200, { id: store.saveTask({ ...(await readJson(req)), project_id: Number(r[1]) }) }); }
            r = p.match(/^\/api\/contributions\/(\d+)$/);
            if (r && m === 'DELETE') { store.deleteContribution(r[1]); return send(res, 200, { ok: true }); }
            r = p.match(/^\/api\/tasks\/(\d+)$/);
            if (r && m === 'PATCH') { const b = await readJson(req); return send(res, 200, { id: store.saveTask({ ...b, id: Number(r[1]) }) }); }
            if (r && m === 'DELETE') { store.deleteTask(r[1]); return send(res, 200, { ok: true }); }
            if (p === '/api/agenda' && m === 'GET') {
                const from = url.searchParams.get('from') || '0000-01-01', to = url.searchParams.get('to') || '9999-12-31';
                return send(res, 200, { events: store.agenda({ from, to }), alerts: store.alerts() });
            }
            if (p === '/api/agenda/events' && m === 'POST') { return send(res, 200, { id: store.saveCalendarEvent(await readJson(req)) }); }
            r = p.match(/^\/api\/agenda\/events\/(event|task|project|payment)\/(\d+)$/);
            if (r && m === 'PATCH') { return send(res, 200, { id: store.updateAgendaEntry(r[1], r[2], await readJson(req)) }); }
            if (r && m === 'DELETE') {
                if (r[1] !== 'event') { throw new Error('Solo los eventos personales se eliminan desde la agenda'); }
                store.deleteCalendarEvent(r[2]); return send(res, 200, { ok: true });
            }

            /* -- local financial assistant -- */
            if (p === '/api/assistant/status' && m === 'GET') { return send(res, 200, assistant ? await assistant.status() : { ok: false, detail: 'Asistente no disponible' }); }
            if (p === '/api/assistant/model' && m === 'POST') { if (!assistant) { throw new Error('Asistente no disponible'); } return send(res, 200, await assistant.configure((await readJson(req)).model)); }
            if (p === '/api/assistant/ask' && m === 'POST') { if (!assistant) { throw new Error('Asistente no disponible'); } return send(res, 200, await assistant.ask(await readJson(req))); }
            if (p === '/api/assistant/actions/pay-today' && m === 'POST') { return send(res, 200, store.payRecurringToday()); }

            /* -- Home Assistant and Alexa bridge -- */
            if (p === '/api/devices/status' && m === 'GET') { return send(res, 200, devices ? await devices.status() : { ok: false, connected: false, detail: 'Integración no disponible' }); }
            if (p === '/api/devices' && m === 'GET') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.entities()); }
            if (p === '/api/devices/connect' && m === 'POST') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.connect(await readJson(req))); }
            if (p === '/api/devices' && m === 'DELETE') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } devices.disconnect(); return send(res, 200, { ok: true }); }
            if (p === '/api/devices/action' && m === 'POST') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.act(await readJson(req))); }
            if (p === '/api/devices/alexa' && m === 'POST') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.alexa(await readJson(req))); }

            /* -- settings, Gmail, AI -- */
            if (p === '/api/settings' && m === 'GET') {
                const g = store.getSetting('gmail');
                return send(res, 200, { gmail: g?.user ? { user: g.user, connected: !!g.password } : null, lastSync: store.getSetting('gmail:lastSync'), lastResult: store.getSetting('gmail:lastResult'),
                    syncing: sync.running, autoConfirmExact: store.getSetting('autoConfirmExact', true), firstDays: store.getSetting('gmail:firstDays', 30), ai: ai.name, user: auth.account()?.user });
            }
            if (p === '/api/settings' && m === 'POST') {
                const b = await readJson(req);
                if (typeof b.autoConfirmExact === 'boolean') { store.setSetting('autoConfirmExact', b.autoConfirmExact); }
                if (Number.isInteger(b.firstDays) && b.firstDays >= 1 && b.firstDays <= 365) { store.setSetting('gmail:firstDays', b.firstDays); }
                return send(res, 200, { ok: true });
            }
            if (p === '/api/gmail' && m === 'POST') {
                const b = await readJson(req), user = String(b.user || '').trim().toLowerCase(), pw = String(b.appPassword || '').replace(/\s+/g, '');
                if (!/^[^@\s]+@[^@\s]+$/.test(user)) { throw Object.assign(new Error('Escribe tu correo de Gmail'), { code: 400 }); }
                if (!/^[a-z]{16}$/i.test(pw)) { throw Object.assign(new Error('La contraseña de aplicación son 16 letras (Google la muestra en 4 grupos)'), { code: 400 }); }
                await gmail.testGmail({ user, appPassword: pw });
                store.setSetting('gmail', { user, password: box.seal(pw) });
                syncGmail().catch(e => log.error?.(`gmail: ${e.message}`));
                return send(res, 200, { ok: true });
            }
            if (p === '/api/gmail' && m === 'DELETE') { store.setSetting('gmail', null); return send(res, 200, { ok: true }); }
            if (p === '/api/gmail/sync' && m === 'POST') { const b = await readJson(req); return send(res, 200, await syncGmail({ days: Number.isInteger(b.days) ? Math.min(365, Math.max(1, b.days)) : null })); }
            if (p === '/api/ai/status' && m === 'GET') { return send(res, 200, { name: ai.name, ...(await ai.status()) }); }
            return send(res, 404, { error: 'No existe' });
        } catch (e) {
            const code = e.code === 413 || e.code === 400 ? e.code : /^(Falta|Escribe|Elige|Ponle|Marca|El |La |Esa|Ese|Este|Conecta|Manda|Usuario|Demasiados|Inicia)/.test(e.message) ? 400 : 500;
            if (code === 500) { log.error?.(`${m} ${p}: ${e.stack || e.message}`); }
            return send(res, code, { error: e.message });
        }
    }
    return { handle, syncGmail, gmailConfigured: () => !!gmailCfg() };
}
