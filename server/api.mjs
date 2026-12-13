import { household } from './household.mjs';
import { createProtection, checkDNS } from './protection.mjs';
import { createNetwork } from './network.mjs';
import { applyGallery } from './tv-gallery.mjs';
// Las rutas de la app (/api/…) y la lectura de Gmail. createApp() recibe sus piezas (base de datos, IA, Gmail, lector de
// PDF) para que las pruebas usen versiones falsas.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { KIND_CATEGORY } from './db.mjs';
import { readEmailReceipt, readPhotoReceipt, rereadDraft } from './receipts.mjs';
import { auth as makeAuth, sealer } from './auth.mjs';
import { createAiRouter } from './ai-router.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);

export function createApp({ store, ai, assistant = null, aiProviders = {}, devices = null, gmail, pdfText, env = {}, staticDir = null, log = console }) {
    const secure = env.COOKIE_SECURE === '1' || env.COOKIE_SECURE === 'true';
    // the address people open it at when a proxy in front rewrites Host: "https://finanzas.example"
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    const auth = makeAuth(store, { secure });
    const home=household(store,env,auth);
    const box = sealer(env.APP_SECRET);
    const protection=createProtection({store,secret:env.APP_SECRET});
    const network=createNetwork({store,secret:env.APP_SECRET});
    const router=createAiRouter({store,assistant,providers:aiProviders});
    const cache=new Map();
    function recent(key,ttl,load){
        const old=cache.get(key);
        if(old && old.until>Date.now())return old.result;
        const result=load().then(data=>({...data,at:Date.now()})).catch(()=>{
            if(cache.get(key)?.result===result)cache.delete(key);
            return {unavailable:true};
        });
        cache.set(key,{until:Date.now()+ttl,result});
        return result;
    }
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
            r.days = back;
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
            const actor=home.access(req);
            const local=home.local(req);
            const forbidden=()=>send(res,403,{error:'Este perfil no tiene permiso para realizar ese cambio.'});
            if (p==='/api/auth/state' && m==='GET'){
                return send(res,200,{setup:local&&!auth.account(),local,signedIn:!!actor,user:null,...(actor?home.describe(actor):{})});
            }
            if(p.startsWith('/api/auth/')&&!local)return forbidden();
            if(p==='/api/auth/setup'&&m==='POST')return send(res,200,{ok:true},{'Set-Cookie':auth.setup(await readJson(req))});
            if(p==='/api/auth/login'&&m==='POST'){
                const cookie=auth.login(await readJson(req),ipOf(req));
                home.audit('owner','Acceso por contraseña local');
                return send(res,200,{ok:true},{'Set-Cookie':cookie});
            }
            if(p==='/api/auth/logout'&&m==='POST')return send(res,200,{ok:true},{'Set-Cookie':auth.logout(req)});
            if(!actor)return send(res,401,{error:'Inicia sesión'});
            if(req.headers['x-casita-profile'] && req.headers['x-casita-profile']!==actor.id)return send(res,401,{error:'Cambió el perfil activo. Vuelve a entrar.'});
            const who=home.describe(actor);
            if(p==='/api/auth/password'&&m==='POST')return send(res,200,{ok:true},{'Set-Cookie':auth.changePassword(await readJson(req))});
            if(p==='/api/profile'&&m==='PATCH')return send(res,200,home.save(actor,await readJson(req,90000)));
            if(p==='/api/security'&&m==='GET')return send(res,200,home.security(actor));
            if(p==='/api/security'&&m==='POST')return who.admin?send(res,200,home.manage(actor,await readJson(req))):forbidden();
            if(!who.admin){
                const write=m!=='GET';
                if((p==='/api/people'||p.startsWith('/api/people/'))&&write)return forbidden();
                if((p==='/api/network/private'&&write)||p==='/api/network'||p==='/api/assistant/model')return forbidden();
                if(p.startsWith('/api/network/')&&write&&!(who.dns&&['/api/network/private/list','/api/network/content','/api/network/check'].includes(p)))return forbidden();
                if(!who.integrations&&(
                    p.startsWith('/api/gmail')||p==='/api/settings'||p==='/api/ai/status'||p==='/api/devices/connect'||
                    (p==='/api/devices'&&write)||(write&&/^\/api\/devices\/[^/]+\/(apps|autostart)$/.test(p))||
                    (p==='/api/assistant/status'&&url.searchParams.get('start')==='1')))return forbidden();
            }
            if(m!=='GET'&&/^\/api\/(network|devices|settings|gmail|assistant\/model|people)(\/|$)/.test(p)&&!['/api/network/check','/api/devices/action'].includes(p)){
                res.once('finish',()=>{if(res.statusCode<300)home.audit(actor.id,'Cambio · '+p.split('/')[2])});
            }
            return await store.asProfile(actor.id,async()=>{
            if (p==='/api/assistant/history'){
                if(m==='GET')return send(res,200,router.history(actor.id));
                if(m==='DELETE'){router.clear(actor.id);return send(res,200,{ok:true})}
            }
            /* -- uso de IA: solo cifras agregadas, nunca contenido; Stephany ve su propio uso -- */
            if (p==='/api/ai/usage'&&m==='GET')return send(res,200,router.usage({profile:who.admin&&url.searchParams.get('all')!=='0'?null:actor.id,days:url.searchParams.get('days')}));
            if (p==='/api/ai/routes'&&m==='GET')return send(res,200,router.routes());
            if(p==='/api/home/devices'&&m==='GET')return send(res,200,await recent('devices',20000,async()=>{
                if(!devices?.publicConfig().connected)return {connected:false};
                const {devices:items,cloudAvailable}=await devices.overview();
                return {connected:true,cloudAvailable,items:items.map(({id,name,online,state,type,readings})=>({
                    id,name,online,state,type,temperature:readings?.find(v=>v.label==='Temperatura')?.value
                }))};
            }));
            if(p==='/api/home/dns'&&m==='GET')return send(res,200,await recent('dns',180000,async()=>{
                const {configured,limits,totals,protection:enabled}=await protection.cloud();
                return {configured,limits,totals,enabled};
            }));
            if(p==='/api/home/today'&&m==='GET'){
                const from=new Date().toLocaleDateString('en-CA'),to=new Date(Date.now()+6*86400e3).toLocaleDateString('en-CA');
                const events=store.agenda({from,to}).map(({id,type,title,date,time,private_for})=>({id,type,title,date,time,private:!!private_for}));
                const count=store.db.prepare('SELECT COUNT(*) n FROM shop_item i JOIN shop_list l ON i.list_id=l.id WHERE l.archived=0 AND i.done=0').get().n;
                return send(res,200,{events,count});
            }
            if(m!=='GET'&&p.startsWith('/api/network/'))cache.delete('dns');
            if(m!=='GET'&&p.startsWith('/api/devices'))cache.delete('devices');
            /* -- overview -- */
            if (p === '/api/summary' && m === 'GET') {
                const filterPerson=Number(url.searchParams.get('person'));
                const personal=store.people().some(x=>x.id===filterPerson&&x.scope==='member');
                const month = /^\d{4}-\d{2}$/.test(url.searchParams.get('month') || '') ? url.searchParams.get('month') : thisMonth();
                const soon = new Date(Date.now() + 14 * 86400e3).toLocaleDateString('en-CA');
                return send(res, 200, { ...store.summary(month, url.searchParams.get('person') || null), drafts: store.drafts().length, upcoming: store.recurring().filter(r => r.next_due <= soon && (!personal||r.person_id===filterPerson)),
                    projects: store.projects().filter(p=>p.status==='active').slice(0, 8), alerts: store.alerts(), sync: who.integrations?store.getSetting('gmail:lastResult'):null });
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
            if (p === '/api/assistant/status' && m === 'GET') { return send(res, 200, assistant ? await assistant.status({ start: url.searchParams.get('start') === '1' }) : { ok: false, detail: 'Asistente no disponible' }); }
            if (p === '/api/assistant/model' && m === 'POST') { if (!assistant) { throw new Error('Asistente no disponible'); } return send(res, 200, await assistant.configure((await readJson(req)).model)); }
            if (p === '/api/assistant/ask' && m === 'POST') {
                const body=await readJson(req), stop=new AbortController();
                // si el navegador corta la petición (botón Detener, cambio de pantalla), se detiene el modelo y queda en el historial
                res.once('close',()=>{if(!res.writableEnded)stop.abort()});
                const prefs=who.preferences||{};
                const reply=await router.ask({profile:actor.id,question:body.question,month:body.month||thisMonth(),mode:body.mode,module:String(body.module||'asistente'),
                    task:'chat',lang:'es',callMe:prefs.callMe||'',signal:stop.signal});
                if(stop.signal.aborted)return;
                return send(res,200,reply); }
            if (p === '/api/assistant/actions/pay-today' && m === 'POST') { return send(res, 200, store.payRecurringToday()); }
            if (p === '/api/assistant/actions/confirm' && m === 'POST') {
                const action=await readJson(req);
                if (action.type==='pay_today') return send(res,200,store.payRecurringToday());
                if (action.type==='create_expense') {
                    const id=store.addExpense({...action.payload,source:'manual',status:'confirmed',source_key:null});
                    return send(res,200,{ok:true,id,message:'Gasto registrado'});
                }
                if (action.type==='complete_task') {
                    const task=store.openTasks().find(item=>item.id===Number(action.task_id));
                    if(!task)throw new Error('La tarea ya no está pendiente');
                    store.saveTask({...task,status:'done'});
                    return send(res,200,{ok:true,id:task.id,message:'Tarea completada'});
                }
                if (action.type==='device_action') {
                    if(!devices)throw new Error('Integración de dispositivos no disponible');
                    await devices.act({entity_id:action.entity_id,action:action.device_action,value:action.value,confirmed:true});
                    return send(res,200,{ok:true,message:'Acción enviada al dispositivo'});
                }
                throw new Error('La acción solicitada no está permitida');
            }

            /* -- Red y privacidad -- */
            if (p==='/api/network/casita.txt' && m==='GET') return protection.feed(res);
            if (p==='/api/network/content' && m==='GET') return send(res,200,protection.content());
            if (p==='/api/network/content' && m==='POST') return send(res,200,protection.save(await readJson(req)));
            if (p==='/api/network/check' && m==='POST') return send(res,200,await checkDNS());
            if (p==='/api/network/private' && m==='GET') return send(res,200,await protection.cloud());
            if (p==='/api/network/private' && m==='POST') return send(res,200,await protection.connect(await readJson(req)));
            if (p==='/api/network/private' && m==='DELETE') return send(res,200,protection.disconnect());
            if (p==='/api/network/private/list' && m==='POST') return send(res,200,await protection.toggle(await readJson(req)));
            if(p==='/api/network'&&m==='GET')return send(res,200,await network.status());
            if(p==='/api/network/device'&&m==='POST')return send(res,200,await network.device(await readJson(req)));
            if(p==='/api/network/connect'&&m==='POST')return send(res,200,await network.connect(await readJson(req)));
            if(p==='/api/network/protection'&&m==='POST')return send(res,200,await network.protection(await readJson(req)));
            if(p==='/api/network/disconnect'&&m==='POST')return send(res,200,network.disconnect());
            if (p === '/api/devices/status' && m === 'GET') { return send(res, 200, devices ? await devices.status() : { ok: false, connected: false, detail: 'Integración no disponible' }); }
            if (p === '/api/devices/overview' && m === 'GET' && devices) {
                const config=devices.publicConfig();
                return send(res,200,{...config,...(config.connected?await devices.overview():{devices:[],cloudAvailable:false})});
            }
            r = p.match(/^\/api\/devices\/([^/]+)\/power$/);
            if (r && m === 'GET' && devices) return send(res,200,await devices.tvStatus(decodeURIComponent(r[1])));
            if (p === '/api/devices' && m === 'GET') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.entities()); }
            if (p === '/api/devices/connect' && m === 'POST') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.connect(await readJson(req))); }
            if (p === '/api/devices' && m === 'DELETE') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } devices.disconnect(); return send(res, 200, { ok: true }); }
            if (p === '/api/devices/action' && m === 'POST') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.act(await readJson(req))); }
            r = p.match(/^\/api\/devices\/([^/]+)\/gallery$/);
            if(r && m==='POST'){
                const tv=store.getSetting('webOsDevices',[]).find(d=>d.id===decodeURIComponent(r[1]));
                if(!tv||tv.address!=='192.168.0.12'||!store.getSetting('webOsClientKeys',{})[tv.address])throw new Error('Esta TV no está vinculada al instalador de Casita Hub.');
                return send(res,200,await applyGallery(await readJson(req,6e6)));
            }
            r = p.match(/^\/api\/devices\/([^/]+)\/autostart$/);
            if (r && m === 'POST') {
                if (!devices) throw new Error('Integración de dispositivos no disponible');
                const body=await readJson(req);
                return send(res,200,devices.setAutoStart(decodeURIComponent(r[1]),body.enabled));
            }
            r = p.match(/^\/api\/devices\/([^/]+)\/apps$/);
            if (r && ['GET','POST'].includes(m)) { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.apps(decodeURIComponent(r[1]), m === 'POST')); }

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
            });
        } catch (e) {
            if (e.code === 'interrupted' || res.destroyed) { return; }
            const code = e.code === 413 || e.code === 400 ? e.code : /^(Type|Falta|Escribe|Elige|Ponle|Marca|El |La |Esa|Ese|Este|Conecta|Manda|Usuario|Demasiados|Inicia)/.test(e.message) ? 400 : 500;
            if (code === 500) { log.error?.(`${m} ${p}: ${e.stack || e.message}`); }
            return send(res, code, { error: e.message });
        }
    }
    return { handle, syncGmail, gmailConfigured: () => !!gmailCfg() };
}
