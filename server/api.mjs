import { expenseIntent } from './ai-gastos.mjs';
import { round2 } from './dinero.mjs';
import { crearOptimizador, vigilarMemoria } from './optimizar.mjs';
import { createVoz, ErrorVoz, leerAudio } from './voz.mjs';
import { panamaToday } from './fechas.mjs';
import { household } from './household.mjs';
import { createProtection, checkDNS } from './protection.mjs';
import { createNetwork } from './network.mjs';
import { applyGallery } from './tv-gallery.mjs';
// Las rutas de la app (/api/…) y la lectura de Gmail. createApp() recibe sus piezas (base de datos, IA, Gmail, lector de
// PDF) para que las pruebas usen versiones falsas.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { extname, isAbsolute, join, relative, win32 } from 'node:path';
import { KIND_CATEGORY, isDay } from './db.mjs';
import { readEmailReceipt, readPhotoReceipt, rereadDraft } from './receipts.mjs';
import { auth as makeAuth, sealer } from './auth.mjs';
import { createAiRouter } from './ai-router.mjs';
import { createInsights } from './ai-insights.mjs';
import { createIngest } from './ingest.mjs';
import { parseStatement, conciliarGuardados, importMissing } from './bank-import.mjs';
import { pickCategory } from './ai-gastos.mjs';
import { excludedPatterns } from './media-policy.mjs';
import { limitar, ordenar, plazoMusica, TiempoMusica } from './plazo-musica.mjs';
import { isHome } from './spotify.mjs';
import { createTelefonos } from './notify.mjs';
import { dictadoCompras, normalizar } from './compras.mjs';
import { probarCasa, aprendidas } from './asistente/probar.mjs';
import { prepararRevision } from './asistente/revision.mjs';

// protectDownloads y requireStopped escriben preferencias. El panel solo consulta.
async function readProtection(env) {
    const base = new URL(env.QBITTORRENT_URL);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || !['http:', 'https:'].includes(base.protocol)
        || base.username || base.password || base.search || base.hash || !env.QBITTORRENT_USER || !env.QBITTORRENT_PASSWORD) throw Error();
    const root = base.href.replace(/\/+$/, '');
    const options = { redirect: 'error', signal: AbortSignal.timeout(8000) };
    const login = await fetch(root + '/api/v2/auth/login', { ...options, method: 'POST', headers: { Referer: root + '/' },
        body: new URLSearchParams({ username: env.QBITTORRENT_USER, password: env.QBITTORRENT_PASSWORD }) });
    const session = login.headers.get('set-cookie')?.match(/(?:^|,\s*)((?:QBT_)?SID(?:_\d+)?=[^;,\s]+)/i)?.[1];
    if (!login.ok || !session || !['', 'Ok.'].includes((await login.text()).trim())) throw Error();
    const headers = { Referer: root + '/', Cookie: session };
    try {
        const res = await fetch(root + '/api/v2/app/preferences', { ...options, headers });
        if (!res.ok) throw Error();
        const prefs = await res.json();
        const stopped = prefs.add_stopped_enabled ?? prefs.start_paused_enabled;
        if ([stopped, prefs.autorun_enabled, prefs.autorun_on_torrent_added_enabled, prefs.excluded_file_names_enabled]
            .some(value => typeof value !== 'boolean') || typeof prefs.excluded_file_names !== 'string') throw Error();
        const patterns = new Set(prefs.excluded_file_names.split(/\r?\n/).filter(Boolean));
        return { stopped, programsDisabled: !prefs.autorun_enabled && !prefs.autorun_on_torrent_added_enabled,
            exclusions: prefs.excluded_file_names_enabled && excludedPatterns.every(p => patterns.has(p)), count: patterns.size };
    } finally {
        await fetch(root + '/api/v2/auth/logout', { ...options, headers, method: 'POST' }).catch(() => {});
    }
}

