import { api, post } from './api.svelte.js';

export async function destinosSpotify() {
    const { devices = [], echos = [], tvs = [], alexas = [] } = await api('/api/spotify/targets');
    // Si ya aparece en Connect, preferir el control directo del aparato.
    return {
        devices, alexas,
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
export const ponerEnTv = (tv, uri) => post('/api/spotify/tv', { entityId: tv.id, uri });
export const ponerEnEcho = (echo, item) => post('/api/alexa/music', {
    serial: echo.serial,
    phrase: item.kind === 'playlist' ? 'la lista ' + item.title : item.title + ' de ' + (item.artists?.[0] || '')
});
