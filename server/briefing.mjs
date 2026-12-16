import { round2 } from './dinero.mjs';
import { panamaToday } from './fechas.mjs';
// Resumen de la mañana en la Echo Dot, distinto para cada perfil.
// Cada persona elige si lo quiere, a qué hora, en qué Echo y qué secciones; los montos van apagados por defecto
// porque la Echo se oye en toda la casa.

export const SECTIONS = [
    { id: 'agenda', label: 'Eventos de hoy', hint: 'Lo que tienes en la agenda para hoy (los privados solo en tu resumen).' },
    { id: 'recordatorios', label: 'Recordatorios del hogar', hint: 'Los que tocan hoy o están atrasados.' },
    { id: 'pagos', label: 'Pagos por vencer', hint: 'Pagos fijos que vencen hoy o mañana.' },
    { id: 'descargas', label: 'Descargas listas', hint: 'Lo que llegó a la biblioteca desde ayer.' },
    { id: 'estrenos', label: 'Estrenos de hoy', hint: 'Episodios o películas que salen hoy.' },
];

// Frases que cada perfil puede reescribir. Vacía = la frase de siempre (`base`). Variables: {saludo}, {nombre},
// {lista} (lo que toca decir) y {cantidad} («un evento», «3 eventos»).
export const TEXTS = [
    { id: 'intro', label: 'Saludo', base: '{saludo}, {nombre}.', vars: ['saludo', 'nombre'] },
    { id: 'agenda', label: 'Eventos de hoy', base: 'Hoy tienes {cantidad}: {lista}.', vars: ['cantidad', 'lista'] },
    { id: 'recordatorios', label: 'Recordatorios de hoy', base: 'Para hoy: {lista}.', vars: ['lista'] },
    { id: 'pagos', label: 'Pagos que vencen hoy', base: 'Hoy vence {lista}.', vars: ['lista'] },
    { id: 'descargas', label: 'Descargas listas', base: 'Ya está para ver: {lista}.', vars: ['lista'] },
    { id: 'estrenos', label: 'Estrenos de hoy', base: 'Hoy hay episodio nuevo de {lista}.', vars: ['lista'] },
    { id: 'outro', label: 'Despedida', base: '', vars: ['nombre'] },
];
const TEXT_MAX = 200;

export function defaultBriefing() {
    return { enabled: false, time: '07:00', days: [1, 2, 3, 4, 5], echo: null, announce: false, amounts: false, greeting: '',
        sections: { agenda: true, recordatorios: true, pagos: true, descargas: false, estrenos: false },
        texts: Object.fromEntries(TEXTS.map(t => [t.id, ''])) };
}

const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const panama = at => new Date(at - 5 * 3600000);
export { panamaToday as panamaDay };
const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const money = n => {
    const v = round2(Number(n));
    return Number.isInteger(v) ? v + ' dólares' : v.toFixed(2).replace('.', ' con ') + ' dólares';
};
const time12 = t => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    return 'a las ' + (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' de la mañana' : h < 19 ? ' de la tarde' : ' de la noche');
};
const listOf = items => items.length <= 1 ? items.join('') : items.slice(0, -1).join(', ') + ' y ' + items.at(-1);
// lo que se dice en voz alta no lleva emojis ni símbolos raros
const clean = s => String(s).replace(/[\p{Extended_Pictographic}‍️]/gu, '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim();
const say = s => clean(s).slice(0, 120);
// la frase propia o la de siempre, con sus variables; una variable desconocida se calla
const fill = (template, vars) => template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '').replace(/\s+([,.])/g, '$1').replace(/\s+/g, ' ').trim();

export function chunks(text, max = 240) {
    const out = []; let cur = '';
    for (const sentence of text.match(/[^.!?]+[.!?]*/g) || []) {
        const s = sentence.trim();
        if (!s) continue;
        if ((cur + ' ' + s).trim().length > max && cur) { out.push(cur); cur = ''; }
        cur = (cur + ' ' + s).trim();
        while (cur.length > max) { const cut = cur.lastIndexOf(' ', max); out.push(cur.slice(0, cut > 0 ? cut : max)); cur = cur.slice(cut > 0 ? cut + 1 : max); }
    }
    if (cur) out.push(cur);
    return out.slice(0, 6);
}

