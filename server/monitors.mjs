import { round2 } from './dinero.mjs';
// Vigilancia cada 5 minutos: espacio en disco, servicios caídos, pagos, recordatorios, agenda, respaldos y cuota de Codex.
// No decide nada por su cuenta: solo mide y avisa a quien activó ese tema. Reiniciar servicios lo hace Windows
// (npm run entretenimiento:recuperacion), porque Casita corre sin permisos de administrador.
import { statfsSync } from 'node:fs';
import { totalmem, freemem } from 'node:os';
import { panamaDay } from './briefing.mjs';

const GB = 1024 ** 3;
export const DISK_WARN = 30 * GB, DISK_STOP = 15 * GB;
const NAMES = { qbittorrent: 'qBittorrent', sonarr: 'Sonarr', radarr: 'Radarr', prowlarr: 'Prowlarr', bazarr: 'Bazarr', jellyfin: 'Jellyfin' };
const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const panamaHM = at => new Date(at - 5 * 3600000).toISOString().slice(11, 16);
const usd = n => '$' + (round2(Number(n))).toFixed(2);

export function createMonitors({ store, notifier, reminders, media = null, backups = null, aiTeam = null, drive = 'C:\\',
    now = Date.now, statfs = statfsSync, memory = () => ({ total: totalmem(), free: freemem() }), log = console }) {
    const state = { disk: null, services: {}, checkedAt: null };
    const fails = {};
    let ramAlta = 0;

    // El 14-dic Casita se apagó porque la laptop se quedó sin memoria. Con dos revisiones seguidas (10 min)
    // por encima del 90 % se avisa, como mucho una vez cada 6 horas.
    async function checkMemory() {
        const { total, free } = memory();
        if (!(total > 0)) return;
        const usado = Math.round(100 * (total - free) / total);
        ramAlta = usado >= 90 ? ramAlta + 1 : 0;
        if (ramAlta !== 2) return;
        await notifier.notify('servicios', { title: 'La laptop se está quedando sin memoria', urgent: true, tag: 'ram-alta', dedupeMs: 6 * 3600000, url: '/#servidor',
            body: `Está usando el ${usado} % de la RAM. Cierra lo que no uses (Codex, juegos, pestañas): si se llena, Casita puede apagarse unos minutos.` });
    }

    function disk() {
        try {
            const s = statfs(drive);
            const free = Number(s.bavail) * Number(s.bsize), total = Number(s.blocks) * Number(s.bsize);
            state.disk = { drive, free, total, low: free < DISK_WARN, stopped: free < DISK_STOP };
        } catch { state.disk = { drive, error: 'No se pudo medir el disco.' }; }
        return state.disk;
    }
    // la puerta de descargas pregunta esto antes de reanudar: si no se pudo medir, no frena nada
    const spaceOk = () => !state.disk || state.disk.free === undefined || state.disk.free >= DISK_STOP;

    async function checkDisk() {
        const d = disk();
        if (d.free === undefined || !d.low) return;
        const gb = Math.floor(d.free / GB);
        await notifier.notify('disco', { title: 'Queda poco espacio', tag: d.stopped ? 'disco-critico' : 'disco-bajo', dedupeMs: 24 * 3600000, urgent: d.stopped,
            body: d.stopped ? `Solo ${gb} GB libres en ${drive.slice(0, 2)}. Las descargas nuevas quedaron en pausa hasta liberar espacio.`
                : `Quedan ${gb} GB libres en ${drive.slice(0, 2)}. Cuando baje de 15 GB se pausan las descargas.`, url: '/#administrador' });
    }

    async function checkServices() {
        if (!media?.status) return;
        let all;
        try { all = await media.status(); } catch { return; }
        for (const [id, s] of Object.entries(all)) {
            if (!s?.configured) continue;
            const was = state.services[id];
            state.services[id] = { ok: !!s.ok, since: was?.ok === !!s.ok ? was.since : now() };
            if (s.ok) {
                if (fails[id] >= 2) await notifier.notify('servicios', { title: (NAMES[id] || id) + ' volvió', body: 'Responde otra vez con normalidad.', tag: 'ok-' + id + '-' + now(), dedupeMs: 1 });
                fails[id] = 0;
                continue;
            }
            fails[id] = (fails[id] || 0) + 1;
            // dos revisiones seguidas (unos 10 minutos) para no avisar por un reinicio de un momento
            if (fails[id] === 2) await notifier.notify('servicios', { title: (NAMES[id] || id) + ' no responde', urgent: true, url: '/#administrador',
                body: 'Lleva unos 10 minutos sin responder. Si sigue así, revísalo en Administrador.', tag: 'caido-' + id, dedupeMs: 6 * 3600000 });
        }
    }

    async function checkPayments(today, hm) {
        if (hm < '08:00') return;
        const tomorrow = addDays(today, 1);
        const rows = store.db.prepare('SELECT id, name, amount, next_due FROM recurring WHERE coalesce(active,1)=1 AND next_due IN (?,?)').all(today, tomorrow);
        for (const r of rows) {
            await notifier.notify('pagos', { title: r.next_due === today ? 'Vence hoy: ' + r.name : 'Vence mañana: ' + r.name,
                body: (r.amount ? usd(r.amount) + ' · ' : '') + 'Toca para marcarlo como pagado.', tag: 'pago-' + r.id + '-' + r.next_due + '-' + (r.next_due === today ? 'hoy' : 'manana'),
                dedupeMs: 3 * 86400000, url: '/#gastos' });
        }
    }

    async function checkReminders(today, hm) {
        if (hm < '08:00') return;
        for (const profile of ['owner', 'member']) {
            for (const r of reminders.due(profile, today).filter(r => r.notify && r.next_due === today)) {
                await notifier.notify('recordatorios', { profiles: [profile], title: r.title, body: r.note || 'Toca para marcarlo como hecho.',
                    tag: 'rec-' + r.id + '-' + r.next_due, dedupeMs: 3 * 86400000, url: '/#agenda' });
            }
        }
    }

    async function checkAgenda(today, hm) {
        if (hm < '07:00') return;
        for (const profile of ['owner', 'member']) {
            const events = await store.asProfile(profile, () => store.db.prepare(
                "SELECT title, time FROM calendar_event WHERE date=? AND (private_for IS NULL OR private_for=hub_profile()) ORDER BY coalesce(time,'99') LIMIT 5").all(today));
            if (!events.length) continue;
            await notifier.notify('agenda', { profiles: [profile], title: events.length === 1 ? 'Hoy en la agenda' : `Hoy: ${events.length} eventos`,
                body: events.map(e => (e.time ? e.time + ' ' : '') + e.title).join(' · ').slice(0, 180), tag: 'agenda-' + today, dedupeMs: 86400000, url: '/#agenda' });
        }
    }

    async function checkBackups() {
        const failed = backups?.status?.().failed;
        if (failed?.at) await notifier.notify('respaldos', { title: 'Falló un respaldo', body: failed.error || 'Revisa la sección Respaldos.', tag: 'respaldo-' + failed.at, dedupeMs: 30 * 86400000, url: '/#administrador' });
    }

    async function checkCodex() {
        if (!aiTeam?.snapshot) return;
        let snap;
        try { snap = await aiTeam.snapshot(); } catch { return; }
        const codex = (snap.agents || []).find(a => a.id === 'codex');
        const w = codex?.windows?.find(x => x.id === '5h' && !x.stale);
        if (!w) return;
        const left = Math.round(100 - w.usedPercent), mins = Math.round((w.resetsAt - now()) / 60000);
        if (left >= 50 && mins > 0 && mins <= 60) {
            await notifier.notify('codex', { title: `Codex tiene ${left} % sin usar`, body: `La ventana de 5 horas se reinicia en ${mins} minutos. Si hay una tarea lista, es buen momento.`,
                tag: 'codex-' + w.resetsAt, dedupeMs: 6 * 3600000, url: '/#equipo-ai' });
        }
    }

    let timer, running;
    async function tick() {
        const at = now(), today = panamaDay(at), hm = panamaHM(at);
        for (const step of [checkDisk, checkMemory, checkServices, () => checkPayments(today, hm), () => checkReminders(today, hm), () => checkAgenda(today, hm), checkBackups, checkCodex]) {
            try { await step(); } catch { log.error('Falló una revisión automática.'); }
        }
        state.checkedAt = at;
        return status();
    }
    const status = () => ({ disk: state.disk, services: state.services, checkedAt: state.checkedAt, thresholds: { warn: DISK_WARN, stop: DISK_STOP } });
    function start() {
        if (timer) return;
        disk();
        timer = setInterval(() => { running ??= tick().finally(() => { running = null; }); }, 5 * 60000).unref();
        setTimeout(() => { running ??= tick().finally(() => { running = null; }); }, 20000).unref();
    }
    return { start, tick, status, disk, spaceOk };
}
