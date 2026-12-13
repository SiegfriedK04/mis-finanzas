// Avisos al iPhone (Web Push) por perfil. Cada persona decide si los recibe y de qué temas.
// Las claves VAPID las crea la app y se guardan cifradas con APP_SECRET; nunca salen en una respuesta salvo la pública.
// El contenido viaja cifrado de extremo a extremo hasta el teléfono: el servicio de Apple no puede leerlo.
import * as webpush from 'web-push';
import { createHash } from 'node:crypto';
import { sealer } from './auth.mjs';

export const CATEGORIES = [
    { id: 'pagos', label: 'Pagos por vencer', hint: 'El día antes y el día que vence un pago fijo.' },
    { id: 'recordatorios', label: 'Recordatorios del hogar', hint: 'Filtro del aire, agua, vacunas… los que marques con aviso.' },
    { id: 'agenda', label: 'Eventos de la agenda', hint: 'Un aviso por la mañana con los eventos del día.' },
    { id: 'descargas', label: 'Descargas listas', hint: 'Cuando una película o un episodio ya está en la biblioteca.' },
    { id: 'acceso', label: 'Equipos nuevos', hint: 'Un teléfono o una PC pide entrar a Casita Hub y espera tu aprobación.', admin: true, defaultOn: true },
    { id: 'seguridad', label: 'Seguridad de descargas', hint: 'Algo fue a cuarentena o Defender no respondió.', admin: true },
    { id: 'servicios', label: 'Servicios caídos', hint: 'Sonarr, Radarr, Jellyfin, qBittorrent… dejaron de responder.', admin: true },
    { id: 'disco', label: 'Espacio en disco', hint: 'Quedan menos de 30 GB libres.', admin: true },
    { id: 'respaldos', label: 'Respaldos fallidos', hint: 'Un respaldo de la base no se pudo crear.', admin: true },
    { id: 'codex', label: 'Cuota de Codex sin usar', hint: 'Queda mucha cuota y se reinicia pronto.', admin: true },
];
const PROFILES = ['owner', 'member'];
const allowed = (profile, cat) => PROFILES.includes(profile) && cat && (!cat.admin || profile === 'owner');

// Todo apagado hasta que la persona lo active (salvo «Equipos nuevos», que es de seguridad): nada de avisos que no pidió.
export function defaultPrefs() {
    return { enabled: false, categories: Object.fromEntries(CATEGORIES.map(c => [c.id, !!c.defaultOn])), quiet: { enabled: true, from: '22:00', to: '07:00' } };
}

const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const panamaHHMM = at => new Date(at - 5 * 3600000).toISOString().slice(11, 16);
export function inQuiet(quiet, at) {
    if (!quiet?.enabled) return false;
    const now = panamaHHMM(at), { from, to } = quiet;
    return from <= to ? now >= from && now < to : now >= from || now < to;
}

