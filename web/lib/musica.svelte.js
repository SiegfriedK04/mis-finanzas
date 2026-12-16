// Un solo sondeo de música para toda la app: Inicio, Resumen y Entretenimiento leen este almacén.
// - Se refresca cada ~25 s mientras haya alguien mirando, se pausa con la pestaña oculta y se adelanta con el aviso
//   en vivo «musica» (ui.topics.musica) o al volver a primer plano.
// - En una misma vuelta, cada ruta se pide una sola vez (now-playing, alexa/status, alexa/devices, now-playing por Echo).
// - La segunda apertura pinta al instante la última copia (sessionStorage; solo música, nunca datos financieros).
// - Pausa, siguiente y anterior cambian la pantalla al instante y luego se corrigen con la respuesta real.
import { untrack } from 'svelte';
import { api, post, session, ui, toast } from './api.svelte.js';
import { guardado } from './cache.svelte.js';
import { cuentaPista } from './spotify-destinos.js';
import { sonido } from '../components/InicioEntretenimiento.svelte';

const CADA_MS = 25000, CADA_MS_PANTALLA = 5000;
let cadaMs = CADA_MS;
const inicial = () => ({
    spotify: null,   // respuesta cruda de Spotify cuando hay canción (sonando o en pausa)
    actual: null,    // lo que se muestra como «sonando»: Spotify, o una Echo con Alexa
    ultima: null,    // lo último que sonó (para «Ponerla otra vez»)
    cuenta: null,    // estado de la cuenta de Spotify: { configured, connected }
    echos: [],       // Echo con su estado (solo si alguien las pidió)
    cargado: false, vieja: false, error: null, ocupado: false, leidoEn: 0
});
export const musica = $state(inicial());

let suscritos = 0, pidenEchos = 0, reloj = null, control = null, enVuelo = null, repetir = false;
let pausa = null;      // pausa pedida desde la app: solo así se conserva la tarjeta con el botón de reanudar
let esperado = null;   // { playing, title, hasta }: el reproductor puede tardar en reflejar una orden ya aceptada
let lecturaEn = 0, luego = null;

const aEcho = (d, info) => ({ ...d, state: !d.online ? 'Sin conexión' : info?.state === 'PLAYING' ? 'Reproduciendo' : 'En espera', volume: info?.volume });

// la canción que Spotify tiene (aunque esté en pausa) con la forma de «lo último que sonó»
const comoUltima = p => ({
    title: p.title, artists: p.artists, album: p.album, image: p.image, uri: p.uri,
    device: p.device?.name, deviceId: p.device?.id, deviceType: p.device?.type, owner: p.owner, serial: p.serial
});

async function leer(signal) {
    const memo = new Map();
    // cada ruta se pide una sola vez por vuelta aunque varias partes la necesiten
    const get = path => {
        if (signal.aborted) return Promise.resolve(null);
        if (!memo.has(path)) memo.set(path, api(path, { signal }).catch(() => null));
        return memo.get(path);
    };
    let falla = null;
    // `timestamp` viene con el reloj de la PC: se pasa al reloj de este aparato (si la PC va unos segundos atrasada,
    // la letra en el iPhone se adelantaba esos segundos)
    const enHoraLocal = p => { if (p?.timestamp && Number.isFinite(p.ahora)) p.timestamp += Date.now() - p.ahora; return p; };
    const pistaP = api('/api/spotify/now-playing', { signal }).then(enHoraLocal).catch(e => { if (!signal.aborted) falla = e; return null; });
    memo.set('/api/spotify/now-playing', pistaP);
    const echosP = pidenEchos ? (async () => {
        if (!(await get('/api/alexa/status'))?.connected) return [];
        const lista = await get('/api/alexa/devices');
        if (!Array.isArray(lista)) return [];
        return Promise.all(lista.map(async d => aEcho(d, d.online && d.serial ? await get('/api/alexa/now-playing?serial=' + encodeURIComponent(d.serial)) : null)));
    })() : Promise.resolve([]);
    const [actual, pista, cuenta, echos] = await Promise.all([
        sonido(get, pausa).catch(() => null), pistaP, get('/api/spotify/status'), echosP
    ]);
    if (signal.aborted) return null;
    const sinCuenta = cuenta && cuenta.connected === false;
    return {
        pista: pista?.title ? pista : null, actual, cuenta, echos,
        ultima: pista?.title ? comoUltima(pista) : (pista?.last ?? null),
        // sin cuenta conectada «no hay música» no es una falla
        error: falla && !sinCuenta ? (falla.message || 'No se pudo consultar la música.') : null
    };
}

