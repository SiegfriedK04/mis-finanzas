// fetch with JSON both ways; an error answer becomes a thrown Error with the server's message (in Spanish)
export const session = $state({ signedIn: null, setup: false, user: null, provider: null, pending: null, blocked: false });
export const ui = $state({ toast: null, tab: 'resumen', refresh: 0, dirty: false, topics: { equipos: 0, musica: 0 } });

let toastTimer;
// action: { label: 'Deshacer', run } agrega un botón al aviso y le da más tiempo en pantalla.
export function toast(text, err = false, { action = null } = {}) {
    ui.toast = { text, err, action }; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast = null; }, action ? 7000 : err ? 6000 : 3500);
}
// anything that changes data asks the visible page to reload
export const changed = () => { ui.refresh++; };

// Tiempo máximo de espera por petición. Los flujos largos (TV, Spotify en la TV, voz, asistente, recibos, Gmail)
// esperan más que el resto; así un botón nunca queda colgado.
const MUY_LARGAS = /^\/api\/(assistant|asistente|voz|gmail|bank|sistema|backups|briefing|red\/velocidad|expenses\/photo|expenses\/[^/]+\/reread)(\/|\?|$)/;
const LARGAS = /^\/api\/(spotify|alexa|devices|webos|ai|network\/(check|connect)|media|notify\/test)(\/|\?|$)/;
const tiempoMax = path => MUY_LARGAS.test(path) ? 90000 : LARGAS.test(path) ? 45000 : 15000;

export async function api(path, { method = 'GET', body, signal } = {}) {
    let r;
    const limite = AbortSignal.timeout(tiempoMax(path));
    const senal = signal ? AbortSignal.any([signal, limite]) : limite;
    try { r = await fetch(path, { method, headers: { ...(session.signedIn && session.id ? {'X-Casita-Profile':session.id}:{}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: senal }); }
    catch (e) {
        if (limite.aborted && !signal?.aborted) throw new Error('La acción tardó demasiado; revisa el equipo');
        if (e instanceof TypeError) throw new Error('Sin conexión con Casita Hub. ¿Estás conectado a Tailscale?');
        throw e;
    }
    if (r.status === 401 && !path.startsWith('/api/auth')) { session.signedIn = false; throw new Error('Inicia sesión'); }
    let j;
    try { j = await r.json(); }
    catch (e) { if (limite.aborted && !signal?.aborted) throw new Error('La acción tardó demasiado; revisa el equipo'); j = null; }
    if (!r.ok) { throw new Error(j?.error || `Error ${r.status}`); }
    return j;
}
export const post = (path, body = {}, { signal } = {}) => api(path, { method: 'POST', body, signal });
export const patch = (path, body = {}) => api(path, { method: 'PATCH', body });
// The server protects every write by requiring JSON. DELETE has no data, but still sends an empty object so it is
// recognized as an action originating from this application.
export const del = (path) => api(path, { method: 'DELETE', body: {} });
