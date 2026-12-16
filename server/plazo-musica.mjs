import { AsyncLocalStorage } from 'node:async_hooks';

// Cada llamada tiene su propia señal, incluidos los reintentos internos de Spotify.
export const plazoMusica = new AsyncLocalStorage();
export class TiempoMusica extends Error {}

export async function limitar(servicio, operacion, segundos = 6) {
    const control = new AbortController();
    let reloj;
    try {
        const vencimiento = new Promise((_, rechazar) => {
            reloj = setTimeout(() => {
                const error = new TiempoMusica(servicio + ' no respondió en ' + segundos + ' segundos. Comprueba la reproducción antes de repetir la orden.');
                rechazar(error);
                control.abort(error);
            }, segundos * 1000);
        });
        return await Promise.race([plazoMusica.run(control.signal, operacion), vencimiento]);
    } finally { clearTimeout(reloj); }
}

export const ordenar = (servicio, operacion) => limitar(servicio, operacion, 15);