function aplicar(datos, { copia }) {
    if (!datos) return;
    if (!copia) {
        // el reproductor aún no refleja la orden: se deja lo mostrado y se vuelve a preguntar enseguida
        if (esperado && Date.now() < esperado.hasta && datos.actual?.title === esperado.title && datos.actual.playing !== esperado.playing) {
            clearTimeout(luego); luego = setTimeout(refrescarMusica, 700);
            return;
        }
        esperado = null;
        if (!datos.actual || datos.actual.serial !== pausa?.serial || datos.actual.title !== pausa?.title) pausa = null;
    }
    musica.spotify = datos.pista;
    musica.actual = datos.actual;
    musica.ultima = datos.ultima ?? musica.ultima;
    musica.cuenta = datos.cuenta ?? musica.cuenta;
    if (!copia || !musica.echos.length) musica.echos = datos.echos ?? [];
    musica.error = datos.error;
    musica.cargado = true;
    musica.vieja = !!copia;
    musica.leidoEn = Date.now();
}

async function vuelta() {
    control = new AbortController();
    const { signal } = control;
    try {
        await guardado('musica.ahora', () => leer(signal), {
            maxEdadMs: 5 * 60000, usarCopia: !musica.cargado, guardarSi: v => !v.error,
            alDatos: (datos, info) => { if (!signal.aborted) aplicar(datos, info); }
        });
        lecturaEn = Date.now();
    } catch (error) {
        if (signal.aborted) return;
        // sin respuesta: no se deja la canción anterior como si siguiera sonando
        musica.spotify = null; musica.actual = null; musica.vieja = false;
        musica.error = error.message || 'No se pudo consultar la música.';
        musica.cargado = true;
    }
}

export function refrescarMusica() {
    // sin retorno por `document.hidden`: al volver del bloqueo del iPhone la pestaña aún puede figurar oculta unos ms
    if (!session.signedIn) return enVuelo ?? Promise.resolve();
    // si ya hay una lectura en camino pudo salir antes de una orden: se repite una vez al terminar
    if (enVuelo) { repetir = true; return enVuelo; }
    const mia = vuelta().finally(() => {
        if (enVuelo !== mia) return;
        enVuelo = null;
        if (repetir && suscritos) { repetir = false; refrescarMusica(); } else repetir = false;
    });
    enVuelo = mia;
    return mia;
}
// Spotify tarda un instante en reflejar «poner esta lista»: una segunda lectura corrige lo que quede viejo
export function refrescarLuego(ms = 1200) {
    refrescarMusica();
    clearTimeout(luego); luego = setTimeout(refrescarMusica, ms);
}

// Al volver a primer plano (desbloquear el iPhone, cambiar de pestaña o de app) se pregunta de inmediato.
const alVolver = () => { if (suscritos) refrescarMusica(); };
const alVisible = () => { if (!document.hidden) alVolver(); };
const alMostrar = () => alVolver();   // pageshow, también cuando la página vuelve del caché (persisted)
function programar() {
    clearInterval(reloj);
    reloj = setInterval(() => { if (!document.hidden) refrescarMusica(); }, cadaMs);
}
function arrancar() {
    document.addEventListener('visibilitychange', alVisible);
    addEventListener('pageshow', alMostrar);
    addEventListener('focus', alVolver);
    programar();
}
function parar() {
    document.removeEventListener('visibilitychange', alVisible);
    removeEventListener('pageshow', alMostrar);
    removeEventListener('focus', alVolver);
    clearInterval(reloj); clearTimeout(luego); reloj = null;
    control?.abort(); enVuelo = null; repetir = false;
}

