import { recordarPistas } from './asistente/entidades.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { plazoMusica } from './plazo-musica.mjs';
import { sealer } from './auth.mjs';

const accounts = 'https://accounts.spotify.com';
const api = 'https://api.spotify.com/v1';
const premium = 'Controlar la reproducción requiere Spotify Premium';
const reconnect = 'Vuelve a conectar Spotify.';
const random = () => randomBytes(32).toString('base64url');
export const HOME_TYPES = new Set(['tv', 'speaker', 'castaudio', 'castvideo', 'avr', 'stb', 'audiodongle', 'gameconsole']);
// aparatos de la casa: los que se pueden ver y usar desde otro perfil (no teléfonos, computadoras ni tabletas)
export const isHome = type => HOME_TYPES.has(String(type || '').trim().toLowerCase());
const device = d => ({ id: d.id, name: d.name, type: d.type, active: d.is_active, volume: d.volume_percent });
function caratula(item) {
    const imagenes = item.album?.images ?? item.images ?? [];
    return imagenes.filter(i => i.url && i.width > 200).sort((a,b) => a.width - b.width)[0]?.url
        ?? imagenes[0]?.url ?? null;
}
function track(item) {
    return { ...(item.popularity != null && { popularity: item.popularity }), title: item.name, uri: item.uri, artists: item.artists?.map(a => a.name) ?? [], album: item.album?.name ?? null,
        image: caratula(item), durationMs: item.duration_ms };
}

