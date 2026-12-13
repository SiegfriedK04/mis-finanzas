// fetch with JSON both ways; an error answer becomes a thrown Error with the server's message (in Spanish)
export const session = $state({ signedIn: null, setup: false, user: null, provider: null, pending: null, blocked: false });
export const ui = $state({ toast: null, tab: 'resumen', refresh: 0, topics: { equipos: 0, musica: 0 } });

let toastTimer;
export function toast(text, err = false) { ui.toast = { text, err }; clearTimeout(toastTimer); toastTimer = setTimeout(() => { ui.toast = null; }, err ? 6000 : 3500); }
// anything that changes data asks the visible page to reload
export const changed = () => { ui.refresh++; };

export async function api(path, { method = 'GET', body, signal } = {}) {
    const r = await fetch(path, { method, headers: { ...(session.signedIn && session.id ? {'X-Casita-Profile':session.id}:{}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, signal });
    if (r.status === 401 && !path.startsWith('/api/auth')) { session.signedIn = false; throw new Error('Inicia sesión'); }
    const j = await r.json().catch(() => null);
    if (!r.ok) { throw new Error(j?.error || `Error ${r.status}`); }
    return j;
}
export const post = (path, body = {}, { signal } = {}) => api(path, { method: 'POST', body, signal });
export const patch = (path, body = {}) => api(path, { method: 'PATCH', body });
// The server protects every write by requiring JSON. DELETE has no data, but still sends an empty object so it is
// recognized as an action originating from this application.
export const del = (path) => api(path, { method: 'DELETE', body: {} });