// Con la pantalla completa de la canción abierta el sondeo baja a ~5 s (la letra y la barra lo piden).
// Devuelve la función que lo deja como estaba: `$effect(() => ritmoPantalla())`.
export function ritmoPantalla() {
    cadaMs = CADA_MS_PANTALLA;
    if (reloj) programar();
    return () => { cadaMs = CADA_MS; if (reloj) programar(); };
}

// Llama a la función que devuelve al desmontar: `$effect(() => suscribirMusica())`.
// echos: true si quien lee también necesita la lista de Echo (Resumen).
export function suscribirMusica({ echos = false } = {}) {
    suscritos++;
    if (echos) pidenEchos++;
    if (suscritos === 1) arrancar();
    // una lectura reciente de otro lector sirve; si no, se pide ya (y siempre si falta la lista de Echo)
    if (Date.now() - lecturaEn > 4000 || (echos && pidenEchos === 1)) refrescarMusica();
    let activo = true;
    return () => {
        if (!activo) return;
        activo = false;
        suscritos--;
        if (echos) pidenEchos--;
        if (!suscritos) parar();
    };
}

// Cambio inmediato: la pantalla se actualiza antes de que Spotify o Alexa contesten.
function optimista(action, pista) {
    const ahora = Date.now();
    const parecida = x => x && x.title === pista.title && (x.serial ?? null) === (pista.serial ?? null);
    const cambiar = x => {
        if (!parecida(x)) return x;
        if (action === 'pause' || action === 'play') {
            const avance = x.playing ? Math.min(x.durationMs || Infinity, (x.progressMs || 0) + ahora - musica.leidoEn) : (x.progressMs || 0);
            return { ...x, playing: action === 'play', progressMs: avance, timestamp: ahora };
        }
        return { ...x, playing: true, progressMs: 0, timestamp: ahora };
    };
    musica.spotify = cambiar(musica.spotify);
    musica.actual = cambiar(musica.actual);
    musica.leidoEn = ahora;
}

// pista: lo que suena (por defecto lo de la tarjeta); en Entretenimiento se pasa la respuesta cruda de Spotify.
export async function enviarMusica(action, pista = musica.actual) {
    if (musica.ocupado || !pista) return;
    const antes = { spotify: musica.spotify, actual: musica.actual, leidoEn: musica.leidoEn };
    musica.ocupado = true;
    optimista(action, pista);
    try {
        if (pista.serial) await post('/api/alexa/command', { serial: pista.serial, action });
        else {
            try { await post('/api/spotify/' + action, cuentaPista(pista)); }
            catch (error) {
                // la música acaba de cambiar de aparato (o de cuenta): se lee qué suena y se repite una vez sobre eso
                if (!/no aceptó la orden/.test(error.message || '')) throw error;
                await refrescarMusica();
                const ahora = musica.actual?.title === pista.title ? musica.actual : musica.spotify;
                if (!ahora || ahora.serial) throw error;
                await post('/api/spotify/' + action, cuentaPista(ahora));
                pista = ahora;
            }
        }
        pausa = action === 'pause' ? { serial: pista.serial ?? null, title: pista.title } : null;
        esperado = action === 'pause' || action === 'play'
            ? { playing: action === 'play', title: pista.title, hasta: Date.now() + 2500 } : null;
        // el botón se libera ya: la lectura de confirmación sigue por su cuenta
        refrescarMusica()?.catch?.(() => {});
        // siguiente y anterior: Spotify cambia de canción un instante después
        if (action === 'next' || action === 'previous') { clearTimeout(luego); luego = setTimeout(refrescarMusica, 900); }
    } catch (error) {
        Object.assign(musica, antes);
        toast(error.message, true);
    } finally {
        musica.ocupado = false;
    }
}

$effect.root(() => {
    $effect(() => {
        ui.topics.musica;
        if (!session.signedIn) {
            untrack(() => { Object.assign(musica, inicial()); pausa = null; esperado = null; lecturaEn = 0; });
            return;
        }
        untrack(() => { if (suscritos) refrescarMusica(); });
    });
});
