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

export const cuentaDestino = d => ({ deviceId: d.id, shared: !!d.shared });
export const ponerEnTv = (tv, uri) => post('/api/spotify/tv', { entityId: tv.id, uri });
export const ponerEnEcho = (echo, item) => post('/api/alexa/music', {
    serial: echo.serial,
    phrase: item.kind === 'playlist' ? 'la lista ' + item.title : item.title + ' de ' + (item.artists?.[0] || '')
});
