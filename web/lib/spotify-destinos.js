import { api, post } from './api.svelte.js';

export async function destinosSpotify() {
    const { devices = [], echos = [], tvs = [], alexas = [], telefono = null } = await api('/api/spotify/targets');
    // Si ya aparece en Connect, preferir el control directo del aparato.
    return {
        devices, alexas, telefono,
        echos: echos.filter(e => !devices.some(d => d.name === e.name)),
        tvs: tvs.filter(tv => !devices.some(d => /tv/i.test(d.type) && d.name === tv.name))
    };
}

export const cuentaDestino = d => ({ deviceId: d.id, shared: !!d.shared, ...(d.owner != null ? { owner: d.owner } : {}) });
// para controlar lo que suena: con la cuenta del perfil que comparte el aparato, si es de otro
export const cuentaPista = pista => pista?.shared ? { shared: true, ...(pista.owner != null ? { owner: pista.owner } : {}) } : {};
// Pasar lo que suena a otro aparato. Spotify solo mueve la reproducción dentro de la misma cuenta: si el aparato es de
// la otra cuenta de la casa, se pone la misma canción con esa cuenta.
export function pasarA(pista, destino) {
    const cuenta = x => x?.shared && x.owner != null ? String(x.owner) : '';
    if (!pista?.uri || pista.serial || cuenta(pista) === cuenta(destino)) return ['transfer', cuentaDestino(destino)];
    return ['playlist', { uri: pista.uri, ...cuentaDestino(destino) }];
}
// Mover lo que suena a otro aparato. En la misma cuenta, Spotify la transfiere (conserva el segundo). Entre cuentas
// distintas, el servidor la pone en el destino en el segundo en que va (posMs: lo que se ve en pantalla), espera a que
// suene, la ajusta y recién entonces pausa donde sonaba.
export async function moverA(pista, destino, posMs = pista?.progressMs || 0) {
    const [accion, cuerpo] = pasarA(pista, destino);
    if (accion === 'transfer') return post('/api/spotify/transfer', cuerpo);
    if (pista?.serial || !/^spotify:track:/.test(pista?.uri || '')) return post('/api/spotify/playlist', cuerpo);
    const r = await post('/api/spotify/mover', { ...cuerpo, origen: cuentaPista(pista), positionMs: Math.max(0, Math.round(posMs || 0)) });
    // el Spotify del iPhone estaba dormido: se abre aquí (al volver se ofrece «Pasar la música a este iPhone») o llegó un aviso
    if (r?.via === 'abrir') { abrirSpotifyAqui(r.url); return r; }
    if (r?.via === 'aviso') return r;
    if (r && r.ok === false) throw new Error(r.mensaje || 'El aparato no empezó a sonar.');
    return r;
}
// «Ponerla otra vez»: el último aparato sigue disponible si está entre los destinos de ahora.
// Primero por id (aparato de Spotify), luego por serie (Echo vía Alexa) y al final por nombre.
export function buscarDestino(ultima, destinos) {
    if (!ultima || !destinos) return null;
    const norm = s => String(s || '').trim().toLowerCase();
    const nombre = norm(ultima.device);
    const { devices = [], echos = [], tvs = [] } = destinos;
    if (ultima.serial) {
        const echo = echos.find(e => e.serial === ultima.serial);
        if (echo) return { tipo: 'echo', destino: echo };
    }
    if (ultima.deviceId) {
        const d = devices.find(x => x.id === ultima.deviceId);
        if (d) return { tipo: 'spotify', destino: d };
    }
    if (!nombre) return null;
    const d = devices.find(x => norm(x.name) === nombre);
    if (d) return { tipo: 'spotify', destino: d };
    const echo = echos.find(x => norm(x.name) === nombre);
    if (echo) return { tipo: 'echo', destino: echo };
    const tv = tvs.find(x => norm(x.name) === nombre);
    return tv ? { tipo: 'tv', destino: tv } : null;
}

// «hace 5 min», «hace 2 h», «ayer», «hace 3 días»
export function hace(at, ahora = Date.now()) {
    const t = typeof at === 'number' ? at : Date.parse(at || '');
    if (!Number.isFinite(t)) return '';
    const min = Math.max(0, Math.round((ahora - t) / 60000));
    if (min < 1) return 'hace un momento';
    if (min < 60) return 'hace ' + min + ' min';
    const h = Math.round(min / 60);
    if (h < 24) return 'hace ' + h + (h === 1 ? ' hora' : ' h');
    const d = Math.round(h / 24);
    return d === 1 ? 'ayer' : 'hace ' + d + ' días';
}
// «Mi iPhone» cuando Spotify todavía no lo ve como aparato: entra como destino aparte (si ya aparece, viene en `devices`).
export const miIphoneAparte = destinos => !!destinos?.telefono && !destinos.telefono.enSpotify;
const PENDIENTE = 'casita.pasar-a-iphone';
// 1) lo pasa Spotify, 2) abre Spotify en este iPhone, 3) manda un aviso al teléfono del perfil. El servidor decide.
// pista y posMs: lo que suena y el segundo que se ve, para pasarla desde otra cuenta (la Echo) sin empezar de 0.
export async function pasarAMiIphone(pista = null, posMs = pista?.progressMs || 0) {
    const r = await post('/api/spotify/mi-iphone', pista?.uri && !pista.serial
        ? { uri: pista.uri, origen: cuentaPista(pista), positionMs: Math.max(0, Math.round(posMs || 0)) } : {});
    if (r.via === 'abrir') abrirSpotifyAqui(r.url);
    return r;
}
// Abre la app de Spotify en este teléfono (solo enlaces de open.spotify.com) y deja pendiente «Pasar la música a este iPhone».
export const enlaceSpotify = url => { try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'open.spotify.com' ? u.href : null; } catch { return null; } };
export function abrirSpotifyAqui(url) {
    const enlace = enlaceSpotify(url);
    if (!enlace) return;
    try { localStorage.setItem(PENDIENTE, String(Date.now())); } catch { /* sin almacenamiento: no se ofrece al volver */ }
    location.href = enlace;
}
// Al volver a Casita desde Spotify (menos de 15 min después) se ofrece «Pasar la música a este iPhone».
export function hayPasarPendiente() {
    try { return Date.now() - Number(localStorage.getItem(PENDIENTE) || 0) < 900000; } catch { return false; }
}
export function limpiarPasarPendiente() { try { localStorage.removeItem(PENDIENTE); } catch { /* nada */ } }
export const ponerEnTv =(tv, uri) => post('/api/spotify/tv', { entityId: tv.id, uri });
export const ponerEnEcho = (echo, item) => post('/api/alexa/music', {
    serial: echo.serial,
    phrase: item.kind === 'playlist' ? 'la lista ' + item.title : item.title + ' de ' + (item.artists?.[0] || '')
});