async function mediaSecurity(media, guard, env) {
    const unknown = 'Sin información';
    const block = async read => { try { return await read(); } catch { return unknown; } };
    const sensitive = Object.entries(env).filter(([name, v]) => /password|secret|token|api_key/i.test(name)
        && typeof v === 'string' && v.length > 0).map(([, v]) => v);
    const clean = value => typeof value === 'string' && value.trim()
        && !sensitive.some(v => value.includes(v))
        && !/[\\/\p{Cc}\p{Cf}]|(?:password|token|clave|api[_-]?key|contraseña|secret|sid)\s*[:=]|bearer\s|[a-z\d_-]{40,}/iu.test(value)
        ? value.slice(0, 240) : unknown;
    const records = (items, review) => items.map(item => {
        const date = Date.parse(item.date);
        return { ...(review ? { title: clean(item.title), state: ['en revisión', 'aprobado', 'importado', 'rechazado'].includes(item.state)
            ? item.state : unknown } : { name: clean(item.name) }),
            reason: clean(item.reason), date: Number.isFinite(date) ? new Date(date).toISOString() : null };
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const [gate, quarantine, protections] = await Promise.all([
        block(async () => {
            const status = await (media?.gate ?? guard).status();
            return { items: records(status.items, true), warning: status.warning ? clean(status.warning) : '',
                libraryWarning: status.libraryWarning ? clean(status.libraryWarning) : '' };
        }),
        block(async () => records(await guard.quarantined(), false)),
        block(() => readProtection(env)),
    ]);
    const alerts = [], now = Date.now();
    if (quarantine === unknown) alerts.push('Cuarentena sin información.');
    else if (quarantine.some(i => Date.parse(i.date) >= now - 86400000 && Date.parse(i.date) <= now))
        alerts.push('Hay archivos nuevos en cuarentena en las últimas 24 horas.');
    if (gate === unknown) alerts.push('Revisiones sin información.');
    else {
        const waiting = gate.items.filter(i => i.state === 'en revisión');
        if ([gate.warning, gate.libraryWarning, ...waiting.map(i => i.reason)].some(s => /Defender no|no se pudo analizar/i.test(s)))
            alerts.push('Defender no respondió.');
        if (waiting.some(i => i.reason !== 'Descargando archivos permitidos' && Date.parse(i.date) < now - 3600000))
            alerts.push('Hay una descarga en espera desde hace más de una hora.');
        alerts.push(...[gate.warning, gate.libraryWarning].filter(Boolean));
    }
    if (protections === unknown) alerts.push('qBittorrent sin información.');
    else {
        if (!protections.stopped) alerts.push('Las descargas pueden iniciarse automáticamente.');
        if (!protections.programsDisabled) alerts.push('qBittorrent puede ejecutar programas.');
        if (!protections.exclusions) alerts.push('Las exclusiones están desactivadas o incompletas.');
    }
    return { gate, quarantine, protections, alerts };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const thisMonth = () => panamaToday().slice(0, 7);
// Solo recursos de la propia app. Las imágenes admiten data:/blob: (fotos de perfil y recibos) y https: (carátulas de Spotify).
// El único script en línea (tema antes de pintar, en index.html) se permite por su hash, no con 'unsafe-inline'.
const cspFor = html => {
    const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
        .map(m => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`).join(' ');
    return `default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self'${hashes ? ' ' + hashes : ''}; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`;
};

function mensajeSiri({ resumenVoz, answer, action, choices }) {
    if (action && !action.done)
        return 'Esa acción necesita confirmación. Repite el pedido en el chat de Casita para confirmarlo.';
    if (choices?.some(c => c.text === 'confirmo'))
        return `${String(answer).split('Toca Confirmar')[0].trim()} Di «confirmo» o «cancelar».`;
    if (resumenVoz?.trim()) return resumenVoz.trim();
    const texto = String(answer || '').replace(/^\s*#{1,6} .*$/gm, '')
        .replace(/^\s*(?:[-*•>] |\d+[.)] )/gm, '').replace(/\*\*|__|`/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim().replace(/\n+/g, ' ');
    const breve = texto.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
    return breve.length > 250 ? breve.slice(0, 249).replace(/\s+\S*$/, '') + '…' : breve;
}

export function createApp({ store, ai, assistant = null, aiProviders = {}, aiTeam = null, devices = null, media = null, guard = null, spotify = null, backups = null, alexa = null, gmail, pdfText, env = {}, staticDir = null, log = console,
    notifier = null, reminders = null, briefing = null, monitors = null, sistema = null, red = null, redEquipos = null, llegadas = null, reinicio = null, voz = createVoz({ store, sistema, dir: env.VOZ_DIR }), plazoSiriMs = 10000, musicaCacheMs = 4000 }) {
    let probando=false;
    const telefonos = createTelefonos({ store });
    const optimizador = crearOptimizador({ voz, log });
    const revisar = notifier && vigilarMemoria(notifier);
    const vigilancia = revisar && setInterval(() => {
        revisar().catch(() => log.error?.('No se pudo enviar el aviso de memoria.'));
    }, 5 * 60000).unref();
    let backupPending = null;
    const secure = env.COOKIE_SECURE === '1' || env.COOKIE_SECURE === 'true';
    // the address people open it at when a proxy in front rewrites Host: "https://finanzas.example"
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    // Host permitidos: esta PC y el nombre de Tailscale. Cualquier otro (p. ej. un dominio que apunta a 127.0.0.1 para
    // saltarse el navegador, «DNS rebinding») recibe 421 antes de llegar a la app.
    const hostsOk = new Set([env.TAILSCALE_HOST, ...allowed.map(o => { try { return new URL(o).hostname; } catch { return null; } })]
        .filter(Boolean).map(h => String(h).trim().toLowerCase()));
    const hostAllowed = value => {
        const name = String(value || '').toLowerCase().replace(/:\d+$/, '');
        return ['localhost', '127.0.0.1', '[::1]'].includes(name) || hostsOk.has(name) || (!env.TAILSCALE_HOST && name.endsWith('.ts.net'));
    };
    const auth = makeAuth(store, { secure });
    const home=household(store,env,auth);
    const box = sealer(env.APP_SECRET);
    const protection=createProtection({store,secret:env.APP_SECRET});
    const network=createNetwork({store,secret:env.APP_SECRET});
    assistant?.usar?.({ recuperado:reinicio?.recuperado, dns:protection.lectura, dnsLocal:network.lectura,
        reinicios: desde => store.db.prepare("SELECT COUNT(*) n FROM hub_audit WHERE event = 'Reinicio de la app' AND stamp >= ?").get(desde).n });
    const ingest=createIngest({store,personFor:profile=>home.describe({id:profile}).personId||null});
    const router=createAiRouter({store,assistant,registroLento:log,providers:{investigar:aiProviders.investigar,
        avisar:(perfil,title,id)=>notifier?.notify('asistente',{profiles:[perfil],title,body:'Abre el asistente para ver el detalle.',tag:id,url:'/#asistente'}),
        fast:aiProviders.fast||[],cli:aiProviders.cli||[]},gpu:sistema?.gpuOcupada?(opts=>sistema.gpuOcupada(opts)):null});
    const insights=createInsights({store,motor:true,generate:input=>router.generate({...input,callMe:store.getSetting('profile:'+input.profile,{}).callMe||''})});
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
            const last = store.getSetting('gmail:lastSync'), pending = store.getSetting('gmail:pendingSince');
            const elapsed = since => Math.ceil((t0 - since) / 864e5);
            const normal = last ? Math.max(7, elapsed(last) + 2) : Number(store.getSetting('gmail:firstDays', 30));
            const back = Math.min(365, Math.max(days ?? normal, pending ? elapsed(pending) : 1));
            const max = 80;
            r.days = back;
            const mails = await gmail.fetchReceiptEmails(cfg, { days: back, max, seen: (id) => store.seen(id) });
            let incomplete = mails.length >= max;
            const autoConfirm = store.getSetting('autoConfirmExact', true);
            for (const { msgId, message } of mails) {
                r.read++;
                try {
                    const got = await readEmailReceipt(message, { ask: ai.ask, pdfText, categoryFor, by: ai.name });
                    if (got.skip) { r.skipped++; store.markSeen(msgId, `skip: ${got.skip}`); continue; }
                    const confirm = got.exact && autoConfirm && got.draft.amount != null;
                    const receipt = { ...got.draft, source: 'email', status: confirm ? 'confirmed' : 'draft', source_key: got.key || `msg:${msgId}` };
                    if (confirm && store.attachReceipt(receipt)) {
                        store.markSeen(msgId, 'Recibo ya asociado');
                        r.skipped++;
                        continue;
                    }
                    const id = store.addExpense(receipt);
                    if (id) { r.added++; if (confirm) { r.confirmed++; store.markRecurringPaid(store.getExpense(id)); } if (got.unread) { r.unread++; } }
                    store.markSeen(msgId, id ? `expense ${id}` : 'already saved');
                } catch (e) { incomplete = true; log.error?.(`receipt ${msgId}: ${e.message}`); r.unread++; }
            }
            if (incomplete) {
                if (!pending || (days && days > elapsed(pending))) store.setSetting('gmail:pendingSince', t0 - back * 864e5);
            }
            else {
                if (pending) store.setSetting('gmail:pendingSince', null);
                if (back >= Math.min(365, normal)) store.setSetting('gmail:lastSync', t0);
            }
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
        req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Demasiado grande'), { code: 413 })); chunks.length = 0; } else { chunks.push(c); } });
        req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('JSON inválido'), { code: 400 })); } });
        req.on('error', reject);
    });
    function serveStatic(req, res, path) {
        if (!staticDir) { return false; }
        let decoded;
        try { decoded = decodeURIComponent(path === '/' ? '/index.html' : path); } catch { decoded = '/index.html'; }
        const file = join(staticDir, decoded), rel = relative(staticDir, file);
        const inside = rel && !rel.startsWith('..') && !isAbsolute(rel) && !rel.split(/[\\/]/).some(part => part.startsWith('.'));
        const target = inside && existsSync(file) && statSync(file).isFile() ? file : join(staticDir, 'index.html');
        if (!existsSync(target)) { return false; }
        const long = /\/assets\//.test(target.replaceAll('\\', '/')), body = readFileSync(target);
        res.writeHead(200, { 'Content-Type': TYPES[extname(target)] || 'application/octet-stream', 'Cache-Control': long ? 'public, max-age=31536000, immutable' : 'no-cache',
            'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
            ...(extname(target) === '.html' ? { 'Content-Security-Policy': cspFor(body.toString('utf8')) } : {}) });
        res.end(body);
        return true;
    }
    const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

    function errorEquipo(res, resultado) {
        const detalle = resultado.detalle || resultado.detail || 'El equipo no confirmó la orden.';
        return send(res, 502, {error:'No pude controlar el equipo. ' + detalle, detalle});
    }
    // Cambios en vivo: cada cambio guardado (desde cualquier teléfono, la PC, Siri o Wallet) manda "cambio", sin datos,
    // a las pantallas abiertas en /api/events, y estas recargan lo que muestran. Varios cambios seguidos van en un aviso.
    const listeners = new Set();
    const notices = new Map();
    function announce(topic = 'cambio') {
        if (!listeners.size || notices.has(topic)) return;
        const timer = setTimeout(() => {
            notices.delete(topic);
            for (const r of listeners) r.write('data: ' + topic + '\n\n');
        }, 250);
        timer.unref?.();
        notices.set(topic, timer);
    }

    const investigaciones=router.investigaciones;
    const semanal=aiProviders.investigar && setInterval(()=>investigaciones.pendientes(),3600000).unref();
    let polls = [];
    function startPolling() {
        let previous, iniciosPrevios = [];
        function every(ms, read) {
            let busy = false;
            async function tick() {
                if (busy || !listeners.size) return;
                busy = true;
                try { await read(); }
                catch { log.error?.('Tiempo real · falló el sondeo'); }
                finally { busy = false; }
            }
            const timer = setInterval(tick, ms);
            timer.unref?.();
            polls.push(timer);
            tick();
        }
        if (alexa) every(15000, async () => {
            const tasks = [alexaStatus('force'), alexaDevices('force')];
            const results = await Promise.allSettled(tasks);
            if (results.some(r => r.status === 'rejected')) log.error?.('Equipos · falló una lectura');
        });
        every(10000, async () => {
            const profiles = [...new Set(['owner', 'member', ...(spotify?.sharedProfiles?.() || [])])].sort();
            const [songs, echoes] = await Promise.all([
                Promise.all(profiles.filter(id => home.allowed(id)).map(spotifySong)), echoSongs(),
            ]);
            const signature = JSON.stringify([...songs, ...echoes].map(s => s &&
                [s.uri, s.title, s.artists, s.playing, s.device?.id, s.device?.name, s.device?.type]));
            // además: si la misma canción se reinició o saltó (cambia el momento en que «empezó» más de 3 s), también se avisa
            const inicios = songs.map(s => s?.playing && Number.isFinite(s.progressMs) && Number.isFinite(s.timestamp) ? s.timestamp - s.progressMs : null);
            const salto = previous !== undefined && signature === previous && inicios.some((v, i) => v != null && iniciosPrevios[i] != null && Math.abs(v - iniciosPrevios[i]) > 3000);
            if (previous !== undefined && (signature !== previous || salto)) announce('musica');
            previous = signature; iniciosPrevios = inicios;
        });
    }
    function stopPolling() {
        polls.forEach(clearInterval);
        polls = [];
        for (const timer of notices.values()) clearTimeout(timer);
        notices.clear();
    }

    // Una lectura en curso por recurso y por instancia. Los avisos leen la foto sin iniciar otro ciclo.
    function snapshot(load, fingerprint) {
        let last, signature, pending;
        function refresh() {
            if (!pending) pending = Promise.resolve().then(load).then(value => {
                const next = JSON.stringify(fingerprint(value));
                const changed = last && next !== signature;
                signature = next;
                last = { updatedAt: Date.now(), stale: false, ...value };
                if (changed) announce('equipos');
                return last;
            }).finally(() => { pending = null; });
            return pending;
        }
        return (mode = '') => {
            if (!last || mode === 'force') return refresh();
            if (mode !== 'snapshot') refresh().catch(() => log.error?.('Equipos · falló la actualización'));
            return Promise.resolve(mode === 'snapshot' ? last : { ...last, stale:true });
        };
    }
    let ultimoSondeo = -Infinity;
    const overview = snapshot(async () => {
        ultimoSondeo = Date.now();
        const config = devices.publicConfig?.() || { connected: true };
        const result = config.connected ? await devices.overview() : { devices: [], cloudAvailable: false };
        if (devices.nowPlaying) {
            result.devices = result.devices.map(d => ({ ...d }));
            await Promise.all(result.devices.filter(d => d.remote && d.online).map(async d => {
                const active = await devices.nowPlaying(d.id).catch(() => null);
                if (active) { d.input = active.id || active.name; d.app = active.name; }
            }));
        }
        return { ...config, ...result };
    }, data => [data.stale, data.connected, data.cloudAvailable, data.devices.map(d =>
        [d.id, d.online, d.state, d.mode, d.temperature, d.input, d.readings])]);
    const alexaStatus = snapshot(() => alexa.status(), s => [s.connected, s.state, s.problem]);
    const alexaDevices = snapshot(async () => ({ devices: alexa.status().connected ? await alexa.devices() : [] }),
        data => data.devices.map(d => [d.serial, d.name, d.online, d.state]));

    // Pedidos de series y películas: el administrador agrega directo; los demás piden y esperan su OK.
    const requests = () => store.getSetting('media:requests', []);
    const KINDS = { series: { service: 'sonarr', id: 'tvdbId', env: 'SONARR' }, movies: { service: 'radarr', id: 'tmdbId', env: 'RADARR' } };
    async function addTitle(kind, ref) {
        const k = KINDS[kind], root = env[k.env + '_ROOT_FOLDER'], quality = Number(env[k.env + '_QUALITY_PROFILE']);
        if (!root || !Number.isSafeInteger(quality)) throw new Error(`Falta configurar la carpeta y la calidad: ${k.env}_ROOT_FOLDER y ${k.env}_QUALITY_PROFILE con npm run secreto.`);
        // solo estos campos llegan al servicio; nunca el cuerpo que mandó el navegador
        return media[k.service].add({ [k.id]: ref, rootFolderPath: root, qualityProfileId: quality });
    }
    // Perfiles con Spotify conectado cuyos aparatos de la casa (TV, Echo) se ven y se controlan desde otro perfil.
    function musicProfiles(except, shared = []) {
        const linked = ['owner', 'member'].filter(id => id !== except && home.allowed(id) && spotify?.connected?.(id));
        return [...new Set([...shared, ...linked])].filter(id => home.allowed(id));
    }
    function falloMusica(label, error) {
        const codigo = error?.httpStatus ?? error?.status;
        if (codigo === 204) return;
        const motivo = Number.isInteger(codigo) ? 'HTTP ' + codigo
            : error instanceof TiempoMusica || error?.name === 'TimeoutError' ? 'tiempo agotado'
            : error?.name === 'SyntaxError' ? 'respuesta inválida'
            : /^(?:AbortError|redirect|E[A-Z0-9_]{2,30}|UND_ERR_[A-Z_]{1,40})$/.test(error?.name) ? error.name
            : error?.name === 'NetworkError' ? 'error de red'
            : error?.message === 'Vuelve a conectar Spotify.' ? 'sesión no disponible'
            : 'error de conexión o del servicio';
        log.error?.('Música · falló la consulta de ' + label + ' (' + motivo + ')');
    }
    async function musicRead(label, read, fallback = null, segundos = 6) {
        try { return await limitar(label, read, segundos); }
        catch (error) { falloMusica(label, error); return fallback; }
    }
    const spotifySong = id => !spotify?.nowPlaying || spotify.connected?.(id) === false ? null
        : musicRead('reproducción Spotify', () => spotify.nowPlaying(id, error => falloMusica('reproducción Spotify', error)));
    // Lo último que sonó para cada perfil: cuando nada suena, Música lo muestra en vez de quedar vacía.
    const ultimas = new Map();
    function ultima(profile) {
        if (!ultimas.has(String(profile))) ultimas.set(String(profile), store.getSetting('musica:ultima:' + profile, null));
        return ultimas.get(String(profile));
    }
    // Guarda también en qué aparato sonó (id, tipo y de qué cuenta) para «Ponerla otra vez» ahí mismo.
    function recordarUltima(profile, song) {
        const previa = ultima(profile);
        if (previa && previa.title === song.title && (previa.uri ?? null) === (song.uri ?? null) && (previa.deviceId ?? null) === (song.device?.id ?? null)) return;
        const guardada = { title: String(song.title).slice(0, 200), artists: (song.artists || []).slice(0, 5).map(String), album: song.album ?? null,
            image: song.image ?? null, uri: song.uri ?? null, device: song.device?.name ?? null, deviceId: song.device?.id ?? null,
            deviceType: song.device?.type ?? null, owner: song.owner ?? null, serial: song.serial ?? null, at: Date.now() };
        ultimas.set(String(profile), guardada);
        store.setSetting('musica:ultima:' + profile, guardada);
    }
    const ahora = new Map();   // clave (perfil|aparato) → { at, promise }
    function nowPlayingCached(key, read) {
        const hit = ahora.get(key);
        if (hit && Date.now() - hit.at < musicaCacheMs) return hit.promise.then(song => {
            if (!song?.playing || !Number.isFinite(song.progressMs)) return song;
            const timestamp = Date.now();
            const progreso = song.progressMs + Math.max(0, timestamp - (song.timestamp ?? hit.at));
            return { ...song, timestamp, progressMs: Math.min(progreso, song.durationMs || Infinity) };
        });
        const promise = read().catch(error => { ahora.delete(key); throw error; });
        ahora.set(key, { at: Date.now(), promise });
        return promise;
    }
    async function echoSongs(filter = () => true) {
        if (!alexa?.nowPlaying || !alexa.status().connected) return [];
        const speakers = await musicRead('aparatos Alexa', async () => (await alexaDevices('snapshot')).devices, []);
        const songs = await Promise.all(speakers.filter(d => d.online && filter(d)).map(async d => {
            const info = await musicRead('reproducción Alexa', () => alexa.nowPlaying(d.serial), null, 2);
            if (!info || !['PLAYING', 'PAUSED'].includes(info.state)) return null;
            return { ...info, title: info.title || info.source || 'Alexa', playing: info.state === 'PLAYING',
                artists: info.artist ? [info.artist] : [], serial: d.serial,
                device: { id: d.serial, name: d.name, type: 'Speaker', volume: info.volume } };
        }));
        return songs.filter(Boolean);
    }

    // Solo el administrador conecta o desconecta Alexa.
    async function alexaRoutes(req, res, url, p, m, who) {
        if (!alexa) return send(res, 503, { error: 'Alexa no está disponible.' });
        const action = p.slice('/api/alexa/'.length), serial = url.searchParams.get('serial') || '';
        if (m === 'POST') ahora.clear();   // una orden cambia lo que suena: no reutilizar la respuesta guardada
        try {
            if (action === 'status' && m === 'GET') return send(res, 200, await alexaStatus(url.searchParams.get('mode')));
            if (action === 'devices' && m === 'GET') {
                const result = await alexaDevices(url.searchParams.get('mode'));
                // Los clientes anteriores esperan un arreglo.
                return send(res, 200, url.searchParams.has('meta') ? result : result.devices);
            }
            if (action === 'now-playing' && m === 'GET') return send(res, 200, await limitar('Alexa', () => alexa.nowPlaying(serial), 2));
            if (action === 'routines' && m === 'GET') return send(res, 200, await alexa.routines());
            if (action === 'info' && m === 'GET') return send(res, 200, await alexa.info(serial));
            if (m === 'POST') {
                if (['login', 'disconnect'].includes(action) && !who.admin) return send(res, 403, { error: 'Solo el administrador conecta Alexa.' });
                if (action === 'login') return send(res, 200, await alexa.login());
                if (action === 'disconnect') return send(res, 200, alexa.disconnect());
                const body = await readJson(req);
                if (action === 'command') return send(res, 200, await ordenar('Alexa', () => alexa.command(String(body.serial || ''), String(body.action || ''))));
                if (action === 'volume') return send(res, 200, await ordenar('Alexa', () => alexa.volume(String(body.serial || ''), Number(body.level))));
                if (action === 'say') return send(res, 200, await ordenar('Alexa', () => alexa.say(String(body.serial || ''), String(body.text || ''), body.announce === true)));
                if (action === 'routine') return send(res, 200, await ordenar('Alexa', () => alexa.runRoutine(String(body.serial || ''), String(body.id || ''))));
                if (action === 'music') return send(res, 200, await ordenar('Alexa', () => alexa.playMusic(String(body.serial || ''), String(body.phrase || ''))));
                if (action === 'dnd') return send(res, 200, await ordenar('Alexa', () => alexa.setDnd(String(body.serial || ''), body.on === true)));
            }
            return send(res, 404, { error: 'No existe' });
        } catch (error) {
            if (error instanceof TiempoMusica) return send(res, 504, { error:error.message });
            const known = /Alexa|Amazon|aparato|Volumen|mensaje|rutina|Acción|APP_SECRET|Termina|música|Escribe qué/.test(error.message || '');
            return send(res, known ? 400 : 502, { error: known ? error.message : 'Alexa no respondió. Inténtalo en un momento.' });
        }
    }
    // Spotify en el iPhone del perfil: 1) si Spotify ya lo ve, se transfiere; 2) si Casita está abierta en ese iPhone, se abre
    // Spotify con la canción; 3) si no, se manda un aviso al teléfono del perfil con el enlace.
    // Spotify del iPhone dormido: iOS lo suspende en segundo plano y Spotify responde 404, 500, 502 o 503 al ponerle música.
    const dormido = error => [404, 500, 502, 503].includes(error?.httpStatus);
    // Spotify en el iPhone del perfil: 1) si Spotify ya lo ve, la música pasa ahí (de otra cuenta, en el mismo segundo y
    // pausando donde sonaba); 2) si su Spotify está dormido o no aparece: si Casita está abierta en ese iPhone, se abre
    // Spotify con la canción; si no, se manda un aviso al teléfono del perfil.
    // body: { uri, positionMs } de lo que suena; origen: perfil cuya cuenta lo está sonando (si no es el propio)
    async function miIphone(actor, req, body = {}, origen = null) {
        const perfil = actor.id, aparatos = await limitar('Spotify', () => spotify.devices(perfil)).catch(() => []);
        const celulares = aparatos.filter(d => /smartphone/i.test(d.type));
        const guardado = telefonos.spotify(perfil);
        const suyo = celulares.find(d => d.id === guardado?.id) || celulares[0];
        const uri = /^spotify:track:[a-zA-Z0-9]+$/.test(String(body.uri || '')) ? String(body.uri) : null;
        if (suyo) {
            try {
                if (origen != null && String(origen) !== String(perfil) && uri) {
                    const r = await limitar('Spotify', () => spotify.mover({ destino: perfil, origen, uri, deviceId: suyo.id, positionMs: Number(body.positionMs) || 0 }), 28);
                    if (r.ok) { telefonos.recordarSpotify(perfil, suyo); return { via: 'spotify', ok: true, mensaje: 'Pasé la música a tu iPhone.' }; }
                } else {
                    await ordenar('Spotify', () => spotify.transfer(perfil, suyo.id));
                    telefonos.recordarSpotify(perfil, suyo);
                    return { via: 'spotify', ok: true, mensaje: 'Pasé la música a tu iPhone.' };
                }
            } catch (error) { if (!dormido(error)) throw error; }
        }
        return abrirEnIphone(actor, req, uri || (await spotifySong(perfil).catch(() => null))?.uri);
    }
    async function abrirEnIphone(actor, req, uri) {
        const perfil = actor.id;
        const id = /^spotify:track:([a-zA-Z0-9]+)$/.exec(uri || '')?.[1];
        const url = id ? 'https://open.spotify.com/track/' + id : 'https://open.spotify.com/';
        if (/iPhone/.test(req.headers['user-agent'] || '')) return { via: 'abrir', ok: false, url, mensaje: 'Abriendo Spotify en este iPhone.' };
        // el aviso abre el reproductor de Casita en el teléfono, con un botón para abrir Spotify ahí (iOS no abre otra app desde un aviso)
        const enCasita = '/#entretenimiento?vista=musica&cancion=1&abrir=' + encodeURIComponent(url);
        const aviso = notifier ? await notifier.avisarDirecto(perfil, { title: 'Casita', body: 'Toca para abrir Spotify', url: enCasita, tag: 'spotify-iphone-' + Date.now(), urgent: true }) : { ok: false, motivo: 'sin-avisos' };
        if (aviso.ok) return { via: 'aviso', ok: false, url, mensaje: 'El Spotify de tu iPhone está dormido: te mandé un aviso para abrirlo. Luego toca «Pasar la música a este iPhone».' };
        return { via: 'sin-avisos', ok: false, url, mensaje: aviso.motivo === 'no-llego' ? 'El teléfono no recibió el aviso. Vuelve a activarlos desde ese iPhone (Ajustes › Avisos).' : 'No tienes avisos activados en tu teléfono. Actívalos en Ajustes › Avisos o abre Spotify en el iPhone.' };
    }
    async function entertainment(req, res, url, p, m, actor, who) {
        const admin = !!who.admin, q = name => String(url.searchParams.get(name) || '').trim();
        const adminOnly = () => { if (!admin) { const e = new Error('Solo el administrador puede ver o cambiar esto.'); e.status = 403; throw e; } };
        try {
            if (p.startsWith('/api/spotify/')) {
                if (!spotify) return send(res, 503, { error: 'Spotify no está disponible.' });
                const action = p.slice('/api/spotify/'.length);
                if (m === 'POST') ahora.clear();
                if (action === 'auth') {
                    if (m !== 'POST') return send(res, 405, { error: 'Usa POST para conectar Spotify.' }, { Allow: 'POST' });
                    return send(res, 200, { url: spotify.authUrl(actor.id) });
                }
                if (action === 'callback' && m === 'GET') {
                    let ok = true; try { await spotify.finish({ code: q('code'), state: q('state') }); } catch { ok = false; }
                    res.writeHead(302, { Location: '/#entretenimiento?spotify=' + (ok ? 'ok' : 'error') }); return res.end();
                }
                if (action === 'status' && m === 'GET') return send(res, 200, { configured: !!env.SPOTIFY_CLIENT_ID, ...(await limitar('Spotify', () => spotify.status(actor.id))) });
                // Regla de Gabriel (13-dic): los aparatos de la casa (TV, Echo, bocinas) son de todos, aunque estén en la
                // cuenta de Spotify del otro perfil, sin tener que activar «Compartir». Los personales (teléfono,
                // computadora, tableta) nunca se ven ni se controlan desde otro perfil: lo asegura isHome().
                const compartidos = (spotify.sharedProfiles ? spotify.sharedProfiles(actor.id) : [spotify.sharedProfile?.()])
                    .filter(h => h != null && String(h) !== String(actor.id));
                const houses = musicProfiles(actor.id, compartidos);
                const owner = body => {
                    if (body.owner != null && houses.some(h => String(h) === String(body.owner))) return houses.find(h => String(h) === String(body.owner));
                    return body.shared === true && houses.length ? houses[0] : actor.id;
                };
                const sameName = (a, b) => {   // «Echo Dot de Stephany» puede aparecer con algún agregado en Spotify
                    const x = String(a || '').trim().toLowerCase(), y = String(b || '').trim().toLowerCase();
                    return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 8 && (x.includes(y) || y.includes(x))));
                };
                if (action === 'now-playing' && m === 'GET') {
                    const name = q('device');
                    const matches = song => song && (!name || sameName(song.device?.name, name));
                    // Inicio y Música preguntan a la vez y cada pocos segundos: la respuesta se reutiliza 4 s por perfil
                    // (una orden de reproducción la invalida). Las cuentas de la casa se consultan en paralelo.
                    const song = await nowPlayingCached(actor.id + '|' + name, async () => {
                        const [own, ...others] = await Promise.all([spotifySong(actor.id), ...houses.map(h => spotifySong(h))]);
                        if (matches(own) && own.playing) return own;
                        const pausadas = matches(own) ? [own] : [];
                        for (const [i, other] of others.entries()) {
                            if (!matches(other) || !isHome(other.device?.type)) continue;
                            const shared = { ...other, shared: true, owner: houses[i] };
                            if (other.playing) return shared;
                            pausadas.push(shared);   // la TV o la Echo de la casa en pausa también se muestra (con su carátula)
                        }
                        const echoes = await echoSongs(d => !name || sameName(d.name, name));
                        // Si Spotify dice que esa Echo está en pausa, manda Spotify: lo que informa Alexa puede ir atrasado
                        const pausadaEn = e => pausadas.some(p => sameName(p.device?.name, e.device?.name));
                        return echoes.find(e => e.playing && !pausadaEn(e)) || pausadas[0] || echoes.find(e => !e.playing) || null;
                    });
                    // ahora: la hora de la PC al responder; el teléfono la usa para traducir `timestamp` a su propio reloj
                    if (song?.title) { recordarUltima(actor.id, song); return send(res, 200, { ...song, ahora: Date.now() }); }
                    return send(res, 200, { playing: null, last: name ? null : ultima(actor.id) });
                }
                if (action === 'devices' && m === 'GET') return send(res, 200, await limitar('Spotify', () => spotify.devices(actor.id)));
                // dónde se puede poner música: los aparatos que Spotify ve ahora, las TV LG que pueden abrir Spotify
                // solas y las Alexa que la red ve pero Spotify no (les falta vincular Spotify en la app Alexa)
                if (action === 'targets' && m === 'GET') {
                    const [found, sharedLists, echos, home, net] = await Promise.all([
                        spotify.connected?.(actor.id) === false ? [] : musicRead('aparatos Spotify', () => spotify.devices(actor.id), []),
                        Promise.all(houses.map(async h => {
                            const list = await musicRead('aparatos Spotify', () => spotify.devices(h), []);
                            return list.filter(d => isHome(d.type)).map(d => ({ ...d, shared: true, owner: h }));
                        })),
                        alexa?.status().connected ? musicRead('aparatos Alexa', async () => (await alexaDevices('snapshot')).devices, []) : [],
                        devices?.overview ? musicRead('equipos LG', () => overview('snapshot')) : null,
                        musicRead('red local', () => network.status(), null, 1.5),
                    ]);
                    const tvs = (home?.devices || []).filter(d => d.remote).map(d => ({ id: d.id, name: d.name, online: !!d.online }));
                    const echo = /\b(echo|alexa|amazon)\b/i, linked = found.filter(d => echo.test(d.name)).length;
                    const alexas = (net?.devices || []).filter(d => echo.test(d.name || '')).map(d => ({ name: d.name, active: d.active !== false }));
                    const seen = new Set(found.map(d => d.id)), shared = [];
                    for (const d of sharedLists.flat()) if (!seen.has(d.id)) { seen.add(d.id); shared.push(d); }
                    // «Mi iPhone»: el teléfono de este perfil en Spotify (el recordado o, si no, el único aparato Smartphone)
                    const guardado = telefonos.spotify(actor.id);
                    const celulares = found.filter(d => /smartphone/i.test(d.type));
                    const suyo = celulares.find(d => d.id === guardado?.id) || (celulares.length === 1 ? celulares[0] : null);
                    const propios = found.map(d => d === suyo ? { ...d, name: 'Mi iPhone', miIphone: true } : d);
                    const telefono = { enSpotify: !!suyo, registrado: !!telefonos.ver(actor.id), esteEquipo: /iPhone/.test(req.headers['user-agent'] || '') };
                    return send(res, 200, { devices: [...propios, ...shared], telefono,
                        echos: echos.filter(d => d.online), tvs, alexas: alexas.length > linked + echos.length ? alexas : [] });
                }
                if (action === 'search' && m === 'GET') return send(res, 200, await limitar('Spotify', () => spotify.search(actor.id, q('term').slice(0, 100))));
                if (action === 'playlists' && m === 'GET') return send(res, 200, spotify.playlists ? await limitar('Spotify', () => spotify.playlists(actor.id)) : []);
                if (action === 'playlist-tracks' && m === 'GET') {
                    const perfil = q('owner') || actor.id;
                    if (String(perfil) !== String(actor.id) && !compartidos.some(h => String(h) === perfil && home.allowed(h)))
                        return send(res, 403, { error: 'Ese perfil no comparte sus listas.' });
                    return send(res, 200, await limitar('Spotify', () => spotify.playlistTracks(perfil, q('uri'), Number(q('offset')))));
                }
                if (action === 'lyrics' && m === 'GET') return send(res, 200, await limitar('Spotify', () => spotify.lyrics({ title: q('title'), artist: q('artist'), album: q('album') || null, durationMs: Number(q('duration')) || 0 })));
                if (m === 'POST') {
                    const body = await readJson(req);
                    if (action === 'share') return send(res, 200, spotify.share(actor.id, body.on === true));
                    if (action === 'mi-iphone') {
                        // si lo que suena es de la otra cuenta (la Echo de la casa), se mueve desde ahí y se pausa ahí
                        const origen = body.origen && typeof body.origen === 'object' ? owner(body.origen) : null;
                        if (origen != null && String(origen) !== String(actor.id) && !isHome((await spotifySong(origen))?.device?.type))
                            return send(res, 403, { error: 'Solo se pueden controlar aparatos de la casa del otro perfil.' });
                        const r = await miIphone(actor, req, body, origen);
                        if (r.via === 'spotify') { announce('musica'); setTimeout(() => announce('musica'), 1500).unref?.(); }
                        return send(res, 200, r);
                    }
                    const who = owner(body);
                    let destino = ['transfer', 'playlist', 'queue', 'mover'].includes(action) && body.deviceId ? String(body.deviceId) : undefined;
                    // con la cuenta de otro perfil solo se manejan sus aparatos de la casa, nunca su teléfono
                    if (String(who) !== String(actor.id)) {
                        const aparato = destino ? (await limitar('Spotify', () => spotify.devices(who)).catch(() => [])).find(d => d.id === destino)
                            : (await spotifySong(who))?.device;
                        if (!isHome(aparato?.type)) return send(res, 403, { error: 'Solo se pueden controlar aparatos de la casa del otro perfil.' });
                        // La búsqueda puede tardar y el dueño podría cambiar de aparato antes de terminar la cola.
                        destino = aparato.id;
                    }
                    // cada orden que funcionó avisa a todas las pantallas abiertas (ahora y otra vez cuando Spotify ya lo refleja)
                    // el segundo aviso va con una lectura nueva de Spotify: la del primero pudo salir antes de que Spotify reflejara la
                    // orden (p. ej. al retroceder) y quedaba guardada ~5 s, así que la otra pantalla tardaba hasta 7 s en corregirse
                    const avisarMusica = (r, perfiles = [who]) => {
                        announce('musica');
                        setTimeout(async () => {
                            await Promise.all([...new Set(perfiles.map(String))].map(id => spotify.nowPlaying?.(id, undefined, true)?.catch?.(() => null)));
                            ahora.clear();
                            announce('musica');
                        }, 1500).unref?.();
                        return r;
                    };
                    if (action === 'mover') {
                        // la otra cuenta (de donde sale la música) solo se pausa si suena en un aparato de la casa
                        const origen = body.origen && typeof body.origen === 'object' ? owner(body.origen) : actor.id;
                        if (String(origen) !== String(actor.id) && !isHome((await spotifySong(origen))?.device?.type))
                            return send(res, 403, { error: 'Solo se pueden controlar aparatos de la casa del otro perfil.' });
                        let r;
                        try { r = await limitar('Spotify', () => spotify.mover({ destino: who, origen, uri: String(body.uri || ''), deviceId: destino, positionMs: Number(body.positionMs) || 0 }), 28); }
                        catch (error) {
                            // el iPhone propio con Spotify dormido: se abre ahí o se avisa, y la música sigue donde estaba
                            const celular = String(who) === String(actor.id) && (telefonos.spotify(actor.id)?.id === destino
                                || /smartphone/i.test((await limitar('Spotify', () => spotify.devices(who)).catch(() => [])).find(d => d.id === destino)?.type || ''));
                            if (!dormido(error) || !celular) throw error;
                            return send(res, 200, await abrirEnIphone(actor, req, String(body.uri || '')));
                        }
                        avisarMusica(null, [who, origen]);
                        return send(res, 200, r.ok ? r : { ...r, mensaje: 'El aparato no empezó a sonar; la música sigue donde estaba.' });
                    }
                    if (['play', 'pause', 'next', 'previous'].includes(action)) return send(res, 200, avisarMusica(await ordenar('Spotify', () => spotify[action](who))));
                    if (action === 'volume') return send(res, 200, await ordenar('Spotify', () => spotify.volume(who, Number(body.pct))));
                    if (action === 'seek') return send(res, 200, avisarMusica(await ordenar('Spotify', () => spotify.seek(who, Number(body.ms)))));
                    if (action === 'transfer') {
                        const hecho = await ordenar('Spotify', () => spotify.transfer(who, String(body.deviceId || '')));
                        // la primera vez que el perfil elige un Smartphone propio, se recuerda como «su iPhone en Spotify»
                        if (String(who) === String(actor.id) && body.deviceId) {
                            const propio = (await limitar('Spotify', () => spotify.devices(who)).catch(() => [])).find(d => d.id === body.deviceId);
                            if (/smartphone/i.test(propio?.type || '')) telefonos.recordarSpotify(actor.id, propio);
                        }
                        return send(res, 200, avisarMusica(hecho));
                    }
                    if (action === 'playlist') return send(res, 200, avisarMusica(await ordenar('Spotify', () => spotify.playPlaylist(who, String(body.uri || ''), body.deviceId ? String(body.deviceId) : undefined, body.offset, ...(body.positionMs != null ? [Number(body.positionMs)] : [])))));
                    if (action === 'repeat') return send(res, 200, await ordenar('Spotify', () => spotify.repeat(who, body.state)));
                    if (action === 'shuffle') return send(res, 200, await ordenar('Spotify', () => spotify.shuffle(who, body.on)));
                    if (action === 'queue') return send(res, 200, avisarMusica(await ordenar('Spotify', () => spotify.queue(who, body.uris, destino))));
                    if (action === 'recomendar') return send(res, 200, await ordenar('Spotify', () => spotify.recomendar(who, body.uri, destino)));
                    if (action === 'disconnect') return send(res, 200, (await spotify.disconnect(actor.id)) || { ok: true });
                    // abre Spotify en una TV LG, espera a que Spotify la vea y, si se pidió, pone la lista ahí
                    if (action === 'tv') {
                        if (!devices?.apps) return send(res, 400, { error: 'No hay televisores conectados a Casita.' });
                        const entityId = String(body.entityId || '');
                        const before = new Set((await musicRead('aparatos Spotify', () => spotify.devices(actor.id), [])).map(d => d.id));
                        const list = await limitar('TV', async () => {
                            const signal = plazoMusica.getStore();
                            const consultar = () => devices.apps(entityId, false, { iconos:false });
                            try { return await consultar(); }
                            catch {
                                signal.throwIfAborted();
                                const encendido = await devices.act({ entity_id: entityId, action:'power_on', confirmed:true });
                                if (encendido?.ok === false) throw new Error('No pude encender la TV.');
                                for (;;) {
                                    await new Promise(done => setTimeout(done, 1500));
                                    signal.throwIfAborted();
                                    try { return await consultar(); } catch { /* webOS sigue iniciando */ }
                                }
                            }
                        }, 20);
                        const app = list.find(a => /spotify/i.test(a.id)) || list.find(a => /spotify/i.test(a.title || a.name || ''));
                        if (!app) return send(res, 400, { error: 'Esta TV no tiene la app de Spotify instalada.' });
                        const lanzamiento = await ordenar('TV', () => devices.act({ entity_id: entityId, action: 'launch', value: app.id, confirmed: true }));
                        if (lanzamiento?.ok === false) return errorEquipo(res, lanzamiento);
                        const target = await musicRead('TV en Spotify', async () => {
                            const signal = plazoMusica.getStore();
                            for (let i = 0; i < 12; i++) {
                                if (i) await new Promise(done => setTimeout(done, 1500));
                                signal.throwIfAborted();
                                const lista = await spotify.devices(actor.id).catch(error => {
                                    if (error.httpStatus === 429 || i === 11) throw error;
                                    if (!i) falloMusica('TV en Spotify', error);
                                    return [];
                                });
                                const tv = lista.find(d => /tv/i.test(d.type) && !before.has(d.id)) || lista.find(d => /tv/i.test(d.type));
                                if (tv) return tv;
                            }
                        }, null, 18);
                        if (!target) return send(res, 504, { error: 'Spotify se abrió en la TV, pero todavía no aparece. Inicia sesión en la app de la TV e inténtalo otra vez.' });
                        if (body.uri) await ordenar('Spotify', () => spotify.playPlaylist(actor.id, String(body.uri), target.id));
                        else await ordenar('Spotify', () => spotify.transfer(actor.id, target.id));
                        return send(res, 200, { device: target });
                    }
                }
                return send(res, 404, { error: 'No existe' });
            }
            if (p === '/api/media/security' && m === 'GET') {
                adminOnly();
                return send(res, 200, await mediaSecurity(media, guard, env));
            }
            if (!media) return send(res, 503, { error: 'Entretenimiento no está disponible.' });
            if (p === '/api/media/status' && m === 'GET') {
                const services = await media.status();
                return send(res, 200, { admin, guard: !!guard, services: Object.fromEntries(Object.entries(services).map(([name, s]) => [name, { configured: !!s.configured, ok: !!s.ok, ...(admin && s.error ? { error: s.error } : {}) }])) });
            }
            const list = p.match(/^\/api\/media\/(series|movies)(?:\/(search|calendar|queue))?$/);
            if (list) {
                const [, kind, sub] = list, svc = media[KINDS[kind].service];
                if (!sub && m === 'GET') return send(res, 200, await (kind === 'series' ? svc.series() : svc.movies()));
                if (sub === 'search' && m === 'GET') { const term = q('term'); if (term.length < 2) throw new Error('Escribe al menos 2 letras para buscar.'); return send(res, 200, await svc.search(term.slice(0, 100))); }
                if (sub === 'calendar' && m === 'GET') {
                    const from = q('from'), to = q('to');
                    if (![from, to].every(d => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new Error('Fecha inválida.');
                    return send(res, 200, await svc.calendar({ from, to }));
                }
                if (sub === 'queue' && m === 'GET') { adminOnly(); return send(res, 200, await svc.queue()); }
                if (!sub && m === 'POST') {
                    const body = await readJson(req), ref = Number(body[KINDS[kind].id]), title = String(body.title || '').slice(0, 160);
                    if (!Number.isSafeInteger(ref) || ref <= 0) throw new Error('Elige un título de la búsqueda.');
                    if (admin) return send(res, 200, { added: await addTitle(kind, ref) });
                    const all = requests();
                    if (!all.some(r => r.kind === kind && r.ref === ref && r.state === 'pending'))
                        store.setSetting('media:requests', [...all, { id: Date.now().toString(36), kind, ref, title, profile: actor.id, state: 'pending', created: Date.now() }].slice(-100));
                    return send(res, 200, { requested: true });
                }
            }
            if (p === '/api/media/requests' && m === 'GET') return send(res, 200, requests().filter(r => admin || r.profile === actor.id));
            const decide = p.match(/^\/api\/media\/requests\/([a-z0-9]+)\/(approve|reject)$/);
            if (decide && m === 'POST') {
                adminOnly();
                const all = requests(), item = all.find(r => r.id === decide[1] && r.state === 'pending');
                if (!item) throw new Error('Ese pedido ya no está pendiente.');
                if (decide[2] === 'approve') await addTitle(item.kind, item.ref);
                item.state = decide[2] === 'approve' ? 'approved' : 'rejected';
                store.setSetting('media:requests', all);
                return send(res, 200, item);
            }
            if (p.startsWith('/api/media/jellyfin/image/') && m === 'GET') {
                const image = await media.jellyfin.image(decodeURIComponent(p.slice('/api/media/jellyfin/image/'.length)));
                res.writeHead(200, { 'Content-Type': image.type, 'Content-Length': image.body.length, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
                return res.end(image.body);
            }
            if (p === '/api/media/jellyfin/resume' && m === 'GET') return send(res, 200, await media.jellyfin.resume(env['JELLYFIN_USER_' + String(actor.id).toUpperCase()]));
            if (p === '/api/media/jellyfin/latest' && m === 'GET') return send(res, 200, await media.jellyfin.latest(env['JELLYFIN_USER_' + String(actor.id).toUpperCase()]));
            if (p === '/api/media/bazarr/wanted' && m === 'GET') return send(res, 200, await media.bazarr.wanted());
            if (p === '/api/media/torrents' && m === 'GET') { adminOnly(); return send(res, 200, await media.qbittorrent.torrents()); }
            const torrent = p.match(/^\/api\/media\/torrents\/([a-fA-F0-9]{40}|[a-fA-F0-9]{64})(?:\/(pause|resume))?$/);
            if (torrent) {
                adminOnly();
                if (torrent[2] && m === 'POST') return send(res, 200, await media.qbittorrent[torrent[2]](torrent[1]));
                if (!torrent[2] && m === 'DELETE') return send(res, 200, await media.qbittorrent.remove(torrent[1], { deleteFiles: false }));
            }
            if (p === '/api/media/quarantine' && m === 'GET') { adminOnly(); return send(res, 200, guard ? await guard.quarantined() : []); }
            if (p === '/api/media/sweep' && m === 'POST') { adminOnly(); if (!guard) throw new Error('Falta configurar las carpetas del guardián (MEDIA_DOWNLOADS, MEDIA_LIBRARY, MEDIA_QUARANTINE).'); return send(res, 200, await guard.sweep()); }
            return send(res, 404, { error: 'No existe' });
        } catch (error) {
            if (p.startsWith('/api/spotify/') && (error.httpStatus || error.name !== 'Error'))
                falloMusica('Spotify', error);
            if (error instanceof TiempoMusica) return send(res, 504, { error:error.message });
            if (error.status === 403) return send(res, 403, { error: error.message });
            // los servicios de esta PC pueden estar apagados o sin configurar: se avisa sin romper la pantalla
            return send(res, /^(Escribe|Elige|Fecha|Falta|Ese pedido)/.test(error.message) ? 400 : 502, { error: error.message || 'El servicio no respondió.' });
        }
    }

    async function consultarRecibo(...args) {
        try { return await ai.ask(...args); }
        catch (error) {
            if (ai.name !== 'Codex') throw error;
            throw Object.assign(new Error('Codex no pudo leer el recibo. Inténtalo de nuevo o complétalo a mano.'), { code:400 });
        }
    }

    async function dictar(req, res, traza) {
        let reloj, diferido = false, device;
        try {
            device = ingest.verify(String(req.headers.authorization || '').replace(/^Bearer\s+/i,'').trim());
            if (!device) return send(res,401,{message:'Casita Hub no reconoce la llave del atajo. Crea una nueva en Ajustes › iPhone y Atajos.'});
            traza.nombre = device.name;
            if (!home.allowed(device.profile)) return send(res,200,{message:'Este perfil está desactivado en Casita Hub.'});
            ingest.allowDictation(device);
            red?.registrarUso?.();
            reloj = setTimeout(() => {
                diferido = true;
                send(res,200,{message:'Sigo en eso; te aviso en el teléfono.'});
            }, plazoSiriMs);
            const body = await readJson(req);
            const who=home.describe({id:device.profile}),prefs=who.preferences||{};
            const question=String(body.text||'').trim().slice(0,800);
            if (question && question.length < 3 && !assistant?.motor?.activa?.(device.profile)) return send(res,200,{message:'No te escuché bien'});
            if (!question) return send(res,200,{message:'No te escuché; intenta de nuevo.'});
            const reply=await store.asProfile(device.profile,()=>router.ask({profile:device.profile,question,month:thisMonth(),mode:'auto',module:'atajos',
                task:'chat',lang:'es',callMe:prefs.callMe||'',personId:who.personId,directExpenses:expenseIntent(question)==='log'}));   // Siri no puede mostrar una tarjeta: guarda directo
            if (diferido) {
                announce();
                // la respuesta llegó tarde: el teléfono del perfil recibe el resumen corto
                void notifier?.notify('asistente',{profiles:[device.profile],title:'Casita',body:mensajeSiri(reply),tag:'siri-'+Date.now(),ignoreQuiet:true,url:'/#asistente'}).catch(()=>{});
                return;
            }
            return send(res,200,{answer:reply.answer,message:mensajeSiri(reply),saved:reply.action?.type==='undo_expenses'?reply.action.ids.length:0});
        } catch (error) {
            traza.error = /^[a-zA-Z]{1,40}Error$/.test(error?.name) ? error.name : 'Error';
            if (diferido) {
                traza.escribir();
                void notifier?.notify('asistente',{profiles:[device.profile],title:'Casita',body:'No pude completar el dictado. Revisa la app.',tag:'siri-'+Date.now(),ignoreQuiet:true,url:'/#asistente'}).catch(()=>{});
                return;
            }
            const message = error?.code === 'rate_limited' ? 'Demasiados dictados. Inténtalo más tarde.' : 'No pude completar el dictado. Revisa la app.';
            return send(res,200,{message});
        } finally { clearTimeout(reloj); }
    }

    async function handle(req, res) {
        const url = new URL(req.url, 'http://local'), p = url.pathname, m = req.method;
        const inicio = Date.now(), dictado = p === '/api/ingest/dictado' && m === 'POST';
        const traza = { nombre:'sin llave válida', escribir:() => log.log?.(`Atajo dictado · ${traza.nombre} · ${res.statusCode} · ${Date.now()-inicio} ms${traza.error ? ' · error '+traza.error : ''}`) };
        if (dictado) res.once('finish',traza.escribir);
        if (p === '/api/assistant/ask') res.once('finish', () => {
            if (res.statusCode >= 400) log.error?.(`Asistente · error ${res.statusCode} · ${p} · ${Date.now()-inicio} ms`);
        });
        const rechazar = (code,error) => dictado ? send(res,200,{message:error}) : send(res,code,{error});
        if (!hostAllowed(req.headers.host) || (req.headers['x-forwarded-host'] && !hostAllowed(req.headers['x-forwarded-host']))) {
            return rechazar(421,'Dirección no reconocida');
        }
        if (!p.startsWith('/api/')) { if (m === 'GET' && serveStatic(req, res, p)) { return; } return send(res, 404, { error: 'No existe' }); }
        // otra página web abierta en el navegador no puede llamar a la API (ni con <img> ni con fetch): el navegador marca
        // esas peticiones como cross-site. Los atajos del iPhone no mandan esta cabecera.
        if (req.headers['sec-fetch-site'] === 'cross-site') { return rechazar(403,'Solo desde la app'); }
        // Solo la transcripción recibe audio en vez de JSON. Ambos exigen el mismo control de origen.
        if (m !== 'GET') {
            const origin = req.headers.origin, hosts = [req.headers['x-forwarded-host'], req.headers.host].filter(Boolean);
            let originHost = null;
            try { originHost = origin ? new URL(origin).host : null; } catch { /* "null" u otro valor inválido */ }
            const okOrigin = !origin || (originHost !== null && (hosts.includes(originHost) || allowed.includes(origin.replace(/\/$/, ''))));
            const tipo = m === 'POST' && p === '/api/voz/transcribir'
                ? /^(?:audio\/[\w.+-]+|video\/mp4)\s*(;|$)/i : /^application\/json\s*(;|$)/i;
            if (!tipo.test(req.headers['content-type'] || '') || !okOrigin) return rechazar(403,'Solo desde la app');
            if (anunciaCambio(p))
                res.once('finish', () => { if (res.statusCode < 300) announce(); });
        }
        try {
            if (dictado) return dictar(req,res,traza);
            /* -- Atajos del iPhone: llave por dispositivo en Authorization, sin sesión ni cookie -- */
            if(p.startsWith('/api/ingest/')&&m==='POST'){
                // "message" también en los errores: el atajo solo muestra ese texto y no necesita condiciones
                // una línea por llamada en casita-hub.log, sin montos ni comercios: para saber si el iPhone llegó
                const trace=(code,device=null)=>log.log?.(`Atajo ${p.split('/').pop()} · ${device?device.name:'sin llave válida'} · ${code} · ${new Date().toLocaleTimeString('es-PA',{timeZone:'America/Panama'})}`);
                const fail=(code,text,device=null)=>{trace(code,device);return send(res,code,{error:text,message:text});};
                const device=ingest.verify(String(req.headers.authorization||'').replace(/^Bearer\s+/i,'').trim());
                if(!device)return fail(401,'Casita Hub no reconoce la llave del atajo. Crea una nueva en Ajustes › iPhone y Atajos.');
                if(!home.allowed(device.profile))return fail(401,'Este perfil está desactivado en Casita Hub.',device);
                try{
                    const body=await readJson(req).catch(()=>{throw new Error('el atajo envió datos que no son JSON');});
                    if(p==='/api/ingest/wallet'){
                        // ejecutado a mano (sin datos de Wallet): solo comprueba la conexión y la llave, sin guardar nada
                        const empty=value=>String(value??'').trim()==='';
                        trace(200,device);
                        if(empty(body.amount)&&empty(body.merchant))return send(res,200,{ok:true,test:true,message:`Conexión correcta con Casita Hub (${device.name}). Cuando pagues con Apple Pay, el pago se registrará solo.`});
                        return send(res,200,ingest.wallet({device,amount:body.amount,merchant:body.merchant,card:body.card,name:body.name,date:body.date}));
                    }
                    // Atajo «Llegué a casa» (al conectarse al Wi-Fi): envía los recordatorios «cuando lleguemos a casa» del perfil.
                    if(p==='/api/ingest/llegada'){
                        trace(200,device);
                        llegadas?.llego(device.profile);
                        const n=await assistant?.recordatorios?.llegada(device.profile)??0;
                        return send(res,200,{ok:true,sent:n,message:n?`Bienvenido a casa: ${n===1?'tienes un recordatorio':`tienes ${n} recordatorios`}.`:'Bienvenido a casa.'});
                    }
                    // Atajo «Salí de casa» (al desconectarse del Wi-Fi): si no queda nadie y algo sigue encendido, avisa con un botón para apagarlo.
                    if(p==='/api/ingest/salida'){
                        trace(200,device);
                        llegadas?.salio(device.profile);
                        if(llegadas?.alguienEnCasa(device.profile))return send(res,200,{ok:true,message:'Listo. Todavía queda alguien en casa.'});
                        const prendidos=(await devices?.entities?.().catch(()=>[])||[]).filter(d=>/encendid|en l[ií]nea/i.test(d.state||'')&&(d.actions||[]).some(a=>a.id==='power'||a.id==='power_off'));
                        if(!prendidos.length)return send(res,200,{ok:true,message:'Listo. No quedó nada encendido.'});
                        const quien=prendidos.map(d=>d.name),dicho=quien.length>1?quien.slice(0,-1).join(', ')+' y '+quien.at(-1):quien[0];
                        const texto=`Se ${quien.length>1?'quedaron encendidos':'quedó encendido'} ${dicho} y no hay nadie en casa. Toca para apagar${quien.length>1?'los':'lo'}.`;
                        void notifier?.notify('asistente',{profiles:[device.profile],title:'¿Lo apago?',body:texto,tag:'salida-'+Date.now(),ignoreQuiet:true,url:'/#dispositivos'}).catch(()=>{});
                        return send(res,200,{ok:true,encendidos:quien,message:texto});
                    }
                    // «Oye Siri, agrega a Compras»: lo dictado va a la lista indicada o a la que más pendientes tiene.
                    if(p==='/api/ingest/compras'){
                        const items=dictadoCompras(body.text);
                        trace(items.length?200:400,device);
                        if(!items.length)return send(res,400,{error:'No entendí qué agregar.',message:'No entendí qué agregar. Di, por ejemplo: leche, huevos y pan.'});
                        const listas=store.lists(),pedida=String(body.list||'').trim().toLowerCase();
                        const lista=(pedida&&listas.find(l=>l.name.toLowerCase()===pedida))
                            ||[...listas].sort((a,b)=>b.items.filter(i=>!i.done).length-a.items.filter(i=>!i.done).length)[0];
                        const id=lista?.id??store.addList('Compras');
                        const pendientes=new Set((lista?.items||[]).filter(i=>!i.done).map(i=>normalizar(i.name)));
                        const nuevos=items.filter(i=>!pendientes.has(normalizar(i.name)));
                        if(nuevos.length)store.addItems(id,nuevos);
                        const nombres=items.map(i=>i.name.toLowerCase()),dicho=nombres.length>1?nombres.slice(0,-1).join(', ')+' y '+nombres.at(-1):nombres[0];
                        const message=nuevos.length?`Listo: agregué ${dicho} a «${lista?.name||'Compras'}».`:`${dicho.charAt(0).toUpperCase()+dicho.slice(1)} ya ${nombres.length>1?'estaban':'estaba'} en «${lista.name}».`;
                        return send(res,200,{ok:true,added:nuevos.length,list:lista?.name||'Compras',message});
                    }
                }catch(error){
                    return fail(error.code==='rate_limited'?429:400,`No se registró: ${error.message}`,device);
                }
                return fail(404,'Esa dirección no existe en Casita Hub.');
            }
            /* -- sign-in -- */
            const actor=home.access(req);
            const local=home.local(req);
            const forbidden=()=>send(res,403,{error:'Este perfil no tiene permiso para realizar ese cambio.'});
            if (p==='/api/auth/state' && m==='GET'){
                if(!actor){
                    // equipo de Tailscale sin aprobar: código para que Gabriel lo apruebe (y aviso a su teléfono)
                    const ask=home.request(req);
                    if(ask?.created)void notifier?.notify('acceso',{title:'Equipo nuevo pide acceso',
                        body:`${ask.created.profile==='owner'?'Gabriel':'Stephany'} · ${ask.created.label} · código ${ask.created.code}`,tag:'acceso',dedupeMs:120000,urgent:true,url:'/#ajustes'});
                    if(ask)return send(res,200,{setup:false,local,signedIn:false,user:null,pending:ask.pending||null,blocked:!!ask.blocked},ask.cookie?{'Set-Cookie':ask.cookie}:{});
                }
                // App.svelte comprueba la identidad cada minuto solo mientras la pestaña está visible.
                if (actor) red?.registrarUso?.();
                if (actor && listeners.size && devices?.overview && Date.now()-ultimoSondeo >= 60000)
                    overview('force').catch(() => log.error?.('Equipos · falló el sondeo'));
                const renewed=actor&&home.refresh(req,actor);
                return send(res,200,{setup:local&&!auth.account(),local,signedIn:!!actor,user:null,...(actor?home.describe(actor):{})},renewed?{'Set-Cookie':renewed}:{});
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
            if (m !== 'GET') red?.registrarUso?.();
            if(req.headers['x-casita-profile'] && req.headers['x-casita-profile']!==actor.id)return send(res,401,{error:'Cambió el perfil activo. Vuelve a entrar.'});
            // huella de la página compilada: el teléfono la compara al volver para recargarse si hay una versión nueva
            if(p==='/api/version'&&m==='GET'){
                let version = null;
                try { if (staticDir) version = String(Math.round(statSync(join(staticDir, 'index.html')).mtimeMs)); } catch { /* sin página compilada */ }
                return send(res,200,{version});
            }
            if(p==='/api/events'&&m==='GET'){
                res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
                res.write('retry: 3000\n\n');
                listeners.add(res);
                if (listeners.size === 1) startPolling();
                const ping=setInterval(()=>res.write(': ping\n\n'),25000);   // mantiene viva la conexión a través de proxies
                req.on('close',()=>{clearInterval(ping);listeners.delete(res);if (!listeners.size) stopPolling();});
                return;
            }
            const who=home.describe(actor);
            // El iPhone de cada perfil se aprende solo, cuando abre Casita desde él (sin consultar la red).
            try { telefonos.anotar(actor.id, { ip: ipOf(req), userAgent: req.headers['user-agent'] }); } catch { /* anotar el teléfono nunca debe frenar la petición */ }
            if(p==='/api/telefono'&&m==='GET')return send(res,200,{telefono:telefonos.ver(actor.id),esteEquipo:/iPhone/.test(req.headers['user-agent']||'')});
            if(p==='/api/telefono'&&m==='DELETE'){telefonos.olvidar(actor.id);return send(res,200,{ok:true});}
            if(p==='/api/auth/password'&&m==='POST')return send(res,200,{ok:true},{'Set-Cookie':auth.changePassword(await readJson(req))});
            if(p==='/api/profile'&&m==='PATCH')return send(res,200,home.save(actor,await readJson(req,90000)));
            if(p==='/api/security'&&m==='GET')return send(res,200,home.security(actor));
            if(p==='/api/security'&&m==='POST')return who.admin?send(res,200,home.manage(actor,await readJson(req))):forbidden();
            if (p === '/api/backups/mirror' && m === 'POST') {
                if (!who.admin) return forbidden();
                const b = await readJson(req, 2000), dir = b.dir == null || b.dir === '' ? null : String(b.dir).trim();
                if (dir !== null) {
                    // ruta absoluta de Windows, fuera de la carpeta de datos (si no, no protege de nada)
                    if (!/^[a-z]:[\\/]/i.test(dir) || dir.length > 240 || /[<>|"?*]/.test(dir.slice(2))) return send(res, 400, { error: 'Escribe una ruta completa en un disco de esta PC, por ejemplo C:\\Users\\…\\OneDrive\\Casita\\Respaldos.' });
                    const data = win32.resolve(env.DATA_DIR || 'data').toLowerCase();
                    if (win32.resolve(dir).toLowerCase().startsWith(data)) return send(res, 400, { error: 'Elige una carpeta fuera de la carpeta de datos de Casita.' });
                    if (!env.APP_SECRET) return send(res, 400, { error: 'Falta APP_SECRET: sin ella la copia no se puede cifrar.' });
                }
                store.setSetting('backups:mirror', dir ? win32.resolve(dir) : null);
                home.audit(actor.id, dir ? 'Copia externa de respaldos activada' : 'Copia externa de respaldos desactivada');
            }
            if ((p === '/api/backups/status' && m === 'GET') || (p === '/api/backups/run' && m === 'POST') || (p === '/api/backups/mirror' && m === 'POST')) {
                if (!who.admin) return forbidden();
                if (!backups) return send(res, 503, { error: 'El servicio de respaldos no está disponible.' });
                try {
                    if (p === '/api/backups/run' || (p === '/api/backups/mirror' && store.getSetting('backups:mirror'))) {
                        backupPending ??= Promise.resolve(backups.run()).finally(() => { backupPending = null; });
                        await backupPending;
                    }
                    const { last, count, failed, dir, mirror } = backups.status();
                    const suggested = env.OneDrive ? win32.join(env.OneDrive, 'Casita', 'Respaldos') : null;
                    return send(res, 200, { last, count, failed, dir: win32.basename(dir), mirror, suggested });
                } catch {
                    return send(res, 500, { error: 'No se pudo completar la operación de respaldo.' });
                }
            }
            if(!who.admin){
                const write=m!=='GET';
                if((p==='/api/people'||p.startsWith('/api/people/'))&&write)return forbidden();
                if (!who.dns && ['/api/network/private', '/api/network/content'].includes(p)) return forbidden();
                if((p==='/api/network/private'&&write)||p==='/api/network'||p==='/api/assistant/model')return forbidden();
                if(p.startsWith('/api/network/')&&write&&!(who.dns&&['/api/network/private/list','/api/network/content','/api/network/check'].includes(p)))return forbidden();
                if(!who.integrations&&(
                    p.startsWith('/api/gmail')||p==='/api/settings'||p==='/api/ai/status'||p==='/api/devices/connect'||
                    (p==='/api/devices'&&write)||(write&&/^\/api\/devices\/[^/]+\/(apps|autostart|gallery)$/.test(p))||
                    (p==='/api/assistant/start')))return forbidden();
            }
            if(m!=='GET'&&/^\/api\/(network|devices|settings|gmail|assistant\/model|people)(\/|$)/.test(p)&&!['/api/network/check','/api/devices/action'].includes(p)){
                res.once('finish',()=>{if(res.statusCode<300)home.audit(actor.id,'Cambio · '+p.split('/')[2])});
            }
            return await store.asProfile(actor.id,async()=>{
            if (p==='/api/asistente/probar' && m==='POST') {
                if (!who.admin) return forbidden();
                const {modo}=await readJson(req);
                if (!['comprobar','equipos'].includes(modo)) return send(res,400,{error:'Modo inválido.'});
                if (probando) return send(res,409,{error:'Ya hay una prueba en curso.'});
                probando=true;
                try { return send(res,200,await probarCasa({devices,alexa,spotify,voz},actor.id,modo)); }
                finally { probando=false; }
            }
            const leccion=p.match(/^\/api\/asistente\/aprendidas(?:\/([\w-]+))?$/);
            if (leccion) {
                if (m==='GET' && !leccion[1]) return send(res,200,aprendidas(store,actor.id));
                if (m==='DELETE' && leccion[1]) {
                    aprendidas(store,actor.id,leccion[1]);
                    res.writeHead(204);
                    return res.end();
                }
                return send(res,405,{error:'Método no permitido.'});
            }
            const propuesta=p.match(/^\/api\/asistente\/propuestas(?:\/(\d+))?$/);
            if (propuesta || p==='/api/asistente/cobertura') {
                if (!who.admin) return forbidden();
                const vocab=assistant?.motor?.vocabulario;
                if (!vocab) return send(res,503,{error:'Asistente no disponible.'});
                if (m==='GET' && !propuesta) return send(res,200,vocab.cobertura());
                if (m==='GET' && !propuesta[1]) return send(res,200,vocab.listar(url.searchParams.get('estado')||'pendiente'));
                if (m==='POST' && propuesta?.[1]) {
                    try { return send(res,200,vocab.resolver(Number(propuesta[1]),await readJson(req))); }
                    catch (e) { return send(res,400,{error:e.message}); }
                }
                return send(res,405,{error:'Método no permitido.'});
            }
            if (p.startsWith('/api/voz/')) {
                if (p === '/api/voz/preparar' && m === 'POST') {
                    void voz.preparar(actor.id);
                    res.writeHead(204);
                    return res.end();
                }
                const tipoVoz = p === '/api/voz/transcribir' ? 'transcribir' : p === '/api/voz/decir' ? 'decir' : 'estado';
                if (!voz.permitir(actor.id, tipoVoz)) return send(res, 429, { error: tipoVoz === 'transcribir'
                    ? 'Espera un minuto para volver a dictar.' : 'Espera un minuto para volver a usar la voz.' });
                if (p === '/api/voz/estado' && m === 'GET') return send(res, 200, await voz.estado());
                if (p === '/api/voz/transcribir' && m === 'POST') return send(res, 200, await voz.transcribir(await leerAudio(req), actor.id));
                if (p === '/api/voz/decir' && m === 'POST') {
                    const audio = await voz.decir((await readJson(req))?.texto);
                    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
                    return res.end(audio);
                }
                if (!who.admin) return forbidden();
                if (p === '/api/voz/voces' && m === 'GET') return send(res, 200, await voz.voces());
                if (p === '/api/voz/ajustes' && m === 'PUT') return send(res, 200, await voz.ajustar(await readJson(req) ?? {}));
            }
            if (p==='/api/assistant/feedback' && m==='POST')
                return send(res,200,router.feedback(actor.id,await readJson(req)));
            if (p==='/api/assistant/eleccion' && m==='POST'){
                assistant.motor.aprendizaje.elegir(actor.id,await readJson(req));
                return send(res,200,{ok:true});
            }
            if (p==='/api/assistant/aprendizaje' || p==='/api/assistant/aprendizaje/no-entendida'){
                if(!who.admin)return forbidden();
                const aprendizaje=assistant.motor.aprendizaje;
                if(m==='GET' && p.endsWith('/aprendizaje'))return send(res,200,aprendizaje.panel(actor.id,url.searchParams.get('dias')));
                if(m==='DELETE' && p.endsWith('/no-entendida')){
                    aprendizaje.quitar(actor.id,url.searchParams.get('texto'));
                    return send(res,200,{ok:true});
                }
            }
            /* -- «Preparar revisión»: archivo aparte (fuera de data/) con lo que conviene revisar con Claude; solo el administrador -- */
            if (p==='/api/assistant/revision'&&m==='POST'){
                if(!who.admin)return send(res,403,{error:'Solo el administrador puede preparar la revisión.'});
                return send(res,200,prepararRevision({db:store.db}));
            }
            if (p==='/api/assistant/planes' && m==='GET') return send(res,200,investigaciones.listar(actor.id));
            const consulta=p.match(/^\/api\/assistant\/(planes|investigacion)\/([a-f0-9-]+)(\/revisar)?$/);
            if (consulta) {
                const [,recurso,id,revisar]=consulta;
                let respuesta;
                if (m==='GET' && !revisar) {
                    if (recurso==='investigacion') respuesta=investigaciones.resultado(actor.id,id);
                    else {
                        const fila=investigaciones.obtener(actor.id,id);
                        if (fila) respuesta={plan:JSON.parse(fila.plan)};
                    }
                } else if (m==='POST' && recurso==='planes' && revisar) {
                    try {
                        const investigacion=investigaciones.revisar(actor.id,id);
                        if (investigacion) respuesta={investigacion};
                    } catch(e) {return send(res,400,{error:e.message});}
                }
                return respuesta?send(res,200,respuesta):send(res,404,{error:'No existe'});
            }
            if (p==='/api/assistant/history'){
                if(m==='GET')return send(res,200,router.history(actor.id));
                if(m==='DELETE'){router.clear(actor.id);return send(res,200,{ok:true})}
            }
            /* -- preguntas que el motor propio no entendió: para enseñárselas; solo el administrador -- */
            if (p==='/api/assistant/unknown'&&assistant?.motor){
                if(!who.admin)return send(res,403,{error:'Solo el administrador puede ver esto.'});
                if(m==='GET')return send(res,200,assistant.motor.desconocidas(url.searchParams.get('limit')));
                if(m==='DELETE'){assistant.motor.olvidar();return send(res,200,{ok:true})}
            }
            /* -- uso de IA: solo cifras agregadas, nunca contenido; Stephany ve su propio uso -- */
            if (p==='/api/ai/usage'&&m==='GET')return send(res,200,router.usage({profile:who.admin&&url.searchParams.get('all')!=='0'?null:actor.id,days:url.searchParams.get('days')}));
            if (p==='/api/ai/routes'&&m==='GET')return send(res,200,router.routes());
            /* -- Equipo AI: agentes, uso de cada cuenta y reinicios; solo Gabriel -- */
            if (p==='/api/ai/team/announced'&&m==='POST'){
                if(!who.admin)return forbidden();
                const body=await readJson(req),agent=String(body.agent||'');
                if(!['codex','claude'].includes(agent))throw new Error('Elige Codex o Claude');
                const all={...(store.getSetting('ai:announced',{})||{})},at=body.at==null?null:Number(body.at);
                if(at==null)delete all[agent];
                else if(!Number.isFinite(at)||at<=Date.now()||at>Date.now()+30*86400000)throw new Error('La fecha del reinicio debe estar en los próximos 30 días');
                else all[agent]=at;
                store.setSetting('ai:announced',all);
                return send(res,200,{announced:all});
            }
            if (p==='/api/ai/team'&&(m==='GET'||m==='POST')){
                if(!who.admin)return forbidden();
                // reinicios semanales anunciados a mano (los gratis no aparecen en los datos de uso); se olvidan al pasar
                const announced=Object.fromEntries(Object.entries(store.getSetting('ai:announced',{})||{}).filter(([,at])=>Number(at)>Date.now()));
                if(!aiTeam)return send(res,200,{checkedAt:Date.now(),agents:[],resets:[],announced});
                const snap=await aiTeam.snapshot({refresh:m==='POST'});   // actualizar ejecuta PowerShell: solo por POST
                return send(res,200,{...snap,resets:aiTeam.resets({limit:20}),announced});
            }
            /* -- resúmenes diario/semanal y Analizar con IA; caché por perfil -- */
            if (p==='/api/ai/modules'&&m==='GET')return send(res,200,insights.modules());
            if (p==='/api/ai/insights'&&m==='POST'){
                const b=await readJson(req,4000), stop=new AbortController();
                res.once('close',()=>{if(!res.writableEnded)stop.abort()});
                const opts={force:b.force===true,signal:stop.signal,...(b.date?{date:String(b.date)}:{}),...(b.month?{month:String(b.month)}:{})};
                const result=b.kind==='daily'?await insights.daily(actor.id,opts):b.kind==='weekly'?await insights.weekly(actor.id,opts):
                    b.kind==='analyze'?await insights.analyze(actor.id,String(b.module||''),opts):null;
                if(!result)return send(res,400,{error:'Tipo de resumen desconocido'});
                if(stop.signal.aborted)return;
                return send(res,200,result);
            }
            /* -- API keys de los modelos rápidos: solo Gabriel; nunca se devuelven -- */
            /* -- Entretenimiento: Sonarr, Radarr, qBittorrent, Jellyfin y Bazarr en esta PC, y Spotify por perfil -- */
            if(p.startsWith('/api/media/')||p.startsWith('/api/spotify/'))return await entertainment(req,res,url,p,m,actor,who);
            if (p === '/api/sistema' && m === 'GET') {
                if (!who.admin) return forbidden();
                return send(res, 200, { ...await sistema.snapshot(), history: sistema.history(), pendiente: !!reinicio?.pendiente?.(), recuperado: reinicio?.recuperado?.() || null });
            }
            if (p === '/api/sistema/memoria' && m === 'GET') {
                if (!who.admin) return forbidden();
                return send(res, 200, await optimizador.memoria());
            }
            if (p === '/api/sistema/optimizar' && m === 'POST') {
                if (!who.admin) return forbidden();
                return send(res, 200, await optimizador.optimizar(await readJson(req, 4000)));
            }
            if (p === '/api/sistema/ollama') {
                if (m === 'GET') return send(res, 200, await assistant.estadoLocal());
                if (m === 'PUT') {
                    if (!who.admin) return forbidden();
                    const activo = (await readJson(req))?.activo;
                    if (typeof activo !== 'boolean') return send(res, 400, { error:'activo debe ser booleano.' });
                    return send(res, 200, await assistant.activar(activo));
                }
            }
            if (p === '/api/sistema/procesos' && m === 'GET') {
                if (!who.admin) return forbidden();
                return send(res, 200, await sistema.procesos(url.searchParams.get('rango'), { fresco: url.searchParams.get('fresco') === '1' }));
            }
            if (p === '/api/sistema/historial' && m === 'GET') {
                if (!who.admin) return forbidden();
                return send(res, 200, sistema.historial(url.searchParams.get('rango')));
            }
            // Reiniciar la app desde el teléfono: primero un respaldo verificado de la base; si falla, no se reinicia.
            if (p === '/api/sistema/reiniciar' && m === 'POST') {
                if (!who.admin) return forbidden();
                if (!reinicio) return send(res, 503, { error: 'El reinicio no está disponible aquí.' });
                const body = await readJson(req);
                if (body.confirmed !== true) return send(res, 400, { error: 'Confirma el reinicio.' });
                if (backups) {
                    backupPending ??= Promise.resolve(backups.run()).finally(() => { backupPending = null; });
                    if (!(await backupPending)) return send(res, 500, { error: 'No se pudo hacer el respaldo; no se reinició.' });
                }
                home.audit(actor.id, 'Reinicio de la app');
                send(res, 202, { ok: true, wait: 15 });
                setTimeout(() => reinicio.reiniciar(), 300);
                return;
            }
            // Mi teléfono para «cuando llegue a casa» (Ajustes › Avisos): cada perfil elige el suyo entre los de la red.
            if (p === '/api/llegada/telefono') {
                if (!llegadas || !redEquipos) return send(res, 503, { error: 'La detección de llegada no está disponible.' });
                if (m === 'GET') return send(res, 200, llegadas.opciones(actor.id, (await redEquipos.snapshot()).equipos));
                if (m === 'POST') {
                    try { llegadas.elegir(actor.id, (await readJson(req)).key ?? null); }
                    catch (e) { return send(res, 400, { error: e.message }); }
                    return send(res, 200, llegadas.opciones(actor.id, (await redEquipos.snapshot()).equipos));
                }
            }
            if (p === '/api/sistema/velocidad' && ['GET','POST'].includes(m)) {
                if (!who.admin) return forbidden();
                if (m === 'POST') {
                    const activa = (await readJson(req))?.activa;
                    if (typeof activa !== 'boolean') return send(res, 400, { error:'Indica si la medición automática está activa.' });
                    store.setSetting('red:velocidadAutomatica', activa);
                }
                return send(res, 200, { activa:store.getSetting('red:velocidadAutomatica', true) });
            }
            if (p === '/api/red' || p.startsWith('/api/red/')) {
                if (!who.admin) return forbidden();
                if (p === '/api/red' && m === 'GET') return send(res, 200, red.snapshot());
                if (p === '/api/red/historial' && m === 'GET') return send(res, 200, red.historial(url.searchParams.get('rango')));
                if (p === '/api/red/eventos' && m === 'GET') return send(res, 200, red.events(url.searchParams.get('dias') || 30));
                // equipos de la red local (ARP), aunque AdGuard no esté vinculado
                if (p === '/api/red/equipos' && m === 'GET') {
                    if (!redEquipos) return send(res, 503, { error: 'La lista de equipos no está disponible.' });
                    return send(res, 200, await redEquipos.snapshot({ fresh: url.searchParams.get('fresco') === '1' }));
                }
                if (p === '/api/red/equipos/nombre' && m === 'POST') {
                    if (!redEquipos) return send(res, 503, { error: 'La lista de equipos no está disponible.' });
                    try { return send(res, 200, { equipos: redEquipos.rename(await readJson(req)) }); }
                    catch (e) { return send(res, 400, { error: e.message }); }
                }
                if (p === '/api/red/velocidad' && m === 'POST') {
                    if (red.busy()) return send(res, 409, { error: 'Ya hay una medición en curso.' });
                    try { return send(res, 200, await red.speed({ completa: true })); }
                    catch { return send(res, 503, { error: 'No se pudo medir la velocidad. Inténtalo de nuevo.' }); }
                }
            }
            if (p.startsWith('/api/alexa/')) return await alexaRoutes(req, res, url, p, m, who);
            /* -- Avisos al iPhone, recordatorios del hogar y resumen de la mañana: todo por perfil -- */
            if (p.startsWith('/api/notify/') || p.startsWith('/api/reminders') || p.startsWith('/api/briefing') || p === '/api/monitor/status') {
                try {
                    const profile = actor.id, today = panamaToday();
                    if (p === '/api/monitor/status' && m === 'GET') return who.admin && monitors ? send(res, 200, monitors.status()) : forbidden();
                    if (p.startsWith('/api/notify/')) {
                        if (!notifier) return send(res, 503, { error: 'Los avisos no están disponibles.' });
                        if (p === '/api/notify/state' && m === 'GET') return send(res, 200, notifier.view(profile));
                        if (p === '/api/notify/prefs' && m === 'POST') return send(res, 200, notifier.setPrefs(profile, await readJson(req, 4000)));
                        if (p === '/api/notify/subscribe' && m === 'POST') {
                            const b = await readJson(req, 4000);
                            const label = /iPhone/.test(req.headers['user-agent'] || '') ? 'iPhone' : /iPad/.test(req.headers['user-agent'] || '') ? 'iPad' : /Windows/.test(req.headers['user-agent'] || '') ? 'PC' : 'Equipo';
                            return send(res, 200, notifier.subscribe(profile, b.subscription, label));
                        }
                        if (p === '/api/notify/unsubscribe' && m === 'POST') return send(res, 200, notifier.unsubscribe(profile, String((await readJson(req, 1000)).id || '')));
                        if (p === '/api/notify/test' && m === 'POST') return send(res, 200, await notifier.test(profile));
                    }
                    if (p.startsWith('/api/reminders')) {
                        if (!reminders) return send(res, 503, { error: 'Los recordatorios no están disponibles.' });
                        const id = p.match(/^\/api\/reminders\/(\d+)(?:\/(done))?$/);
                        if (p === '/api/reminders' && m === 'GET') return send(res, 200, { items: reminders.list(profile), suggestions: reminders.suggestions(), today });
                        if (p === '/api/reminders' && m === 'POST') return send(res, 200, reminders.create(profile, await readJson(req, 4000)));
                        if (id && id[2] && m === 'POST') return send(res, 200, reminders.done(profile, id[1], today));
                        if (id && !id[2] && m === 'PATCH') return send(res, 200, reminders.update(profile, id[1], await readJson(req, 4000)));
                        if (id && !id[2] && m === 'DELETE') { reminders.remove(profile, id[1]); return send(res, 200, { ok: true }); }
                    }
                    if (p.startsWith('/api/briefing')) {
                        if (!briefing) return send(res, 503, { error: 'El resumen no está disponible.' });
                        if (p === '/api/briefing' && m === 'GET') return send(res, 200, { settings: briefing.settings(profile), sections: briefing.sections, texts: briefing.texts });
                        if (p === '/api/briefing' && m === 'POST') return send(res, 200, { settings: briefing.save(profile, await readJson(req, 4000)), sections: briefing.sections, texts: briefing.texts });
                        if (p === '/api/briefing/preview' && m === 'GET') return send(res, 200, { text: await briefing.compose(profile) });
                        if (p === '/api/briefing/speak' && m === 'POST') return send(res, 200, { text: await briefing.speak(profile) });
                    }
                    return send(res, 404, { error: 'Esa dirección no existe en Casita Hub.' });
                } catch (error) {
                    if (error.code === 413 || error.code === 400) throw error;
                    // los mensajes propios ya están en español; los de librerías no se muestran
                    const mine = /^[A-ZÁÉÍÓÚÑ¿][^\n]{3,160}$/.test(error.message || '') && !/fetch|ECONN|status code|undefined|null/i.test(error.message);
                    return send(res, 400, { error: mine ? error.message : 'No se pudo completar la acción.' });
                }
            }
            /* -- nombres y apodos que la ruta rápida siempre oculta (se suman a los de ambos perfiles) -- */
            if (p==='/api/ai/private-names'){
                if(m==='GET')return send(res,200,{names:store.getSetting('ai:privateNames',[])});
                if(m==='POST'){
                    const b=await readJson(req,4000);
                    if(!Array.isArray(b.names)||b.names.length>60)return send(res,400,{error:'Lista no válida'});
                    const names=[...new Set(b.names.map(x=>String(x??'').trim()).filter(x=>x.length>=3&&x.length<=32&&/^[\p{L}\p{N} .'-]+$/u.test(x)))].slice(0,30);
                    store.setSetting('ai:privateNames',names);
                    home.audit(actor.id,'Apodos privados de la IA actualizados');
                    return send(res,200,{names});
                }
            }
            if (p==='/api/ai/keys'){
                if(!who.admin||!aiProviders.keys)return forbidden();
                if(m==='GET')return send(res,200,aiProviders.keys.status());
                const b=await readJson(req,4000);
                if(m==='POST'){aiProviders.keys.save(String(b.id||''),b.key);home.audit(actor.id,'Key de IA guardada · '+String(b.id).slice(0,20));return send(res,200,aiProviders.keys.status())}
                if(m==='DELETE'){aiProviders.keys.remove(String(b.id||''));home.audit(actor.id,'Key de IA eliminada · '+String(b.id).slice(0,20));return send(res,200,aiProviders.keys.status())}
            }
            if(p==='/api/home/devices'&&m==='GET'){
                if(!devices || devices.publicConfig?.().connected === false) return send(res,200,{connected:false});
                const {devices:items,cloudAvailable,stale,aviso}=await overview('snapshot');
                // lo que se ve en el Inicio: temperatura, objetivo, modo y ventilador del aire; la app abierta en la TV
                const read=(list,label)=>list?.find(v=>v.label===label)?.value;
                const degrees=v=>v==null?null:/^-?\d+(\.\d+)?$/.test(String(v))?`${v} °C`:String(v);
                const FAN={LOW:'Baja',MID:'Media',HIGH:'Alta',AUTO:'Automática'};
                return send(res,200,{connected:true,cloudAvailable,stale,aviso,items:items.map(({id,name,online,state,type,readings,actions,app})=>({
                    id,name,online,state,type,
                    temperature:degrees(read(readings,'Temperatura')),
                    target:degrees(read(readings,'Temperatura objetivo')??actions?.find(a=>a.id==='temperature')?.value),
                    mode:read(readings,'Modo')||null,
                    fan:FAN[actions?.find(a=>a.id==='fan')?.value]||null,
                    app:app||null
                }))});
            }
            if(p==='/api/home/dns'&&m==='GET')return send(res,200,await recent('dns',180000,async()=>{
                const {configured,limits,totals,protection:enabled}=await protection.cloud();
                return {configured,limits,totals,enabled};
            }));
            if(p==='/api/home/today'&&m==='GET'){
                const from=panamaToday(),to=panamaToday(Date.now()+6*86400e3);
                const events=store.agenda({from,to}).map(({id,type,title,date,time,private_for})=>({id,type,title,date,time,private:!!private_for}));
                const count=store.db.prepare('SELECT COUNT(*) n FROM shop_item i JOIN shop_list l ON i.list_id=l.id WHERE l.archived=0 AND i.done=0').get().n;
                return send(res,200,{events,count});
            }
            /* -- Inicio: gastos confirmados de esta semana (lunes a domingo) frente a la anterior -- */
            if(p==='/api/home/week'&&m==='GET'){
                const inicio = Date.parse(panamaToday()), dow = (new Date(inicio).getUTCDay()+6)%7;
                const at = d => new Date(inicio + d * 864e5).toISOString().slice(0, 10);
                const from=at(-dow),to=at(6-dow),prevFrom=at(-dow-7),prevTo=at(-dow-1);
                const total=(a,b)=>store.db.prepare("SELECT COALESCE(SUM(amount),0) t, COUNT(*) n FROM expense WHERE status='confirmed' AND date BETWEEN ? AND ?").get(a,b);
                const now_=total(from,to),prev=total(prevFrom,prevTo);
                const byCategory=store.db.prepare(`SELECT COALESCE(c.name,'Otros') name, c.color, ROUND(SUM(e.amount),2) total FROM expense e LEFT JOIN category c ON c.id=e.category_id
                    WHERE e.status='confirmed' AND e.date BETWEEN ? AND ? GROUP BY COALESCE(c.name,'Otros') ORDER BY total DESC`).all(from,to);
                const top=byCategory.slice(0,3),rest=byCategory.slice(3).reduce((s,c)=>s+c.total,0);
                if(rest>0)top.push({name:'Otros',color:null,total:round2(rest)});
                return send(res,200,{from,to,total:round2(now_.t),count:now_.n,previous:round2(prev.t),categories:top});
            }
            if(m!=='GET'&&p.startsWith('/api/network/'))cache.delete('dns');
            if(m!=='GET'&&p.startsWith('/api/devices'))cache.delete('devices');
            /* -- overview -- */
            if (p === '/api/summary' && m === 'GET') {
                const filterPerson=Number(url.searchParams.get('person'));
                const personal=store.people().some(x=>x.id===filterPerson&&x.scope==='member');
                const month = /^\d{4}-\d{2}$/.test(url.searchParams.get('month') || '') ? url.searchParams.get('month') : thisMonth();
                const soon = panamaToday(Date.now() + 14 * 86400e3);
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
            if (m === 'POST' && (p === '/api/bank/preview' || p === '/api/bank/import')) {
                const maxFile = 5 * 1024 * 1024, maxJson = 7 * 1024 * 1024; // El PDF viaja en base64.
                const tooBig = () => send(res, 413, { error: 'Elige un archivo de hasta 5 MB.' });
                if (Number(req.headers['content-length']) > maxJson) return tooBig();
                const body = await readJson(req, maxJson);
                const file = body?.name ?? body?.file ?? '';
                if (typeof file !== 'string' || file.length > 255) return send(res, 400, { error: 'Nombre de archivo no válido.' });
                const name = file.split(/[\\/]/).at(-1);
                const tooMany = () => send(res, 413, { error: 'Divide el estado en archivos de hasta 1.000 movimientos.' });
                if (p === '/api/bank/import') {
                    const movements = body?.movements;
                    if (!Array.isArray(movements) || !movements.length) return send(res, 400, { error: 'Marca al menos un gasto.' });
                    if (movements.length > 1000) return tooMany();
                    if (movements.some(item => typeof item?.description !== 'string' || typeof item.date !== 'string' ||
                        !Number.isFinite(item.amount) || typeof item.kind !== 'string' ||
                        (item.reference != null && typeof item.reference !== 'string') ||
                        (item.card != null && !/^\d{4}$/.test(item.card)))) {
                        return send(res, 400, { error: 'Hay movimientos no válidos. Vuelve a elegir el archivo.' });
                    }
                    return send(res, 200, importMissing(store, { movements, personId: who.personId, file: name }));
                }

                if (/\.xls[xmb]?$/i.test(name)) return send(res, 400, { error: 'Guárdalo como CSV' });
                const unreadable = () => send(res, 400, { error: 'No reconocí movimientos en este archivo.' });
                let text = body?.text;
                if (/\.pdf$/i.test(name)) {
                    const pdf = body.pdf;
                    if (typeof pdf !== 'string' || !/^[a-z\d+/]+={0,2}$/i.test(pdf) || text != null) return unreadable();
                    const bytes = Buffer.from(pdf, 'base64');
                    if (bytes.length > maxFile) return tooBig();
                    try { text = await pdfText(bytes); }
                    catch { return unreadable(); }
                } else if (!/\.(csv|txt)$/i.test(name) || body.pdf != null) {
                    return send(res, 400, { error: 'Elige un archivo CSV, TXT o PDF.' });
                }
                if (typeof text !== 'string' || !text.trim()) return unreadable();
                if (Buffer.byteLength(text) > maxFile) return tooBig();
                const { movements, warnings } = parseStatement({ name, text });
                if (!movements.length) return unreadable();
                if (movements.length > 1000) return tooMany();

                // Sin el límite de la lista de Gastos ni los datos adjuntos de los recibos.
                const { matched, missing } = conciliarGuardados(store, movements);
                const refunds = missing.filter(item => item.kind === 'refund');
                const ignored = movements.filter(item => item.kind === 'payment' || item.kind === 'interest');

                // La misma categoría que propone importMissing, sin crear borradores en la vista previa.
                const categories = store.categories();
                const fees = categories.find(c => c.name === KIND_CATEGORY.bank);
                const vendorKey = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
                    .replace(/[^\p{L}\d]+/gu, ' ').trim();
                const history = new Map();
                const confirmed = store.db.prepare(`SELECT vendor, category_id FROM expense
                    WHERE status = 'confirmed' AND vendor IS NOT NULL ORDER BY date DESC, id DESC`);
                for (const row of confirmed.iterate()) {
                    const key = vendorKey(row.vendor);
                    if (!history.has(key)) history.set(key, row.category_id);
                }
                const charges = missing.filter(item => item.kind === 'charge' || item.kind === 'fee').map(item => {
                    const category = item.kind === 'fee' ? fees : pickCategory({
                        description: item.description, categories, remembered: history.get(vendorKey(item.description)),
                    });
                    return { ...item, category: category?.name || 'Otros' };
                });
                // El lector de PDF puede incluir una línea del archivo en el aviso.
                const notices = warnings.map(warning => {
                    const line = warning.match(/^Línea \d+/)?.[0];
                    return line ? `${line}: revisa la fecha, el comercio y el monto.` : 'No se pudo leer una fila.';
                });
                return send(res, 200, { movements, matched, missing: charges, refunds, ignored, warnings: notices });
            }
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
                const got = await rereadDraft(d, { ask: consultarRecibo, categoryFor, by: ai.name });
                store.db.prepare('UPDATE expense SET date = ?, amount = ?, vendor = ?, category_id = ?, note = NULL, data = ?, updated = ? WHERE id = ?')
                    .run(got.date, got.amount, got.vendor, got.category_id, JSON.stringify(got.data), Date.now(), d.id);
                return send(res, 200, store.getExpense(d.id));
            }
            if (p === '/api/expenses/photo' && m === 'POST') {
                const b = await readJson(req, 9e6);
                if (!['image/jpeg', 'image/png', 'image/webp'].includes(b.type) || typeof b.data !== 'string') { throw Object.assign(new Error('Manda una foto JPG, PNG o WebP'), { code: 400 }); }
                const d = await readPhotoReceipt({ data: b.data, type: b.type }, { ask: consultarRecibo, categoryFor, by: ai.name });
                const id = store.addExpense({ ...d, source: 'photo', status: 'draft' });
                return send(res, 200, { ...store.getExpense(id), duplicate: store.possibleDuplicate(store.getExpense(id)) });
            }
            if (p === '/api/export.csv' && m === 'GET') {
                const cats = new Map(store.categories().map(c => [c.id, c.name]));
                const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
                const rows = store.expenses({ month: url.searchParams.get('month') || null }, { completo: true }).map(e => [e.date, e.amount, q(e.vendor), q(cats.get(e.category_id) || ''), q(e.note), e.source].join(','));
                res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="gastos.csv"', 'Cache-Control': 'no-store' });
                return res.end('﻿fecha,monto,comercio,categoria,nota,origen\n' + rows.join('\n'));
            }

            /* -- shopping lists -- */
            if (p === '/api/lists' && m === 'GET') { return send(res, 200, store.lists()); }
            if (p === '/api/lists' && m === 'POST') { return send(res, 200, { id: store.addList(await readJson(req)) }); }
            r = p.match(/^\/api\/lists\/(\d+)$/);
            if (r && m === 'PATCH') { store.updateList(r[1], await readJson(req)); return send(res, 200, { ok: true }); }
            if (r && m === 'DELETE') { store.deleteList(r[1]); return send(res, 200, { ok: true }); }
            // autocompletar con lo que ya se compró, y «te toca comprar» según cada cuánto se compra
            if (p === '/api/lists/sugerencias' && m === 'GET') { return send(res, 200, store.shopSuggestions({ q: String(url.searchParams.get('q') || '').slice(0, 60), listId: url.searchParams.get('list') || null })); }
            r = p.match(/^\/api\/lists\/(\d+)\/toca$/);
            if (r && m === 'GET') { return send(res, 200, store.shopDue({ listId: r[1] })); }
            r = p.match(/^\/api\/lists\/(\d+)\/items$/);
            if (r && m === 'POST') {
                const body = await readJson(req);
                // varias líneas pegadas a la vez: { items: [{ name, qty, price, section }, …] }, todas o ninguna
                if (Array.isArray(body?.items)) return send(res, 200, { ids: store.addItems(r[1], body.items.slice(0, 60)) });
                return send(res, 200, { id: store.addItem(r[1], body) });
            }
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

            /* -- llaves de los Atajos del iPhone: cada perfil ve y revoca las suyas -- */
            if (p==='/api/atajos/devices'&&m==='GET')return send(res,200,ingest.devices(who.admin?null:actor.id));   // el admin ve también las de la miembro, para poder revocarlas
            if (p==='/api/atajos/devices'&&m==='POST')return send(res,200,ingest.createDevice({profile:actor.id,name:String((await readJson(req)).name||'iPhone').slice(0,40)}));
            r=p.match(/^\/api\/atajos\/devices\/(\d+)$/);
            if (r&&m==='DELETE'){if(!ingest.revokeDevice({id:Number(r[1]),profile:actor.id,admin:who.admin}))throw new Error('Esa llave no existe');return send(res,200,{ok:true});}

            /* -- local financial assistant -- */
            if (p === '/api/assistant/status' && m === 'GET') { return send(res, 200, assistant ? await assistant.status() : { ok: false, detail: 'Asistente no disponible' }); }
            // Precarga el modelo al abrir el chat, salvo que la tarjeta gráfica esté ocupada (un juego, por ejemplo).
            if (p === '/api/assistant/warm' && m === 'POST') {
                if (!assistant?.activo?.() || !assistant?.precalentar) return send(res, 200, { ok: false });
                const gpu = sistema?.gpuOcupada ? await sistema.gpuOcupada().catch(() => null) : null;
                if (gpu?.ocupada) { void assistant.descargar(); return send(res, 200, { ok: false, ocupada: true }); }
                const status = await assistant.status();
                if (status.ok) void assistant.precalentar();
                return send(res, 200, { ok: !!status.ok, ocupada: false });
            }
            // Modo juego: automático (por uso de la tarjeta), siempre o nunca. Cambiarlo es solo del administrador.
            if (p === '/api/assistant/game-mode') {
                if (m === 'POST') {
                    if (!who.admin) return send(res, 403, { error: 'Solo el administrador puede cambiar esto.' });
                    const modo = String((await readJson(req)).modo || '');
                    if (!['auto', 'on', 'off'].includes(modo)) throw new Error('Modo no válido');
                    store.setSetting('asistente:modoJuego', modo);
                }
                if (m === 'GET' || m === 'POST') return send(res, 200, { modo: store.getSetting('asistente:modoJuego', 'auto'),
                    estado: sistema?.gpuOcupada ? await sistema.gpuOcupada().catch(() => null) : null });
            }
            if (p === '/api/assistant/start' && m === 'POST') { return send(res, 200, assistant ? await assistant.status({ start: true }) : { ok: false, detail: 'Asistente no disponible' }); }
            if (p === '/api/assistant/model' && m === 'POST') { if (!assistant) { throw new Error('Asistente no disponible'); } return send(res, 200, await assistant.configure((await readJson(req)).model)); }
            if (p === '/api/assistant/ask' && m === 'POST') {
                const body=await readJson(req), stop=new AbortController();
                // si el navegador corta la petición (botón Detener, cambio de pantalla), se detiene el modelo y queda en el historial
                res.once('close',()=>{if(!res.writableEnded)stop.abort()});
                const prefs=who.preferences||{};
                const reply=await router.ask({profile:actor.id,question:body.question,month:body.month||thisMonth(),mode:body.mode,module:String(body.module||'asistente'),
                    task:'chat',lang:'es',callMe:prefs.callMe||'',personId:who.personId,directExpenses:!!prefs.directExpenses,signal:stop.signal});
                if (reply?.action?.done && reply.action.type !== 'devices_undo') announce();
                if(stop.signal.aborted)return;
                return send(res,200,reply); }
            if (p === '/api/assistant/actions/pay-today' && m === 'POST') { return send(res, 200, store.payRecurringToday()); }
            if (p === '/api/assistant/actions/confirm' && m === 'POST') {
                const action=await readJson(req);
                const delCatalogo=await assistant?.acciones?.ejecutar(action,{perfil:actor?.id});
                if (delCatalogo?.ok === false && action.type === 'devices_undo') return errorEquipo(res, delCatalogo);
                if (delCatalogo) return send(res,200,delCatalogo);
                const aprendida = ids => assistant?.motor?.aprendizaje?.ejecutada(actor.id,action,ids);
                if (action.type==='pay_today') return send(res,200,store.payRecurringToday());
                if (action.type==='create_expense') {
                    const id=store.addExpense({...action.payload,source:'manual',status:'confirmed',source_key:null});
                    return send(res,200,{ok:true,id,message:'Gasto registrado'});
                }
                if (action.type==='create_expenses') {
                    // la tarjeta del chat, ya revisada: la persona la decide el servidor (quien habla), nunca el navegador
                    const items=(Array.isArray(action.items)?action.items:[]).slice(0,30);
                    if(!items.length)throw new Error('Marca al menos un gasto para guardar');
                    const categories=new Set(store.categories().map(item=>item.id));
                    const clean=items.map(item=>{
                        if(!item||typeof item!=='object')throw new Error('Uno de los gastos no es válido');
                        const amount=round2(Number(item.amount)), vendor=String(item.vendor||'').trim().slice(0,120);
                        if(!(amount>0)||amount>100000)throw new Error(`El monto de «${vendor||'un gasto'}» no es válido`);
                        if(!vendor)throw new Error('Escribe la descripción de cada gasto');
                        if(!isDay(item.date))throw new Error(`La fecha de «${vendor}» no es válida`);
                        return {date:item.date,amount,vendor,category_id:categories.has(Number(item.category_id))?Number(item.category_id):null,method:String(item.method||'').slice(0,40)||null};
                    });
                    const ids=[];
                    store.db.exec('BEGIN');
                    try{for(const item of clean)ids.push(store.addExpense({...item,person_id:who.personId||undefined,note:'Dictado al asistente',source:'assistant',status:'confirmed',source_key:null}));store.db.exec('COMMIT');}
                    catch(error){store.db.exec('ROLLBACK');throw error;}
                    const total=round2(clean.reduce((sum,item)=>sum+item.amount,0));
                    aprendida(ids);
                    return send(res,200,{ok:true,ids,message:clean.length===1?`Guardado: ${clean[0].vendor} por $${total.toFixed(2)}.`:`Guardados ${clean.length} gastos por $${total.toFixed(2)}.`});
                }
                if (action.type==='undo_expenses') {
                    // solo gastos dictados al asistente por este mismo perfil, durante el último día
                    const ids=(Array.isArray(action.ids)?action.ids:[]).slice(0,30).map(Number).filter(Number.isSafeInteger);
                    let removed=0;
                    for(const id of ids){
                        const row=store.getExpense(id);
                        if(!row||row.source!=='assistant'||(row.created_by&&row.created_by!==actor.id)||Date.now()-row.created>86400000)continue;
                        store.deleteExpense(id);removed++;
                    }
                    if(!removed)throw new Error('Esos gastos ya no se pueden deshacer desde aquí; edítalos en Gastos');
                    aprendida(ids);
                    return send(res,200,{ok:true,removed,message:removed===1?'Se deshizo el gasto.':`Se deshicieron ${removed} gastos.`});
                }
                if (action.type==='add_list_items') {
                    const list=store.lists().find(item=>item.id===Number(action.list_id));
                    if(!list)throw new Error('Esa lista ya no existe');
                    const names=(Array.isArray(action.items)?action.items:[]).map(name=>String(name||'').trim().slice(0,120)).filter(Boolean).slice(0,10);
                    if(!names.length)throw new Error('No hay nada para agregar');
                    store.addItems(list.id,names.map(name=>({name})));
                    aprendida();
                    return send(res,200,{ok:true,message:names.length===1?`Agregué ${names[0].toLowerCase()} a ${list.name}.`:`Agregué ${names.length} cosas a ${list.name}.`});
                }
                if (action.type==='complete_task') {
                    const task=store.openTasks().find(item=>item.id===Number(action.task_id));
                    if(!task)throw new Error('La tarea ya no está pendiente');
                    store.saveTask({...task,status:'done'});
                    return send(res,200,{ok:true,id:task.id,message:'Tarea completada'});
                }
                if (action.type==='device_action') {
                    if(!devices)throw new Error('Integración de dispositivos no disponible');
                    const resultado = await devices.act({entity_id:action.entity_id,action:action.device_action,value:action.value,confirmed:true});
                    if (resultado?.ok === false) return errorEquipo(res, resultado);
                    return send(res,200,{ok:true,message:'Acción enviada al dispositivo'});
                }
                throw new Error('La acción solicitada no está permitida');
            }

            /* -- Red y privacidad -- */
            if (p==='/api/network/casita.txt' && m==='GET') return protection.feed(res);
            if (p==='/api/network/content') {
                // La dirección pública de la lista sale de TAILSCALE_HOST: no se escribe en el código
                const feedUrl = env.TAILSCALE_HOST ? `https://${env.TAILSCALE_HOST}/api/network/casita.txt` : null;
                if (m==='GET') return send(res,200,{ ...protection.content(), feedUrl });
                if (m==='POST') return send(res,200,{ ...protection.save(await readJson(req)), feedUrl });
            }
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
            if (p === '/api/thinq/diagnostico' && m === 'GET') {
                if (!who.admin) return forbidden();
                if (!devices?.diagnostico) throw new Error('LG ThinQ no está disponible');
                return send(res, 200, await devices.diagnostico());
            }
            if (p === '/api/devices/alias' && m === 'PUT') {
                if (!who.admin) return forbidden();
                const { id, alias } = await readJson(req) || {};
                if (typeof id !== 'string' || !id.trim() || id.length > 200 || Object.hasOwn(Object.prototype, id))
                    return send(res, 400, { error:'Identificador de equipo no válido' });
                if (!Array.isArray(alias) || alias.length > 5 || alias.some(a => typeof a !== 'string' || !a.trim() || a.trim().length > 30))
                    return send(res, 400, { error:'Usa hasta cinco apodos de 1 a 30 caracteres cada uno' });
                const nombres = [...new Set(alias.map(a => a.trim()))];
                store.setSetting('equipos:alias', { ...store.getSetting('equipos:alias', {}), [id]: nombres });
                announce('equipos');
                return send(res, 200, { id, alias: nombres });
            }
            if (p === '/api/devices/overview' && m === 'GET' && devices) {
                const result = await overview(url.searchParams.get('mode'));
                const alias = store.getSetting('equipos:alias', {});
                return send(res, 200, { ...result, devices: result.devices.map(d => ({ ...d, alias: alias[d.id] || [] })) });
            }
            r = p.match(/^\/api\/devices\/([^/]+)\/power$/);
            if (r && m === 'GET' && devices) return send(res,200,await devices.tvStatus(decodeURIComponent(r[1])));
            if (p === '/api/devices' && m === 'GET') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.entities()); }
            if (p === '/api/devices/connect' && m === 'POST') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } return send(res, 200, await devices.connect(await readJson(req))); }
            if (p === '/api/devices' && m === 'DELETE') { if (!devices) { throw new Error('Integración de dispositivos no disponible'); } devices.disconnect(); return send(res, 200, { ok: true }); }
            if (p === '/api/devices/action' && m === 'POST') {
                if (!devices) throw new Error('Integración de dispositivos no disponible');
                const resultado = await devices.act(await readJson(req));
                return resultado?.ok === false ? errorEquipo(res, resultado) : send(res, 200, resultado);
            }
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
            if (res.destroyed) return;
            if (e.falloEquipo) return errorEquipo(res, {detalle:e.message});
            if (p === '/api/assistant/ask') {
                const code = [400,413].includes(e?.code) ? e.code : /^(Escribe|El mes)/.test(e?.message) ? 400 : 500;
                const message = code === 500 ? 'No pude completar la respuesta. Comprueba el resultado antes de repetir la orden.' : e.message;
                return send(res,code,{error:message,message});
            }
            if (e.code === 'interrupted') return;
            if (e instanceof ErrorVoz) return send(res, e.status, { error: e.message });
            const code = e.code === 413 || e.code === 400 ? e.code : /^(Type|Proveedor|Clave|Módulo|Fecha|Mes|Falta|Escribe|Elige|Ponle|Marca|El |La |Esa|Ese|Este|Conecta|Manda|Usuario|Demasiados|Inicia)/.test(e.message) ? 400 : 500;
            if (code === 500) { log.error?.(`${m} ${p}: ${e.stack || e.message}`); }
            return send(res, code, { error: e.message });
        }
    }
    return { prepararEquipos: () => devices?.overview && overview('snapshot').catch(() => log.error?.('Equipos · falló la carga inicial')), handle, syncGmail, gmailConfigured: () => !!gmailCfg(), interrumpirInvestigaciones: () => investigaciones.alArrancar(), cerrarVoz: () => {
        clearInterval(vigilancia);
        clearInterval(semanal);
        return voz?.cerrar?.();
    } };
}

export function anunciaCambio(ruta) {
    return !['/api/auth/', '/api/alexa/', '/api/spotify/'].some(prefijo => ruta.startsWith(prefijo))
        && !['/api/voz/transcribir', '/api/voz/decir', '/api/voz/preparar',
            '/api/assistant/warm', '/api/assistant/ask', '/api/assistant/feedback'].includes(ruta);
}
