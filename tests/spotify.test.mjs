import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSpotify } from '../server/spotify.mjs';
import { sealer } from '../server/auth.mjs';

function setup({ product = 'premium', secret = 'prueba', handle, wait = async () => {} } = {}) {
    const settings = new Map(), calls = [];
    let time = 0, number = 0;
    const store = { getSetting: k => settings.get(k), setSetting: (k, v) => settings.set(k, v) };
    const env = { SPOTIFY_CLIENT_ID: 'app', SPOTIFY_REDIRECT_URI: 'https://example.org/retorno' };
    async function fetchImpl(url, options) {
        const path = new URL(url).pathname;
        calls.push({ path, url, ...options });
        const custom = await handle?.(path, options);
        if (custom) return custom;
        if (path === '/api/token') return Response.json({ access_token: 'acceso-' + (++number),
            refresh_token: number === 1 ? 'renovable' : undefined, expires_in: 3600 });
        if (path === '/v1/me') return Response.json({ product, display_name: 'Perfil' });
        if (path === '/v1/me/player/devices') return Response.json({ devices: [{ id: 'tv', name: 'TV' }] });
        return new Response(null, { status: 204 });
    }
    const spotify = createSpotify({ store, secret, env, fetchImpl, now: () => time, wait });
    const params = (profile = 'a') => new URL(spotify.authUrl(profile)).searchParams;
    const connect = () => spotify.finish({ code: 'codigo', state: params().get('state') });
    return { spotify, calls, settings, params, connect, advance: ms => time += ms };
}

