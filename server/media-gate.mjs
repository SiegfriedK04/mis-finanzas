import path from 'node:path';
import { mediaType, minimumVideo } from './media-guard.mjs';
import { runnableExtension } from './media-policy.mjs';

const managed = t => ['series', 'peliculas'].includes(t.category);
const stopped = t => /^(stopped|paused)/i.test(t.state);
const key = 'media:gate';
const waiting = 'en revisión';

// spaceOk: false cuando queda poco disco; onEvent avisa al importar o rechazar (para las notificaciones).
export const lowSpace = 'Pausada: queda poco espacio en el disco (menos de 15 GB)';
export function createMediaGate({ media, guard, store, now = Date.now, spaceOk = () => true, onEvent = () => {} }) {
    const qb = media.qbittorrent;
    const records = store.getSetting(key, {});
    let running, timer, libraryTimer, auditing, warning = '', libraryWarning = '';
    const status = () => ({ items: structuredClone(Object.values(records)), warning, libraryWarning });

    function save(t, state, reason, extra = {}) {
        const item = { hash: t.hash, title: t.name, category: t.category, added: t.added_on, state, reason, ...extra };
        const old = records[t.hash];
        if (old && JSON.stringify({ ...old, date: undefined }) === JSON.stringify(item)) return;
        const next = { ...item, date: new Date(now()).toISOString() };
        store.setSetting(key, { ...records, [t.hash]: next });
        records[t.hash] = next;
        if (['importado', 'rechazado'].includes(state) && old?.state !== state && !extra.deleting) {
            Promise.resolve().then(() => onEvent({ state, title: t.name, reason, category: t.category }))
                .catch(() => console.error('No se pudo avisar del cambio de estado de la descarga.'));
        }
    }

    async function reject(t, reason) {
        save(t, 'rechazado', reason, { deleting: true });
        await qb.remove(t.hash, { deleteFiles: true });
        save(t, 'rechazado', reason);
    }

    function confirm(t, command) {
        if (command.status === 'completed') save(t, 'importado', 'El servicio completó la importación');
        else if (['failed', 'aborted', 'cancelled', 'orphaned'].includes(command.status)) {
            save(t, 'aprobado', 'Falló la importación. Revisa el servicio.', { sent: true });
        } else if (Number.isSafeInteger(command.id)) {
            save(t, 'aprobado', 'Importación en curso', { sent: true, command: command.id });
        }
    }

    async function processTorrent(t, all, manual = false) {
        const { hash, category } = t;
        if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(hash)) throw Error();
        const arr = category === 'series' ? media.sonarr : media.radarr;
        const old = records[hash];
        const prev = old?.added === t.added_on && old?.category === category ? old : null;
        if (!guard) return save(t, waiting, 'Falta configurar las carpetas de seguridad');
        if (prev?.command) return;
        if (prev?.sent || (!prev?.deleting && ['rechazado', 'importado'].includes(prev?.state))) return;
        const complete = t.progress === 1;
        if (!complete && prev?.selected && !manual) return;
        if (!stopped(t)) {
            await qb.pause(hash);
            save(t, waiting, 'Esperando la detención de qBittorrent');
            return;
        }
        const files = await qb.files(hash);
        if (!files.length) return save(t, waiting, 'Esperando metadatos');
        // Una película o serie nunca trae un programa: si viene uno, el torrent entero es sospechoso.
        const runnable = files.find(f => runnableExtension.test(f.name));
        if (runnable) return reject(t, 'Trae un programa o script: ' + path.basename(runnable.name).slice(0, 80));
        const allowed = files.filter(f => mediaType(f.name));
        const videos = allowed.filter(f => mediaType(f.name) === 'video');
        const root = guard.downloadPath(t.content_path);
        // Nunca aislar una raíz compartida ni la carpeta de otra descarga.
        if (!root || all.some(other => {
            if (other.hash === hash) return false;
            const file = guard.downloadPath(other.content_path);
            if (!file) return false;
            const a = root.toLowerCase(), b = file.toLowerCase();
            return a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep);
        })) return save(t, waiting, 'Ruta compartida o fuera de descargas');
        if (prev?.deleting) return reject(t, prev.reason);
        if (!videos.length) return reject(t, 'Sin videos permitidos');
        if (!videos.some(f => f.size >= minimumVideo)) return reject(t, 'Video menor de 50 MB');
        const excluded = files.filter(f => !mediaType(f.name) && f.priority !== 0);
        if (excluded.length) {
            const ids = excluded.map(f => f.index ?? files.indexOf(f));
            if (!ids.every(i => Number.isSafeInteger(i) && i >= 0)) throw Error();
            await qb.exclude(hash, ids);
            // Confirmar la lista efectiva antes de iniciar. Una respuesta HTTP no basta.
            const fresh = await qb.files(hash);
            if (fresh.length !== files.length || fresh.some((f, i) => f.name !== files[i].name
                || (!mediaType(f.name) && f.priority !== 0))) return save(t, waiting, 'Esperando las exclusiones');
        }
        const selected = allowed.filter(f => f.priority !== 0);
        if (!selected.some(f => mediaType(f.name) === 'video' && f.size >= minimumVideo)) {
            return save(t, waiting, 'No se seleccionó un video válido');
        }
        const expected = selected.map(f => ({ path: path.resolve(t.save_path, f.name), size: f.size }));
        if (expected.some(f => !guard.downloadPath(f.path) || (f.path !== root && !f.path.startsWith(root + path.sep)))) {
            return save(t, waiting, 'Los archivos no pertenecen a la ruta del torrent');
        }
        if (!complete) {
            if (!spaceOk()) return save(t, waiting, lowSpace);
            await qb.resume(hash);
            return save(t, waiting, 'Descargando archivos permitidos', { selected: true });
        }
        if (!prev || prev.selected) save(t, waiting, 'Verificando archivos y analizando con Defender');
        const result = await guard.review(root, t.name, expected);
        if (result.moved === 'quarantine') return reject(t, result.reason);
        if (!result.ok) return save(t, waiting, result.reason);
        // Si se pierde la respuesta del POST no se puede reenviar a ciegas.
        save(t, 'aprobado', 'Envío sin confirmar. Revisa el servicio.', { sent: true });
        await confirm(t, await arr.importDownload(root, hash));
    }

    async function run(manualHash) {
        warning = '';
        const all = await qb.info();
        if (manualHash) {
            const t = all.find(x => x.hash.toLowerCase() === manualHash.toLowerCase());
            if (!t) throw new Error('Descarga desconocida.');
            if (!managed(t)) return qb.resume(manualHash);
            await processTorrent(t, all, true);
            return { ok: Boolean(records[t.hash]?.selected) };
        }
        // El cliente puede retirar la descarga antes de que termine el comando de importación.
        for (const item of Object.values(records).filter(item => item.command)) {
            try {
                const arr = item.category === 'series' ? media.sonarr : media.radarr;
                confirm({ ...item, name: item.title, added_on: item.added }, await arr.command(item.command));
            } catch { warning = 'No se pudo confirmar una importación.'; }
        }
        // con poco disco se detienen también las que ya bajaban; al liberar espacio se reanudan solas
        if (!spaceOk()) for (const t of all.filter(x => managed(x) && x.progress < 1 && !stopped(x) && records[x.hash]?.selected)) {
            try { await qb.pause(t.hash); save(t, waiting, lowSpace); } catch { /* se reintenta en el siguiente ciclo */ }
        }
        for (const t of all.filter(managed)) {
            try { await processTorrent(t, all); }
            catch {
                warning = 'No se pudo completar la revisión de una descarga.';
                const prev = records[t.hash];
                if (!prev?.sent && !prev?.deleting) save(t, waiting, warning);
            }
        }
    }

    function tick() {
        running ??= run().catch(() => {
            warning = 'No se pudo consultar qBittorrent. Descargas en espera.';
        }).finally(() => { running = null; });
        return running.then(status);
    }

    async function resume(hash) {
        while (running) await running;
        const action = run(hash);
        // El ciclo automático puede coincidir con la acción manual. Siempre recibe un estado.
        running = action.catch(() => {
            warning = 'No se pudo reanudar la descarga.';
        }).finally(() => { running = null; });
        return action;
    }

    async function sweep() {
        const { items } = await tick();
        return { items, library: items.filter(i => i.state === 'importado').length,
            quarantine: items.filter(i => i.state === 'rechazado').length,
            pending: items.filter(i => i.state === waiting).length };
    }

    function audit() {
        auditing ??= Promise.resolve().then(() => guard.auditLibrary()).then(() => { libraryWarning = ''; }).catch(() => {
            libraryWarning = 'No se pudo revisar toda la biblioteca.';
        }).finally(() => { auditing = null; });
        return auditing;
    }

    function start() {
        if (!guard || timer) return;
        const revisar = () => tick().catch(() => console.error('No se pudo actualizar el estado de las descargas.'));
        timer = setInterval(() => { if (!running) revisar(); }, 5000).unref();
        libraryTimer = setInterval(audit, 3600000).unref();
        revisar();
        void audit();
    }
    function stop() {
        clearInterval(timer);
        clearInterval(libraryTimer);
        timer = null;
    }
    return { start, stop, status, tick, resume, sweep };
}
