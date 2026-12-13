import { createHash, randomBytes } from 'node:crypto';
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
function track(item) {
    return { title: item.name, uri: item.uri, artists: item.artists?.map(a => a.name) ?? [], album: item.album?.name ?? null,
        image: item.album?.images?.[0]?.url ?? item.images?.[0]?.url ?? null, durationMs: item.duration_ms };
}

const noActive = 'Activa Spotify en un dispositivo primero.';
export function createSpotify({ store, secret, env = process.env, fetchImpl = fetch, now = Date.now, wait = ms => new Promise(done => setTimeout(done, ms)) }) {
    const cipher = sealer(secret), lyricCache = new Map();
    const client_id = env.SPOTIFY_CLIENT_ID;
    const redirect_uri = env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:4300/api/spotify/callback';
    const states = new Map(), refreshing = new Map(), generations = new Map();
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
    function invalidate(id) {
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

    async function request(url, options, control = false) {
        let status;
        try {
            const response = await fetchImpl(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });
            if (response.ok) return response.status === 204 || control ? null : await response.json();
            status = response.status;
        } catch { /* El error de red puede incluir credenciales. */ }
        if (status === 401) return unauthorized;
        if (status === 403 && control) throw new Error(premium);
        if (status === 404 && control) throw new Error(noActive);
        if (status === 429) throw new Error('Spotify pide esperar antes de volver a intentarlo.');
        throw new Error('No se pudo completar la petición a Spotify.');
    }
    const unauthorized = Symbol();
    async function exchange(fields, previous) {
        const data = await request(accounts + '/api/token', { method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id, ...fields }) });
        const refresh = data?.refresh_token || previous;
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
            const promise = exchange({ grant_type: 'refresh_token', refresh_token: current.refresh }, current.refresh)
                .then(tokens => {
                    const updated = { ...current, ...tokens };
                    save(id, updated, generation);
                    return updated;
                }).finally(() => { if (refreshing.get(id) === promise) refreshing.delete(id); });
            refreshing.set(id, promise);
        }
        return refreshing.get(id);
    }

    async function call(profile, path, method = 'GET', body) {
        const id = key(profile), control = method !== 'GET';
        let session = read(id);
        if (!session) throw new Error(reconnect);
        if (control && session.premium === false) throw new Error(premium);
        if (session.expires <= now() + 30000) session = await renew(id, session);
        const send = () => request(api + path, { method, headers: {
            Authorization: 'Bearer ' + session.access, 'Content-Type': 'application/json',
        }, body: JSON.stringify(body) }, control);
        let data = await send();
        if (data === unauthorized) {
            session = await renew(id, session);
            data = await send();
        }
        if (data === unauthorized) throw new Error(reconnect);
        return control ? { ok: true } : data;
    }

    const player = '/me/player';
    return {
        authUrl, finish, status, connected, share, sharedProfile, sharedProfiles,
        async nowPlaying(profile) {
            const data = await call(profile, player);
            return data?.item ? { ...track(data.item), playing: data.is_playing, progressMs: data.progress_ms,
                device: data.device ? device(data.device) : null } : null;
        },
        async devices(profile) { return (await call(profile, player + '/devices')).devices.map(device); },
        play: profile => call(profile, player + '/play', 'PUT'),
        pause: profile => call(profile, player + '/pause', 'PUT'),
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
        transfer: (profile, deviceId) => call(profile, player, 'PUT', { device_ids: [deviceId] }),
        async search(profile, term) {
            const data = await call(profile, '/search?' + new URLSearchParams({ q: term, type: 'track,playlist', limit: 10 }));
            return { tracks: data.tracks.items.filter(Boolean).map(track),
                playlists: data.playlists.items.filter(Boolean).map(p => ({ title: p.name, uri: p.uri, image: p.images?.[0]?.url })) };
        },
        // las listas del perfil (permiso playlist-read-private, ya pedido al conectar)
        async playlists(profile) {
            const data = await call(profile, '/me/playlists?limit=12');
            return (data?.items || []).filter(Boolean).map(p => ({ title: p.name, uri: p.uri, image: p.images?.[0]?.url || null, tracks: p.tracks?.total ?? null }));
        },
        // pone una lista o una canción suelta
        async playPlaylist(profile, uri, deviceId) {
            const kind = /^spotify:(playlist|track):[a-zA-Z0-9]+$/.exec(uri)?.[1];
            if (!kind) throw new Error('Lista o canción de Spotify inválida.');
            const play = () => call(profile, player + '/play' + (deviceId ? '?device_id=' + encodeURIComponent(deviceId) : ''),
                'PUT', kind === 'track' ? { uris: [uri] } : { context_uri: uri });
            try { return await play(); }
            catch (error) {
                // Una Echo o una TV en reposo responden 404 a la primera orden: se despierta pasándole la
                // reproducción y se intenta una vez más.
                if (!deviceId || error.message !== noActive) throw error;
                await call(profile, player, 'PUT', { device_ids: [deviceId], play: false }).catch(() => null);
                await wait(1200);
                return play();
            }
        },
        disconnect(profile) {
            const id = key(profile);
            invalidate(id);
            save(id, null, generations.get(id));
            return { connected: false };
        },
    };
}