test('PKCE S256 con retorno configurado, estado único y almacenamiento cifrado por perfil', async () => {
    const { spotify, params, settings, calls } = setup();
    const auth = params();
    const state = auth.get('state');
    assert.notEqual(state, params().get('state'));
    assert.equal(auth.get('code_challenge_method'), 'S256');
    assert.equal(auth.get('redirect_uri'), 'https://example.org/retorno');
    assert.equal(auth.get('response_type'), 'code');
    assert.match(auth.get('scope'), /user-modify-playback-state/);
    const result = await spotify.finish({ code: 'codigo', state });
    const form = calls[0].body;
    const verifier = form.get('code_verifier');
    assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/);
    assert.equal(createHash('sha256').update(verifier).digest('base64url'), auth.get('code_challenge'));
    assert.equal(form.get('redirect_uri'), auth.get('redirect_uri'));
    assert.equal(form.get('grant_type'), 'authorization_code');
    assert.equal(form.has('client_secret'), false);
    assert.deepEqual(result, { connected: true, premium: true, user: 'Perfil' });
    assert.deepEqual(spotify.status('a'), { ...result, sharing: false, houseShared: false });
    assert.deepEqual(spotify.status('b'), { connected: false, houseShared: false });
    const box = settings.get('spotify:a');
    assert.doesNotMatch(JSON.stringify(box), /acceso-|renovable/);
    assert.match(sealer('prueba').open(box), /renovable/);
    settings.set('spotify:b', box);
    assert.throws(() => spotify.status('b'), /conectar/);
    await assert.rejects(spotify.finish({ code: 'codigo', state }), /inválida/);
    spotify.disconnect('a');
    assert.equal(spotify.status('a').connected, false);
    await assert.rejects(spotify.play('a'), /conectar/);
});
test('Estado ajeno, vencido, cancelado y cifrado sin configurar', async () => {
    const { spotify, params, calls, advance } = setup();
    const state = params().get('state');
    advance(600000);
    for (const s of [state, 'inventado']) await assert.rejects(spotify.finish({ state: s, code: 'x' }), /vencida/);
    const other = params().get('state');
    spotify.disconnect('a');
    await assert.rejects(spotify.finish({ state: other, code: 'x' }), /inválida/);
    assert.equal(calls.length, 0);
    assert.throws(() => setup({ secret: '' }).params(), /cifrado/);
});
test('Renueva una vez ante 401, conserva la renovación y anticipa el vencimiento en paralelo', async () => {
    const f = setup({ handle(path, options) {
        if (path.endsWith('/devices') && options.headers.Authorization === 'Bearer acceso-1') return new Response('', { status: 401 });
    } });
    await f.connect();
    assert.equal((await f.spotify.devices('a'))[0].name, 'TV');
    f.advance(3580000);
    await Promise.all([f.spotify.play('a'), f.spotify.next('a')]);
    const tokens = f.calls.filter(c => c.path === '/api/token');
    assert.equal(tokens.length, 3);
    for (const c of tokens.slice(1)) assert.equal(c.body.get('refresh_token'), 'renovable');
    assert.equal(f.calls.at(-1).headers.Authorization, 'Bearer acceso-3');
});
test('Una renovación en curso no deshace la desconexión', async () => {
    let release;
    const f = setup({ handle(path, options) {
        if (path === '/api/token' && options.body.has('refresh_token')) return new Promise(resolve => release = resolve);
    } });
    await f.connect();
    f.advance(3600000);
    const play = f.spotify.play('a');
    f.spotify.disconnect('a');
    release();
    await assert.rejects(play, /conectar/);
    assert.equal(f.spotify.status('a').connected, false);
});
test('Explica Premium tanto por perfil gratuito como por 403', async () => {
    for (const product of ['free', 'premium']) {
        const f = setup({ product, handle: path => path.endsWith('/play') ? new Response('acceso-1', { status: 403 }) : null });
        await f.connect();
        await assert.rejects(f.spotify.play('a'), { message: 'Controlar la reproducción requiere Spotify Premium' });
        assert.equal(f.calls.length, product === 'free' ? 2 : 3);
    }
});
test('Oculta cuerpos de error, excepciones de red y credenciales', async () => {
    for (const status of [400, 401, 429, 500, 0]) {
        const f = setup({ handle(path) {
            if (!path.endsWith('/pause')) return;
            if (!status) throw new Error('acceso-1 renovable');
            return new Response('acceso-1 renovable', { status });
        } });
        await f.connect();
        await assert.rejects(f.spotify.pause('a'), e => !/acceso-|renovable/.test(e.stack));
    }
});
test('Controles, volumen, transferencia, búsqueda y reproducción en el dispositivo elegido', async () => {
    const song = { name: 'Canción', artists: [{ name: 'Artista' }] };
    const f = setup({ handle(path, options) {
        if (path.endsWith('/search')) return Response.json({ tracks: { items: [song] }, playlists: { items: [null, { name: 'Lista' }] } });
        if (path.endsWith('/me/playlists')) return Response.json({ items: [null, { name: 'Mías', uri: 'spotify:playlist:abc', images: [{ url: 'https://i/x.jpg' }], tracks: { total: 12 } }] });
        if (path.endsWith('/player') && options.method === 'GET') return Response.json({ item: song, is_playing: true });
    } });
    await f.connect();
    const s = f.spotify;
    assert.equal((await s.nowPlaying('a')).title, 'Canción');
    assert.equal((await s.search('a', 'uno & dos')).playlists[0].title, 'Lista');
    assert.equal(new URL(f.calls.at(-1).url).searchParams.get('q'), 'uno & dos');
    assert.deepEqual(await s.playlists('a'), [{ title: 'Mías', uri: 'spotify:playlist:abc', image: 'https://i/x.jpg', tracks: 12 }]);
    for (const op of ['play', 'pause', 'next', 'previous']) {
        await s[op]('a');
        assert.equal(f.calls.at(-1).path, '/v1/me/player/' + op);
    }
    await assert.rejects(s.volume('a', 101), /inválido/);
    await s.volume('a', 50);
    assert.match(f.calls.at(-1).url, /volume_percent=50/);
    await s.transfer('a', 'tv');
    assert.deepEqual(JSON.parse(f.calls.at(-1).body), { device_ids: ['tv'] });
    await s.playPlaylist('a', 'spotify:playlist:abc', 'tv');
    assert.match(f.calls.at(-1).url, /play\?device_id=tv/);
    assert.equal(JSON.parse(f.calls.at(-1).body).context_uri, 'spotify:playlist:abc');
    await s.playPlaylist('a', 'spotify:track:Cancion1', 'tv');
    assert.deepEqual(JSON.parse(f.calls.at(-1).body), { uris: ['spotify:track:Cancion1'] });
    await assert.rejects(s.playPlaylist('a', 'spotify:album:x'), /inválida/);
});

test('seek acepta posiciones enteras de cero a seis horas y envía PUT en milisegundos', async () => {
    const { spotify, connect, calls } = setup();
    await connect();
    calls.length = 0;
    const max = 6 * 3600000;
    for (const ms of [-1, 0.5, '1000', max + 1]) await assert.rejects(spotify.seek('a', ms), /Posición inválida/);
    assert.equal(calls.length, 0);
    for (const ms of [0, 12345, max]) await spotify.seek('a', ms);
    assert.deepEqual(calls.map(c => [c.method, c.url]), [0, 12345, max].map(ms =>
        ['PUT', 'https://api.spotify.com/v1/me/player/seek?position_ms=' + ms]));
});

const pista = { title: 'Mar & sol', artist: 'Dúo', album: 'Costa', durationMs: 185700 };
test('lyrics consulta get con los datos del álbum y reutiliza la letra en caché', async () => {
    const { spotify, calls } = setup({ handle: () => Response.json({ syncedLyrics: '[00:01] Mar', plainLyrics: 'Mar' }) });
    const letra = await spotify.lyrics(pista);
    assert.deepEqual(letra, { synced: '[00:01] Mar', plain: 'Mar', instrumental: false });
    assert.deepEqual(await spotify.lyrics({ ...pista }), letra);
    assert.equal(calls.length, 1);
    const url = new URL(calls[0].url);
    assert.equal(url.origin + url.pathname, 'https://lrclib.net/api/get');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
        track_name: pista.title, artist_name: pista.artist, album_name: pista.album, duration: '186'
    });
});