export function createBriefing({ store, reminders, alexa = null, gate = null, media = null, now = Date.now, log = console }) {
    const names = { owner: 'Gabriel', member: 'Stephany' };
    function settings(profile) {
        const saved = store.getSetting('briefing:' + profile, null) || {};
        const base = defaultBriefing();
        return { ...base, ...saved, sections: { ...base.sections, ...(saved.sections || {}) }, texts: { ...base.texts, ...(saved.texts || {}) } };
    }
    function save(profile, b = {}) {
        const next = settings(profile);
        if (typeof b.enabled === 'boolean') next.enabled = b.enabled;
        if (hhmm(b.time)) next.time = b.time;
        if (Array.isArray(b.days)) next.days = [...new Set(b.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
        if (b.echo === null || typeof b.echo === 'string') next.echo = b.echo ? b.echo.slice(0, 64) : null;
        for (const k of ['announce', 'amounts']) if (typeof b[k] === 'boolean') next[k] = b[k];
        if (typeof b.greeting === 'string') next.greeting = b.greeting.trim().slice(0, 40);
        for (const [id, on] of Object.entries(b.sections || {})) if (SECTIONS.some(s => s.id === id) && typeof on === 'boolean') next.sections[id] = on;
        for (const [id, text] of Object.entries(b.texts || {})) if (TEXTS.some(t => t.id === id) && typeof text === 'string') next.texts[id] = clean(text).slice(0, TEXT_MAX);
        if (next.enabled && !next.echo) throw new Error('Elige en qué Echo quieres oír el resumen.');
        store.setSetting('briefing:' + profile, next);
        return next;
    }

    async function compose(profile) {
        const s = settings(profile), at = now(), today = panamaToday(at), tomorrow = addDays(today, 1);
        const prefs = store.getSetting('profile:' + profile, {}) || {};
        const name = s.greeting || prefs.callMe || prefs.name || names[profile];
        const hour = panama(at).getUTCHours();
        const text = id => s.texts?.[id] || TEXTS.find(t => t.id === id).base;
        const saludo = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
        const parts = [fill(text('intro'), { saludo, nombre: say(name) })].filter(Boolean);
        const before = parts.length;
        const db = store.db;
        await store.asProfile(profile, async () => {
            if (s.sections.agenda) {
                const ev = db.prepare('SELECT title, time FROM calendar_event WHERE date=? AND (private_for IS NULL OR private_for=hub_profile()) ORDER BY coalesce(time,\'99\') LIMIT 6').all(today);
                parts.push(ev.length ? fill(text('agenda'), { cantidad: ev.length === 1 ? 'un evento' : ev.length + ' eventos', lista: listOf(ev.map(e => say(e.title) + (e.time ? ' ' + time12(e.time) : ''))) })
                    : 'No tienes eventos en la agenda hoy.');
            }
            if (s.sections.recordatorios) {
                const due = reminders.due(profile, today);
                const late = due.filter(r => r.next_due < today), now_ = due.filter(r => r.next_due === today);
                if (now_.length) parts.push(fill(text('recordatorios'), { lista: listOf(now_.map(r => say(r.title).toLowerCase())) }));
                if (late.length) parts.push('Atrasado: ' + listOf(late.map(r => say(r.title).toLowerCase())) + '.');
            }
            if (s.sections.pagos) {
                const pays = db.prepare('SELECT name, amount, next_due FROM recurring WHERE coalesce(active,1)=1 AND next_due<=? ORDER BY next_due LIMIT 6').all(tomorrow);
                const fmt = p => say(p.name) + (s.amounts && p.amount ? ' por ' + money(p.amount) : '');
                const late = pays.filter(p => p.next_due < today), td = pays.filter(p => p.next_due === today), tm = pays.filter(p => p.next_due === tomorrow);
                if (late.length) parts.push('Hay pagos atrasados: ' + listOf(late.map(fmt)) + '.');
                if (td.length) parts.push(fill(text('pagos'), { lista: listOf(td.map(fmt)) }));
                if (tm.length) parts.push('Mañana vence ' + listOf(tm.map(fmt)) + '.');
            }
        });
        if (s.sections.descargas && gate) {
            const since = at - 26 * 3600000;
            const ready = (gate.status().items || []).filter(i => i.state === 'importado' && Date.parse(i.date) >= since);
            if (ready.length) parts.push(fill(text('descargas'), { lista: listOf(ready.slice(0, 4).map(i => say(i.title.replace(/[._]/g, ' ').replace(/\s(19|20)\d\d.*$/, '')))) }));
        }
        if (s.sections.estrenos && media?.sonarr) {
            try {
                const eps = await media.sonarr.calendar({ from: today, to: tomorrow });
                const titles = [...new Set((eps || []).map(e => e.series?.title || e.title).filter(Boolean))].slice(0, 4);
                if (titles.length) parts.push(fill(text('estrenos'), { lista: listOf(titles.map(say)) }));
            } catch { /* sin Sonarr el resumen sigue */ }
        }
        if (parts.length === before) parts.push('No hay nada pendiente para hoy.');
        const outro = fill(text('outro'), { nombre: say(name) });
        if (outro) parts.push(outro);
        return parts.filter(Boolean).join(' ');
    }

    async function speak(profile) {
        const s = settings(profile);
        if (!alexa) throw new Error('Alexa no está disponible.');
        if (!s.echo) throw new Error('Elige en qué Echo quieres oír el resumen.');
        const text = await compose(profile);
        // la Echo acepta hasta 250 caracteres por mensaje: se dice en partes, cortando entre frases
        for (const [i, chunk] of chunks(text).entries()) await alexa.say(s.echo, chunk, s.announce && i === 0);
        return text;
    }

    // Un recorrido por minuto: cada perfil a su hora, una sola vez por día.
    let timer;
    async function tick() {
        const at = now(), day = panamaToday(at), hm = panama(at).toISOString().slice(11, 16), dow = panama(at).getUTCDay();
        for (const profile of ['owner', 'member']) {
            const s = settings(profile);
            if (!s.enabled || !s.echo || !s.days.includes(dow) || s.time > hm) continue;
            const key = 'briefing:last:' + profile;
            if (store.getSetting(key, null) === day) continue;
            // si la app estuvo apagada a esa hora, solo se recupera dentro de los siguientes 30 minutos
            const [h, m] = s.time.split(':').map(Number), [nh, nm] = hm.split(':').map(Number);
            store.setSetting(key, day);
            if (nh * 60 + nm - (h * 60 + m) > 30) continue;
            try { await speak(profile); } catch { log.error('No se pudo decir el resumen de la mañana.'); }
        }
    }
    function start() { if (!timer) timer = setInterval(() => tick().catch(() => log.error('No se pudo preparar el resumen de la mañana.')), 60000).unref(); }

    return { settings, save, compose, speak, tick, start, sections: SECTIONS, texts: TEXTS };
}