export function createNotifier({ store, secret, subject = 'mailto:casita@localhost', now = Date.now, send = null, log = console }) {
    const cipher = secret ? sealer(secret) : null;
    const push = send || ((sub, payload, opts) => webpush.sendNotification(sub, payload, opts));

    function vapid() {
        if (!cipher) return null;
        const sealed = store.getSetting('push:vapid', null);
        if (sealed) { try { return JSON.parse(cipher.open(sealed)); } catch { /* clave cambiada: se crean otras */ } }
        const keys = webpush.generateVAPIDKeys();
        store.setSetting('push:vapid', cipher.seal(JSON.stringify(keys)));
        if (sealed) store.setSetting('push:subs', {});    // claves reemplazadas: las suscripciones viejas ya no sirven
        return keys;
    }
    const subsAll = () => {
        const sealed = store.getSetting('push:subs', {});
        const out = {};
        for (const p of PROFILES) { try { out[p] = sealed[p] && cipher ? JSON.parse(cipher.open(sealed[p])) : []; } catch { out[p] = []; } }
        return out;
    };
    const saveSubs = (profile, list) => {
        const sealed = store.getSetting('push:subs', {});
        store.setSetting('push:subs', { ...sealed, [profile]: cipher.seal(JSON.stringify(list.slice(-6))) });
    };

    function prefs(profile) {
        const saved = store.getSetting('notify:' + profile, null) || {};
        const base = defaultPrefs();
        return { ...base, ...saved, categories: { ...base.categories, ...(saved.categories || {}) }, quiet: { ...base.quiet, ...(saved.quiet || {}) } };
    }
    function setPrefs(profile, patch = {}) {
        const next = prefs(profile);
        if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
        for (const [id, on] of Object.entries(patch.categories || {})) {
            const cat = CATEGORIES.find(c => c.id === id);
            if (allowed(profile, cat) && typeof on === 'boolean') next.categories[id] = on;
        }
        if (patch.quiet) {
            const q = patch.quiet;
            if (typeof q.enabled === 'boolean') next.quiet.enabled = q.enabled;
            if (hhmm(q.from)) next.quiet.from = q.from;
            if (hhmm(q.to)) next.quiet.to = q.to;
        }
        store.setSetting('notify:' + profile, next);
        return view(profile);
    }

    function view(profile) {
        const subs = subsAll()[profile] || [];
        return {
            available: !!cipher, publicKey: vapid()?.publicKey || null, devices: subs.map(s => ({ id: s.id, label: s.label, created: s.created })),
            prefs: prefs(profile), categories: CATEGORIES.filter(c => allowed(profile, c)).map(({ id, label, hint }) => ({ id, label, hint })),
            recent: (store.getSetting('notify:log:' + profile, []) || []).slice(-15).reverse(),
        };
    }

    function subscribe(profile, sub, label = 'Equipo') {
        if (!cipher) throw new Error('Falta APP_SECRET para guardar el aviso.');
        const endpoint = String(sub?.endpoint || '');
        const { p256dh, auth } = sub?.keys || {};
        // solo servicios de avisos conocidos: Apple, Google, Mozilla y Microsoft
        if (!/^https:\/\/(?:[a-z0-9-]+\.)*(?:push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//i.test(endpoint)
            || typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 64) throw new Error('Suscripción no válida.');
        const id = createHash('sha256').update(endpoint).digest('hex').slice(0, 16);
        const list = (subsAll()[profile] || []).filter(s => s.id !== id);
        list.push({ id, endpoint, keys: { p256dh, auth }, label: String(label).slice(0, 40), created: now() });
        saveSubs(profile, list);
        return view(profile);
    }
    function unsubscribe(profile, id) {
        saveSubs(profile, (subsAll()[profile] || []).filter(s => s.id !== id));
        return view(profile);
    }

    // Un mismo aviso (tag) no se repite dentro de la ventana: un servicio caído no avisa cada 5 minutos.
    function seen(tag, windowMs) {
        const sent = store.getSetting('notify:sent', {});
        const at = now();
        if (sent[tag] && at - sent[tag] < windowMs) return true;
        const fresh = Object.fromEntries(Object.entries(sent).filter(([, t]) => at - t < 7 * 86400000));
        store.setSetting('notify:sent', { ...fresh, [tag]: at });
        return false;
    }

    async function deliver(profile, message) {
        const keys = vapid();
        const subs = subsAll()[profile] || [];
        const logKey = 'notify:log:' + profile;
        store.setSetting(logKey, [...(store.getSetting(logKey, []) || []), { title: message.title, body: message.body, category: message.category, at: now() }].slice(-30));
        if (!keys || !subs.length) return 0;
        const payload = JSON.stringify({ title: message.title, body: message.body, url: message.url || '/', tag: message.tag });
        let ok = 0; const gone = [];
        for (const s of subs) {
            try {
                await push({ endpoint: s.endpoint, keys: s.keys }, payload, { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 6 * 3600, urgency: message.urgent ? 'high' : 'normal' });
                ok++;
            } catch (error) {
                if ([404, 410].includes(error?.statusCode)) gone.push(s.id);   // el teléfono ya no usa esa suscripción
                else log.error('No se pudo enviar un aviso.');
            }
        }
        if (gone.length) saveSubs(profile, subs.filter(s => !gone.includes(s.id)));
        return ok;
    }

    // notify('pagos', { title, body, tag, url, profiles?, dedupeMs?, ignoreQuiet? })
    async function notify(category, message) {
        const cat = CATEGORIES.find(c => c.id === category);
        if (!cat) throw new Error('Tipo de aviso desconocido.');
        const targets = (message.profiles || PROFILES).filter(p => allowed(p, cat));
        let total = 0;
        for (const profile of targets) {
            const p = prefs(profile);
            if (!p.enabled || !p.categories[category]) continue;
            if (!message.ignoreQuiet && inQuiet(p.quiet, now())) continue;
            if (message.tag && seen(profile + ':' + message.tag, message.dedupeMs ?? 20 * 3600000)) continue;
            total += await deliver(profile, { ...message, category });
        }
        return total;
    }

    async function test(profile) {
        if (!(subsAll()[profile] || []).length) throw new Error('Este perfil todavía no activó los avisos en ningún teléfono.');
        const sent = await deliver(profile, { title: 'Casita Hub', body: 'Así se verán tus avisos. Puedes elegir de qué temas recibirlos.', category: 'prueba', tag: 'prueba-' + now() });
        if (!sent) throw new Error('El teléfono no aceptó el aviso. Vuelve a activarlos desde ese teléfono.');
        return view(profile);
    }

    return { view, setPrefs, subscribe, unsubscribe, notify, test, prefs };
}
