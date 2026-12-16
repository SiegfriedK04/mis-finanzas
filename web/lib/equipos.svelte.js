// En Dispositivos y AlexaPanel, llama a cargarEquipos() o cargarAlexa() al montar.
// Lee equipos.overview, equipos.alexa y equipos.alexaDevices directamente.
// Después de una orden usa { force: true } para esperar la nueva lectura.
// La segunda vez que se abre la página, hidratarEquipos() pinta al instante la última copia (sessionStorage) y la
// lectura nueva llega por detrás. Solo equipos y aparatos: nunca datos financieros.
import { untrack } from 'svelte';
import { api, session, ui } from './api.svelte.js';
import { guardado, leerCopia } from './cache.svelte.js';

const initial = () => ({ overview: null, alexa: null, alexaDevices: [], updatedAt: 0, loading: false, error: null });
export const equipos = $state(initial());
const pending = new Map();
const used = new Set();
const EDAD_MAX = 6 * 3600000;

function aplicar(data) {
    Object.assign(equipos, data, { updatedAt: Math.max(equipos.updatedAt, data.updatedAt || 0) });
}

// Pinta lo último que se supo, si todavía no hay nada en memoria. Llámalo antes de leer equipos.overview/alexa.
export function hidratarEquipos() {
    if (!session.signedIn) return;
    for (const key of ['overview', 'alexa']) {
        if (untrack(() => equipos[key])) continue;
        const copia = leerCopia('equipos.' + key, { maxEdadMs: EDAD_MAX });
        if (copia?.valor?.[key]) aplicar(copia.valor);
    }
}

function cargar(key, mode, read) {
    used.add(key);
    const previous = pending.get(key);
    if (previous && previous.mode === mode) return previous.promise;
    hidratarEquipos();
    const request = { mode, loading: !untrack(() => equipos[key]) };
    pending.set(key, request);
    equipos.loading = [...pending.values()].some(r => r.loading);
    equipos.error = null;
    request.promise = guardado('equipos.' + key, read, {
        usarCopia: false, maxEdadMs: EDAD_MAX,
        alDatos: data => { if (pending.get(key) === request && data) aplicar(data); }
    }).catch(error => {
        if (pending.get(key) === request) equipos.error = error.message;
    }).finally(() => {
        if (pending.get(key) !== request) return;
        pending.delete(key);
        equipos.loading = [...pending.values()].some(r => r.loading);
    });
    return request.promise;
}

export async function cargarEquipos({ force = false, snapshot = false } = {}) {
    const mode = force ? 'force' : snapshot ? 'snapshot' : '';
    return cargar('overview', mode, async () => {
        const overview = await api('/api/devices/overview?mode=' + mode);
        return { overview, updatedAt: overview.updatedAt };
    });
}

export async function cargarAlexa({ force = false, snapshot = false } = {}) {
    const mode = force ? 'force' : snapshot ? 'snapshot' : '';
    return cargar('alexa', mode, async () => {
        const alexa = await api('/api/alexa/status?mode=' + mode);
        const list = alexa.connected ? await api('/api/alexa/devices?meta&mode=' + mode) : null;
        return { alexa, alexaDevices: list?.devices || [], updatedAt: Math.max(alexa.updatedAt, list?.updatedAt || 0) };
    });
}

$effect.root(() => {
    $effect(() => {
        if (!session.signedIn) {
            pending.clear();
            used.clear();
            Object.assign(equipos, initial());
            return;
        }
        if (!ui.topics?.equipos) return;
        untrack(() => {
            if (used.has('overview')) cargarEquipos({ snapshot: true });
            if (used.has('alexa')) cargarAlexa({ snapshot: true });
        });
    });
});