test('lyrics recurre a search si get no trae letra y prefiere la sincronizada', async () => {
    const { spotify, calls } = setup({ handle: path => Response.json(path === '/api/get' ? {} :
        [{ plainLyrics: 'Mar' }, { syncedLyrics: '[00:01] Mar' }]) });
    assert.equal((await spotify.lyrics(pista)).synced, '[00:01] Mar');
    assert.deepEqual(calls.map(c => c.path), ['/api/get', '/api/search']);
});

test('lyrics devuelve letras nulas si LRCLIB no responde', async () => {
    const { spotify, calls } = setup({ handle: () => { throw Error('Sin conexión'); } });
    assert.deepEqual(await spotify.lyrics(pista), { synced: null, plain: null, instrumental: false });
    assert.deepEqual(calls.map(c => c.path), ['/api/get', '/api/search']);
});

test('compartir aparatos: solo con Spotify conectado, y solo el dueño lo apaga', async () => {
    const { openStore } = await import('../server/db.mjs');
    const { createSpotify } = await import('../server/spotify.mjs');
    const store = openStore(':memory:');
    const spotify = createSpotify({ store, secret: 'clave', env: { SPOTIFY_CLIENT_ID: 'x' }, fetchImpl: async () => new Response('{}') });
    assert.throws(() => spotify.share('ana', true), /Conecta tu Spotify/);
    store.setSetting('spotify:shared', { profile: 'ana' });
    assert.equal(spotify.sharedProfile(), null);   // sin sesión guardada de Ana no cuenta
    spotify.share('beto', false);                    // otro perfil no puede apagar lo que compartió Ana
    assert.deepEqual(store.getSetting('spotify:shared', null), { profiles: ['ana'] });
    store.db.close();
});

test('compartir aparatos: cada perfil decide el suyo y los dos pueden compartir a la vez', async () => {
    const { spotify, settings, connect, params } = setup({ handle: path => path === '/api/token'
        ? Response.json({ access_token: 'acceso', refresh_token: 'renovable', expires_in: 3600 }) : null });
    await connect();                                            // perfil a
    await spotify.finish({ code: 'c', state: params('b').get('state') });
    spotify.share('a', true);
    spotify.share('b', true);
    assert.deepEqual(spotify.sharedProfiles('a'), ['b']);
    assert.deepEqual(spotify.sharedProfiles('b'), ['a']);
    assert.equal(spotify.status('a').sharing, true);
    assert.equal(spotify.status('a').houseShared, true);
    spotify.share('a', false);                                  // apagar el propio no toca el del otro
    assert.deepEqual(spotify.sharedProfiles(), ['b']);
    assert.equal(spotify.status('a').sharing, false);
    settings.set('spotify:shared', { profile: 'a' });          // formato anterior: se sigue leyendo
    assert.deepEqual(spotify.sharedProfiles('b'), ['a']);
});

test('aparatos de la casa y personales', async () => {
    const { isHome } = await import('../server/spotify.mjs');
    for (const type of ['TV', 'Speaker', 'CastAudio', 'AVR']) assert.equal(isHome(type), true, type);
    for (const type of ['Smartphone', 'Computer', 'Tablet', 'Automobile', undefined]) assert.equal(isHome(type), false, String(type));
});

test('una Echo en reposo: se despierta con la transferencia y se reintenta una sola vez', async () => {
    let plays = 0;
    const f = setup({ handle: (path, options) => path === '/v1/me/player/play' && ++plays === 1 ? new Response(null, { status: 404 }) : null });
    await f.connect();
    assert.deepEqual(await f.spotify.playPlaylist('a', 'spotify:track:abc', 'echo'), { ok: true });
    const player = f.calls.filter(c => c.path.startsWith('/v1/me/player'));
    assert.deepEqual(player.map(c => c.path), ['/v1/me/player/play', '/v1/me/player', '/v1/me/player/play']);
    assert.deepEqual(JSON.parse(player[1].body), { device_ids: ['echo'], play: false });
    plays = -10;   // sigue sin responder: el error se explica y no se reintenta otra vez
    const g = setup({ handle: path => path === '/v1/me/player/play' ? new Response(null, { status: 404 }) : null });
    await g.connect();
    await assert.rejects(g.spotify.playPlaylist('a', 'spotify:track:abc', 'echo'), /Activa Spotify/);
    assert.equal(g.calls.filter(c => c.path === '/v1/me/player/play').length, 2);
});