const noActive = 'Activa Spotify en un dispositivo primero.';
const esPista = uri => typeof uri === 'string' && /^spotify:track:[a-zA-Z0-9]+$/.test(uri);
const posicion = n => Number.isSafeInteger(n) && n >= 0;
const espera = () => Object.assign(new Error('Spotify pide esperar antes de volver a intentarlo.'), { httpStatus: 429 });
function mezclar(lista) {
    for (let i = lista.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [lista[i], lista[j]] = [lista[j], lista[i]];
    }
    return lista;
}
// «A continuación» limpia: sin la canción actual al inicio ni repetidas seguidas (Spotify repite la actual en «repetir canción» o sin contexto).
export function limpiarCola(cola, actualUri) {
    const salida = [];
    let inicio = true;
    for (const item of cola || []) {
        if (inicio && item.uri === actualUri) continue;
        inicio = false;
        if (salida.at(-1)?.uri === item.uri) continue;
        salida.push(item);
    }
    return salida;
}
const TRES_HORAS = 3 * 60 * 60 * 1000;
export function createSpotify({ store, secret, env = process.env, fetchImpl = fetch, now = Date.now, wait = ms => new Promise(done => setTimeout(done, ms)) }) {
    const cipher = sealer(secret), lyricCache = new Map();
    const client_id = env.SPOTIFY_CLIENT_ID;
    const redirect_uri = env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:4300/api/spotify/callback';
    const states = new Map(), refreshing = new Map(), generations = new Map();
    const ultimasGuardadas = new Map();
    const bloqueos = new Map(), aparatos = new Map(), ultimas = new Map();
    function key(profile) {
        if (!(typeof profile === 'string' && profile.trim()) && !Number.isSafeInteger(profile)) {
            throw new Error('Falta el perfil de Spotify.');
        }
        return 'spotify:' + profile;
    }
    function read(id) {
        try {
            const box = store.getSetting(id, null);
            if (!box) return null;
            if (!secret || box.plain !== undefined) throw new Error();
            const session = JSON.parse(cipher.open(box));
            if (session.id !== id) throw new Error();
            return session;
        } catch { throw new Error(reconnect); }
    }
    function save(id, session, generation) {
        if (generations.get(id) !== generation) throw new Error(reconnect);
        try { store.setSetting(id, session ? cipher.seal(JSON.stringify(session)) : null); }
        catch { throw new Error('No se pudo guardar la conexión de Spotify.'); }
    }
    const rachas = new Map(), recientes = new Map();
    function invalidate(id) {
        rachas.delete(id);
        recientes.delete(id);
        bloqueos.delete(id);
        ultimas.delete(id);
        aparatos.delete(id);
        ultimasGuardadas.delete(id);
        generations.set(id, Symbol());
        refreshing.delete(id);
        for (const [state, pending] of states) if (pending.id === id) states.delete(state);
    }
    function authUrl(profile) {
        const id = key(profile);
        if (!client_id || !String(secret || '').trim()) throw new Error('Configura Spotify y el cifrado antes de conectar.');
        if (!/^https:\/\/|^http:\/\/(127\.0\.0\.1|\[::1\])(:\d+)?\//i.test(redirect_uri)) throw new Error('Dirección de retorno inválida.');
        for (const [state, pending] of states) if (pending.until <= now()) states.delete(state);
        const state = random(), verifier = random();
        states.set(state, { id, verifier, until: now() + 600000 });
        return accounts + '/authorize?' + new URLSearchParams({
            client_id, redirect_uri, response_type: 'code', state, code_challenge_method: 'S256',
            code_challenge: createHash('sha256').update(verifier).digest('base64url'),
            scope: 'user-read-private user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private',
            show_dialog: true,
        });
    }

    async function request(url, options, control = false, id) {
        try { return await intento(url, options, control, id); }
        catch (error) {
            const sinEnviar = ['ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT'].includes(error.name);
            const transitorio = sinEnviar || error.httpStatus >= 500 || ['ECONNRESET','ETIMEDOUT','EPIPE','TimeoutError','UND_ERR_SOCKET','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT'].includes(error.name);
            if (!transitorio || (options.method === 'POST' && !sinEnviar) || options.signal?.aborted) throw error;
            await wait(300);
            options.signal?.throwIfAborted();
            return intento(url, options, control, id);
        }
    }
    async function intento(url, options, control, id) {
        if (bloqueos.get(id) > now()) throw espera();
        let status, razon = "";
        try {
            const response = await fetchImpl(url, { ...options, redirect: 'error', signal: options.signal ?? AbortSignal.timeout(8000) });
            if (control && id) recientes.delete(id);   // una orden cambia lo que suena: la próxima lectura es nueva
            if (response.ok) return response.status === 204 || control ? null : await response.json();
            status = response.status;
            // Spotify dice por qué rechaza un 403: solo PREMIUM_REQUIRED es falta de Premium (otros: aparato que cambió, restricción)
            if (status === 403) razon = await response.json().then(j => String(j?.error?.reason || ''), () => '').catch(() => '');
            if (status === 429 && id) {
                const valor = response.headers?.get('Retry-After');
                const hasta = valor && /^\d+$/.test(valor) ? now() + Number(valor) * 1000 : Date.parse(valor) || now() + 30000;
                bloqueos.set(id, Math.max(bloqueos.get(id) || 0, hasta));
            }
        } catch (error) {
            // No propagar el mensaje original, que podría incluir credenciales.
            const causa = error?.cause;
            const codigo = causa?.code || causa?.errors?.[0]?.code || error?.code;
            const detalle = causa?.message || error?.message;
            const name = ['TimeoutError','SyntaxError','AbortError'].includes(error?.name) ? error.name
                : /^(?:E[A-Z0-9_]{2,30}|UND_ERR_[A-Z_]{1,40})$/.test(codigo) ? codigo
                : /redirect/i.test(detalle) ? 'redirect' : /socket|ECONNRESET/i.test(detalle) ? 'UND_ERR_SOCKET' : /timeout|timed out/i.test(detalle) ? 'TimeoutError' : 'NetworkError';
            throw Object.assign(new Error('No pude conectar con Spotify. Revisa la red.'), { name });
        }
        if (status === 401) return unauthorized;
        if (status === 429) throw espera();
        const mensaje = control && status === 403 ? (razon === 'PREMIUM_REQUIRED' ? premium : 'Spotify no aceptó la orden en ese aparato ahora; puede que la música acabe de cambiar de aparato. Intenta de nuevo.') : status===404 ? noActive : status===403 ? 'Spotify denegó el acceso.' : 'Spotify respondió con el error '+status+'.';
        throw Object.assign(new Error(mensaje), { httpStatus: status });
    }
    const unauthorized = Symbol();
    async function exchange(fields, previous, id) {
        const data = await request(accounts + '/api/token', { method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id, ...fields }) }, false, id);
        const refresh = data?.refresh_token || previous;
        if (data === unauthorized) throw Object.assign(new Error(reconnect), { httpStatus: 401 });
        if (!data?.access_token || !refresh || !(data.expires_in > 0)) throw new Error(reconnect);
        return { access: data.access_token, refresh, expires: now() + data.expires_in * 1000 };
    }
    // Spotify solo deja controlar aparatos de la misma cuenta. Cada perfil puede compartir sus aparatos de la casa
    // (TV, Alexa, bocinas): los demás perfiles los usan a través de esa conexión. Lo decide cada dueño, y los aparatos
    // personales (teléfono, computadora, tableta, carro) nunca se muestran a otro perfil.
    const SHARED = 'spotify:shared';
    function sharers() {
        const box = store.getSetting(SHARED, null);
        const list = Array.isArray(box?.profiles) ? box.profiles : box?.profile != null ? [box.profile] : [];
        return [...new Set(list.map(String))];
    }
    function connected(profile) { try { return !!read(key(profile)); } catch { return false; } }
    // perfiles que comparten y siguen conectados, sin contar a `except`
    function sharedProfiles(except) {
        return sharers().filter(p => (except == null || p !== String(except)) && connected(p));
    }
    const sharedProfile = except => sharedProfiles(except)[0] ?? null;
    function status(profile) {
        const session = read(key(profile)), houseShared = sharedProfiles(profile).length > 0;
        return session ? { connected: true, premium: session.premium, user: session.user, sharing: sharers().includes(String(profile)), houseShared }
            : { connected: false, houseShared };
    }
    function share(profile, on) {
        const id = key(profile);
        if (on && !read(id)) throw new Error('Conecta tu Spotify antes de compartir tus aparatos.');
        const list = sharers().filter(p => p !== String(profile));
        store.setSetting(SHARED, { profiles: on ? [...list, String(profile)] : list });
        return status(profile);
    }
    async function finish({ code, state }) {
        const pending = states.get(state);
        states.delete(state);
        if (!pending || pending.until <= now() || !code) throw new Error('Autorización de Spotify inválida o vencida.');
        const { id, verifier } = pending;
        invalidate(id);
        const generation = generations.get(id);
        const tokens = await exchange({ grant_type: 'authorization_code', redirect_uri, code, code_verifier: verifier });
        const me = await request(api + '/me', { headers: { Authorization: 'Bearer ' + tokens.access } });
        if (!me || me === unauthorized) throw new Error(reconnect);
        const info = { user: me.display_name || me.id, premium: me.product ? me.product === 'premium' : undefined };
        save(id, { ...tokens, ...info, id }, generation);
        return { connected: true, ...info };
    }

    function renew(id, session) {
        const current = read(id);
        if (!current) throw new Error(reconnect);
        if (current.access !== session.access) return current;
        if (!refreshing.has(id)) {
            const generation = generations.get(id);
            const promise = exchange({ grant_type: 'refresh_token', refresh_token: current.refresh }, current.refresh, id)
                .then(tokens => {
                    const updated = { ...current, ...tokens };
                    save(id, updated, generation);
                    return updated;
                }).finally(() => { if (refreshing.get(id) === promise) refreshing.delete(id); });
            refreshing.set(id, promise);
        }
        return refreshing.get(id);
    }

    async function call(profile, path, method = 'GET', body, signal) {
        const plazo = plazoMusica.getStore();
        plazo?.throwIfAborted();
        if (plazo) signal = signal ? AbortSignal.any([signal, plazo]) : plazo;
        const id = key(profile), control = method !== 'GET';
        let session = read(id);
        if (!session) throw new Error(reconnect);
        if (control && session.premium === false) throw new Error(premium);
        if (session.expires <= now() + 30000) session = await renew(id, session);
        const send = () => {
            signal?.throwIfAborted();
            return request(api + path, { method, headers: {
                Authorization: 'Bearer ' + session.access, 'Content-Type': 'application/json',
            }, body: JSON.stringify(body), signal }, control, id);
        };
        let data = await send();
        if (data === unauthorized) {
            session = await renew(id, session);
            data = await send();
        }
        if (data === unauthorized) throw Object.assign(new Error(reconnect), { httpStatus: 401 });
        return control ? { ok: true } : data;
    }

    const player = '/me/player';
    // Una Echo o una TV en reposo fallan la primera orden: responden 404 o Spotify la acepta y el aparato no arranca.
    // Se despierta pasándole la reproducción, se espera un poco más cada vez y se confirma que el aparato la tomó.
    const despertar = (profile, deviceId) => call(profile, player, 'PUT', { device_ids: [deviceId], play: false }).catch(() => null);
    async function tomo(profile, deviceId) {
        for (let i = 0; i < 4; i++) {
            if (i) await wait(750);
            plazoMusica.getStore()?.throwIfAborted();
            const estado = await call(profile, player).catch(() => null);
            if (estado?.device?.id === deviceId) return true;
        }
        return false;
    }
    async function conAparato(profile, deviceId, orden, intentos = 3) {
        if (!deviceId) return orden();
        for (let intento = 1; ; intento++) {
            try {
                await orden();
                if (await tomo(profile, deviceId)) return { ok: true };
                if (intento >= intentos) throw new Error('El aparato no respondió. Si es una Echo, revisa que esté conectada e inténtalo otra vez.');
                console.log('Música · el aparato no tomó la orden; se despierta y se reintenta (' + intento + ')');
            } catch (error) {
                // en reposo (404) o despertando (Spotify responde 500/502/503 mientras el teléfono vuelve): se despierta y se reintenta
                const despertando = [500, 502, 503].includes(error.httpStatus);
                if ((error.message !== noActive && !despertando) || intento >= intentos) throw error;
                console.log('Música · aparato ' + (despertando ? 'despertando (' + error.httpStatus + ')' : 'en reposo (404)') + '; se despierta y se reintenta (' + intento + ')');
            }
            plazoMusica.getStore()?.throwIfAborted();
            await despertar(profile, deviceId);
            await wait(1500 * intento);
        }
    }
    // «Lo que suena»: una sola consulta por perfil cada 5 s, aunque lo pidan el sondeo, la pantalla y el asistente a la vez.
    function nowPlaying(profile, informar = () => {}, fresco = false) {
        const id = key(profile), hit = recientes.get(id);
        if (rachas.get(id)?.hasta > now() || bloqueos.get(id) > now()) return leerNowPlaying(profile, informar, fresco);
        if (!fresco && hit && now() - hit.at < 5000) return hit.promise;
        const promise = leerNowPlaying(profile, informar, fresco), entrada = { at: now(), promise };
        recientes.set(id, entrada);
        promise.catch(() => { if (recientes.get(id) === entrada) recientes.delete(id); });
        return promise;
    }
    async function leerNowPlaying(profile, informar = () => {}, fresco = false) {
        const id = key(profile), generation = generations.get(id);
        const anterior = () => ultimas.get(id) ? { ...ultimas.get(id), stale:true } : null;
        if (rachas.get(id)?.hasta > now()) return anterior();
        if (bloqueos.get(id) > now()) return fresco ? null : ultimas.get(id) ?? null;
        const controller = new AbortController();
        let timer;
        try {
            const estado = call(profile, player);
            const cola = Promise.race([
                call(profile, player + '/queue', 'GET', undefined, controller.signal).then(data => (data?.queue || []).filter(esCancion)
                    .map(item => {
                        const { title, artists, image, uri } = track(item);
                        return { title, artists, image, uri };
                    })).catch(error => {
                        if (error.httpStatus === 429) informar(error);
                        return [];
                    }),
                new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve([]); }, 1500); }),
            ]);
            const data = await estado, timestamp = now();
            const song = data?.item ? { ...track(data.item), playing: data.is_playing, progressMs: data.progress_ms,
                device: data.device ? device(data.device) : null, timestamp,
                repeat: data.repeat_state ?? 'off', shuffle: !!data.shuffle_state,
                context: data.context ? { uri: data.context.uri, type: data.context.type } : null,
                queue: limpiarCola(await cola, data.item.uri).slice(0, 10) } : null;
            if (generations.get(id) === generation) {
                rachas.delete(id);
                if (data?.device?.id) aparatos.set(id, data.device.id);
                ultimas.set(id, song);
                if (song?.playing && ultimasGuardadas.get(id)!==song.uri) {
                    recordarPistas(store,profile,[song],true);
                    ultimasGuardadas.set(id,song.uri);
                }
            }
            return song;
        } catch (error) {
            if (error.httpStatus !== 429) {
                if (generations.get(id) !== generation) return null;
                const motivo = error.httpStatus || error.name;
                const anteriorFallo = rachas.get(id)?.motivo === motivo ? rachas.get(id) : null;
                const espera = anteriorFallo ? Math.min(300000, anteriorFallo.espera * 2 || 30000) : 0;
                rachas.set(id, { motivo, espera, hasta:now()+espera });
                if (!anteriorFallo && !ultimas.get(id)) throw error;
                if (!anteriorFallo) informar(error);
                return anterior();
            }
            informar(error);
            return fresco ? null : ultimas.get(id) ?? null;
        } finally {
            clearTimeout(timer);
            controller.abort();
        }
    }
    async function searchArtists(profile, term) {
        const data = await call(profile, '/search?' + new URLSearchParams({ q:term, type:'artist', limit:5 }));
        return (data.artists?.items || []).filter(a=>a?.name).map(({name})=>({name}));
    }
    async function search(profile, term) {
        const data = await call(profile, '/search?' + new URLSearchParams({ q: term, type: 'track,playlist', limit: 10 }));
        return { tracks: (data.tracks?.items || []).filter(Boolean).map(track),
            playlists: (data.playlists?.items || []).filter(Boolean).map(p => ({ title: p.name, uri: p.uri, image: p.images?.[0]?.url })) };
    }
    const esCancion = item => esPista(item?.uri) && (!item.type || item.type === 'track');
    async function pagina(profile, uri, offset) {
        const id = typeof uri === 'string' && /^spotify:playlist:([a-zA-Z0-9]+)$/.exec(uri)?.[1];
        if (!id || !posicion(offset)) throw new Error('Lista o posición de Spotify inválida.');
        const base = '/playlists/' + id;
        const pedir = campo => call(profile, base + '/' + campo + '?limit=50&offset=' + offset);
        let data;
        try { data = await pedir('items'); }
        catch (error) {
            if (![403, 404].includes(error.httpStatus)) throw error;
            data = await pedir('tracks');
        }
        // El desplazamiento cuenta también los episodios y las canciones retiradas.
        const items = data.items || [], siguiente = offset + items.length;
        const total = data.total ?? siguiente;
        const next = items.length && (data.next || siguiente < total) ? siguiente : null;
        return { uri, offset, total, next, tracks: items.map(x => x?.item ?? x?.track).filter(esCancion).map(track) };
    }
    async function playlistTracks(profile, uri, offset = 0) {
        const page = await pagina(profile, uri, offset);
        recordarPistas(store,profile,page.tracks);
        const meta = await call(profile, '/playlists/' + uri.split(':')[2] + '?fields=name,images').catch(() => null);
        return { ...page, title: meta?.name ?? null, image: meta?.images?.[0]?.url ?? null };
    }
    async function queue(profile, uris, deviceId) {
        if (!Array.isArray(uris) || !uris.length || uris.length > 20 || !uris.every(esPista))
            throw new Error('Elige entre 1 y 20 canciones de Spotify.');
        for (const uri of uris) {
            const params = new URLSearchParams({ uri });
            if (deviceId) params.set('device_id', deviceId);
            await call(profile, player + '/queue?' + params, 'POST');
        }
        return { queued: uris.length };
    }
    const recomendadas = new Map();   // perfil -> uri -> cuándo se recomendó (en memoria, 3 h)
    async function recomendar(profile, uri, deviceId) {
        const usadas = new Set(), artistas = new Set();
        const id = key(profile), reciente = recomendadas.get(id) ?? new Map();
        for (const [u, at] of reciente) if (now() - at > TRES_HORAS) reciente.delete(u);
        recomendadas.set(id, reciente);
        function agregar(song) {
            if (!song) return;
            usadas.add(song.uri);
            for (const nombre of song.artists) if (nombre) artistas.add(nombre);
        }
        if (uri == null) agregar(await nowPlaying(profile));
        else if (esPista(uri)) agregar(track(await call(profile, '/tracks/' + uri.split(':')[2])));
        else {
            // Hasta 4 páginas (200 canciones): una lista enorme no debe disparar decenas de consultas ni el límite 429.
            let offset = 0, paginas = 0;
            do {
                const page = await pagina(profile, uri, offset);
                page.tracks.forEach(agregar);
                offset = page.next;
            } while (offset !== null && ++paginas < 4);
        }
        // Fuera: lo de la cola actual, lo que suena y lo recomendado hace menos de 3 h.
        const enCola = await call(profile, player + '/queue').catch(() => null);
        for (const item of enCola?.queue || []) if (item?.uri) usadas.add(item.uri);
        if (enCola?.currently_playing?.uri) usadas.add(enCola.currently_playing.uri);
        for (const u of reciente.keys()) usadas.add(u);
        const candidatas = [];
        const sumar = song => {
            if (!song || !esPista(song.uri) || usadas.has(song.uri)) return;
            usadas.add(song.uri);
            candidatas.push(song);
        };
        const meta = 10, nombres = mezclar([...artistas]).slice(0, 5);
        for (const nombre of nombres) {
            for (let offset = 0; offset < 30 && candidatas.length < meta; offset += 10) {
                const data = await call(profile, '/search?' + new URLSearchParams({ q: 'artist:"' + nombre.replaceAll('"', '') + '"', type: 'track', limit: 10, offset }));
                const items = (data?.tracks?.items || []).filter(Boolean);
                items.map(track).forEach(sumar);
                if (items.length < 10) break;
            }
        }
        if (candidatas.length < meta) {
            // Todavía faltan: pistas de los álbumes del artista.
            for (const nombre of nombres) {
                if (candidatas.length >= meta) break;
                const buscado = await call(profile, '/search?' + new URLSearchParams({ q: 'artist:"' + nombre.replaceAll('"', '') + '"', type: 'artist', limit: 1 })).catch(() => null);
                const artista = buscado?.artists?.items?.[0]?.id;
                if (!artista) continue;
                const albumes = await call(profile, '/artists/' + artista + '/albums?' + new URLSearchParams({ include_groups: 'album,single', limit: 10 })).catch(() => null);
                for (const album of (albumes?.items || []).slice(0, 5)) {
                    if (candidatas.length >= meta) break;
                    const pistas = await call(profile, '/albums/' + album.id + '/tracks?limit=50').catch(() => null);
                    (pistas?.items || []).filter(Boolean).map(track).forEach(sumar);
                }
            }
        }
        const elegidas = mezclar(candidatas).slice(0, meta);
        if (!elegidas.length) return { queued: 0, titles: [], message: 'Ya añadí todas las que encontré de este artista.' };
        await queue(profile, elegidas.map(song => song.uri), deviceId);
        for (const song of elegidas) reciente.set(song.uri, now());
        return { queued: elegidas.length, titles: elegidas.map(song => song.title) };
    }
    return {
        authUrl, finish, status, connected, share, sharedProfile, sharedProfiles,
        nowPlaying, search, searchArtists, playlistTracks, queue, recomendar,
        async repeat(profile, state) {
            if (!['off', 'context', 'track'].includes(state)) throw new Error('Elige un modo de repetición válido.');
            await call(profile, player + '/repeat?state=' + state, 'PUT');
            return { ok: true, repeat: state };
        },
        async shuffle(profile, on) {
            if (typeof on !== 'boolean') throw new Error('Elige si activar el modo aleatorio.');
            await call(profile, player + '/shuffle?state=' + on, 'PUT');
            return { ok: true, shuffle: on };
        },
        async devices(profile) { return (await call(profile, player + '/devices')).devices.map(device); },
        async play(profile) {
            const orden = () => call(profile, player + '/play', 'PUT');
            try { return await orden(); }
            catch (error) {
                const id = aparatos.get(key(profile));
                if (error.httpStatus !== 404 || !id) throw error;
                await call(profile, player, 'PUT', {device_ids:[id], play:false});
                await wait(300);
                return orden();
            }
        },
        pause: profile => call(profile, player + '/pause', 'PUT'),
        // Pasar una canción a un aparato de otra cuenta sin cortes: se pone en el destino en el segundo en que iba,
        // se espera (hasta 10 s, solo durante esta orden) a que de verdad suene, se ajusta al segundo correcto (algunos
        // aparatos ignoran position_ms al despertar) y recién entonces se pausa donde sonaba.
        async mover({ destino, origen, uri, deviceId, positionMs = 0, esperaMs = 10000 }) {
            if (!/^spotify:track:[a-zA-Z0-9]+$/.test(String(uri || ''))) throw new Error('Canción de Spotify inválida.');
            const inicio = now(), base = Math.max(0, Math.min(Math.round(Number(positionMs) || 0), 3600000));
            const qs = deviceId ? '?device_id=' + encodeURIComponent(deviceId) : '';
            await conAparato(destino, deviceId, () => call(destino, player + '/play' + qs, 'PUT', { uris: [uri], ...(base > 0 ? { position_ms: base } : {}) }));
            let suena = null;
            while (now() - inicio < esperaMs) {
                await wait(700);
                const data = await call(destino, player).catch(() => null);
                if (data?.is_playing && data.item?.uri === uri && (!deviceId || data.device?.id === deviceId)) { suena = data; break; }
            }
            if (!suena) return { ok: false, motivo: 'no-sono' };
            const objetivo = base + (now() - inicio), total = suena.item?.duration_ms || Infinity;
            let ajustado = false;
            if (base > 0 && Math.abs((suena.progress_ms || 0) - objetivo) > 1500 && objetivo < total - 3000) {
                await call(destino, player + '/seek?position_ms=' + Math.round(objetivo), 'PUT').then(() => { ajustado = true; }, () => {});
            }
            let pausado = false;
            if (origen != null && key(origen) !== key(destino)) await call(origen, player + '/pause', 'PUT').then(() => { pausado = true; }, () => {});
            return { ok: true, ajustado, pausado };
        },
        next: profile => call(profile, player + '/next', 'POST'),
        previous: profile => call(profile, player + '/previous', 'POST'),
        async volume(profile, pct) {
            if (!Number.isInteger(pct) || pct < 0 || pct > 100) throw new Error('Volumen inválido.');
            return call(profile, player + '/volume?volume_percent=' + pct, 'PUT');
        },
        async seek(profile, ms) {
            if (!Number.isInteger(ms) || ms < 0 || ms > 6 * 3600000) throw new Error('Posición inválida.');
            return call(profile, player + '/seek?position_ms=' + ms, 'PUT');
        },
        // Letra desde LRCLIB (gratis, sin cuenta). Solo viajan el título, el artista, el álbum y la duración.
        async lyrics({ title, artist, album, durationMs }) {
            const name = String(title || '').trim().slice(0, 200), by = String(artist || '').trim().slice(0, 200);
            if (!name || !by) throw new Error('Falta la canción o el artista.');
            const id = [name, by, album, Math.round((durationMs || 0) / 1000)].join('|').toLowerCase();
            if (lyricCache.has(id)) return lyricCache.get(id);
            const ask = async (path, params) => {
                const response = await fetchImpl('https://lrclib.net/api/' + path + '?' + new URLSearchParams(params),
                    { headers: { 'User-Agent': 'CasitaHub/1.0' }, signal: AbortSignal.timeout(7000) });
                return response.ok ? response.json() : null;
            };
            let found = await ask('get', { track_name: name, artist_name: by, ...(album ? { album_name: album } : {}),
                ...(durationMs ? { duration: String(Math.round(durationMs / 1000)) } : {}) }).catch(() => null);
            if (!found?.syncedLyrics && !found?.plainLyrics) {
                const list = await ask('search', { track_name: name, artist_name: by }).catch(() => null);
                found = Array.isArray(list) ? list.find(x => x.syncedLyrics) || list.find(x => x.plainLyrics) || null : null;
            }
            const result = { synced: typeof found?.syncedLyrics === 'string' ? found.syncedLyrics.slice(0, 20000) : null,
                plain: typeof found?.plainLyrics === 'string' ? found.plainLyrics.slice(0, 20000) : null, instrumental: !!found?.instrumental };
            if (lyricCache.size > 300) lyricCache.delete(lyricCache.keys().next().value);
            lyricCache.set(id, result);
            return result;
        },
        transfer: (profile, deviceId) => conAparato(profile, deviceId, () => call(profile, player, 'PUT', { device_ids: [deviceId] })),
        // las listas del perfil (permiso playlist-read-private, ya pedido al conectar)
        async playlists(profile) {
            const listas = [];
            let offset = 0;
            while (listas.length < 50) {
                const data = await call(profile, '/me/playlists?limit=50&offset=' + offset);
                if (!data?.items?.length) break;
                listas.push(...data.items.filter(Boolean));
                offset += data.items.length;
                if (!data.next && !(offset < data.total)) break;
            }
            return listas.slice(0, 50).map(p => ({ title: p.name, uri: p.uri, image: p.images?.[0]?.url || null,
                tracks: p.items?.total ?? p.tracks?.total ?? null }));
        },
        // pone una lista o una canción suelta
        async playPlaylist(profile, uri, deviceId, offset, positionMs) {
            const kind = /^spotify:(playlist|track):[a-zA-Z0-9]+$/.exec(uri)?.[1];
            if (!kind) throw new Error('Lista o canción de Spotify inválida.');
            if (offset !== undefined && (kind !== 'playlist' || !offset || Object.keys(offset).length !== 1
                || !(esPista(offset.uri) || posicion(offset.position)))) throw new Error('Elige una canción o posición válida de la lista.');
            const play = () => call(profile, player + '/play' + (deviceId ? '?device_id=' + encodeURIComponent(deviceId) : ''),
                'PUT', kind === 'track' ? { uris: [uri], ...(Number.isFinite(positionMs) && positionMs > 0 ? { position_ms: Math.min(Math.round(positionMs), 3600000) } : {}) } : { context_uri: uri, offset });
            return conAparato(profile, deviceId, play);
        },
        disconnect(profile) {
            const id = key(profile);
            invalidate(id);
            save(id, null, generations.get(id));
            return { connected: false };
        },
    };
}
