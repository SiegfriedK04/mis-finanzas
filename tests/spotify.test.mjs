import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ordenar } from '../server/plazo-musica.mjs';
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

test('la transferencia consulta de inmediato y conserva el código de red anidado', async () => {
    const esperas = [];
    const { spotify,connect } = setup({ wait:async ms => esperas.push(ms), handle(path,{method}) {
        if (path.endsWith('/player') && method === 'GET') return Response.json({ device:{ id:'tv' } });
        if (path.endsWith('/devices')) throw new TypeError('fallo', { cause:{ errors:[{code:'ENETUNREACH'}] } });
    } });
    await connect();
    await spotify.transfer('a','tv');
    assert.deepEqual(esperas,[]);
    await assert.rejects(spotify.devices('a'),{name:'ENETUNREACH'});
});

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
test('Explica Premium por perfil gratuito o por 403 PREMIUM_REQUIRED; otro 403 no es Premium', async () => {
    const premium = JSON.stringify({ error: { status: 403, message: 'Premium required', reason: 'PREMIUM_REQUIRED' } });
    for (const product of ['free', 'premium']) {
        const f = setup({ product, handle: path => path.endsWith('/play') ? new Response(premium, { status: 403 }) : null });
        await f.connect();
        await assert.rejects(f.spotify.play('a'), { message: 'Controlar la reproducción requiere Spotify Premium' });
        assert.equal(f.calls.length, product === 'free' ? 2 : 3);
    }
    // «Restriction violated» (p. ej. la música acaba de cambiar de aparato): no se culpa a Premium, ni se filtra el cuerpo
    const f = setup({ handle: path => path.endsWith('/pause') ? new Response(JSON.stringify({ error: { status: 403, message: 'acceso-1 Restriction violated', reason: 'UNKNOWN' } }), { status: 403 }) : null });
    await f.connect();
    await assert.rejects(f.spotify.pause('a'), e => !/Premium|acceso-1/.test(e.message) && /no aceptó la orden/.test(e.message));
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
    const song = { name: 'Canción', artists: [{ name: 'Artista' }], album:{ images:[
        {width:640,url:'grande'}, {width:200,url:'pequeña'}, {width:300,url:'mediana'}] } };
    const f = setup({ handle(path, options) {
        if (path.endsWith('/search')) return Response.json({ tracks: { items: [song] }, playlists: { items: [null, { name: 'Lista' }] } });
        if (path.endsWith('/me/playlists')) return Response.json({ items: [null, { name: 'Mías', uri: 'spotify:playlist:abc', images: [{ url: 'https://i/x.jpg' }], tracks: { total: 12 } }] });
        if (path.endsWith('/player') && options.method === 'GET') return Response.json({ item: song, is_playing: true, device: { id: 'tv' } });
    } });
    await f.connect();
    const s = f.spotify;
    assert.equal((await s.nowPlaying('a')).title, 'Canción');
    const resultado = await s.search('a', 'uno & dos');
    assert.equal(resultado.tracks[0].image,'mediana');
    assert.equal(resultado.playlists[0].title, 'Lista');
    assert.equal(new URL(f.calls.at(-1).url).searchParams.get('q'), 'uno & dos');
    assert.deepEqual(await s.playlists('a'), [{ title: 'Mías', uri: 'spotify:playlist:abc', image: 'https://i/x.jpg', tracks: 12 }]);
    for (const op of ['play', 'pause', 'next', 'previous']) {
        await s[op]('a');
        assert.equal(f.calls.at(-1).path, '/v1/me/player/' + op);
    }
    await assert.rejects(s.volume('a', 101), /inválido/);
    await s.volume('a', 50);
    assert.match(f.calls.at(-1).url, /volume_percent=50/);
    // con aparato elegido, después de la orden se confirma (GET) que el aparato la tomó
    const orden = () => f.calls.filter(c => c.method === 'PUT').at(-1);
    await s.transfer('a', 'tv');
    assert.deepEqual(JSON.parse(orden().body), { device_ids: ['tv'] });
    assert.equal(f.calls.at(-1).method, 'GET');
    await s.playPlaylist('a', 'spotify:playlist:abc', 'tv');
    assert.match(orden().url, /play\?device_id=tv/);
    assert.equal(JSON.parse(orden().body).context_uri, 'spotify:playlist:abc');
    await s.playPlaylist('a', 'spotify:track:Cancion1', 'tv');
    assert.deepEqual(JSON.parse(orden().body), { uris: ['spotify:track:Cancion1'] });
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

test('una Echo en reposo: se despierta, se espera más cada vez y se confirma que tomó la orden', async () => {
    // responde 404 a la primera orden; después la acepta y aparece como aparato activo
    let plays = 0;
    const activo = id => (path, options) => path === '/v1/me/player' && options.method === 'GET' ? Response.json({ device: { id }, is_playing: true }) : null;
    const f = setup({ handle: (path, options) => path === '/v1/me/player/play' && ++plays === 1 ? new Response(null, { status: 404 }) : activo('echo')(path, options) });
    await f.connect();
    assert.deepEqual(await f.spotify.playPlaylist('a', 'spotify:track:abc', 'echo'), { ok: true });
    const player = f.calls.filter(c => c.path.startsWith('/v1/me/player'));
    assert.deepEqual(player.map(c => c.method + ' ' + c.path), ['PUT /v1/me/player/play', 'PUT /v1/me/player', 'PUT /v1/me/player/play', 'GET /v1/me/player']);
    assert.deepEqual(JSON.parse(player[1].body), { device_ids: ['echo'], play: false });

    // pasar la reproducción: Spotify la acepta pero la Echo dormida no arranca hasta el segundo intento
    let transfers = 0;
    const waits = [];
    const g = setup({ wait: async ms => { waits.push(ms); }, handle: (path, options) => {
        if (path === '/v1/me/player' && options.method === 'PUT' && !JSON.parse(options.body).hasOwnProperty('play')) transfers++;
        return path === '/v1/me/player' && options.method === 'GET' ? Response.json(transfers >= 2 ? { device: { id: 'echo' } } : { device: { id: 'telefono' } }) : null;
    } });
    await g.connect();
    assert.deepEqual(await g.spotify.transfer('a', 'echo'), { ok: true });
    assert.equal(transfers, 2);
    assert.ok(waits.includes(1500));

    // sigue sin responder: tres intentos, con espera creciente, y el error se explica
    const h = setup({ handle: path => path === '/v1/me/player/play' ? new Response(null, { status: 404 }) : null });
    await h.connect();
    await assert.rejects(h.spotify.playPlaylist('a', 'spotify:track:abc', 'echo'), /Activa Spotify/);
    assert.equal(h.calls.filter(c => c.path === '/v1/me/player/play').length, 3);
});

test('El asistente cancela los reintentos de Spotify al vencer el plazo', async t => {
    let continuar;
    const f = setup({
        wait: () => new Promise(resolve => { continuar = resolve; }),
        handle: path => path === '/v1/me/player/play' ? new Response(null, { status:404 }) : null,
    });
    await f.connect();
    t.mock.timers.enable({apis:['setTimeout']});
    const orden = ordenar('Spotify', () => f.spotify.playPlaylist('a','spotify:track:abc','echo'));
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(15000);
    await assert.rejects(orden,/15 segundos/);
    continuar();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.calls.filter(c => c.path === '/v1/me/player/play').length,1);
});

test('Spotify reintenta ECONNRESET, guarda la última canción y recupera Play tras 404', async () => {
    let cortes = 1, plays = 0, saltos = 0;
    const esperas = [];
    const {spotify,connect,calls,advance} = setup({wait:async ms=>esperas.push(ms),handle(path,{method}) {
        if (path.endsWith('/play') && !plays++) return new Response(null,{status:404});
        if (path.endsWith('/next')) { saltos++; throw new Error('socket'); }
        if (path.endsWith('/player') && method === 'GET') {
            if (cortes-- > 0) throw Object.assign(new Error(),{code:'ECONNRESET'});
            return Response.json({item:{name:'Mar'},device:{id:'tv'}});
        }
    }});
    await connect();
    assert.equal((await spotify.nowPlaying('a')).title,'Mar');
    assert.deepEqual(esperas,[300]);
    cortes = 8;
    for (let i=0;i<3;i++) {
        advance(6000);
        const song = await spotify.nowPlaying('a');
        assert.equal(song.stale,true);
        assert.equal(song.title,'Mar');
    }
    assert.equal(cortes,4);
    await spotify.play('a');
    assert.equal(plays,2);
    assert.deepEqual(JSON.parse(calls.at(-2).body).device_ids,['tv']);
    await assert.rejects(spotify.next('a'));
    assert.equal(saltos,1);
});

test('Spotify repite un PUT tras 503 y solo repite el salto si no hubo conexión', async () => {
    let pausas = 0, saltos = 0;
    const {spotify,connect} = setup({handle(path) {
        if (path.endsWith('/pause') && !pausas++) return new Response(null,{status:503});
        if (path.endsWith('/previous') && !saltos++) throw Object.assign(new Error(),{code:'ECONNREFUSED'});
    }});
    await connect();
    await spotify.pause('a');
    await spotify.previous('a');
    assert.deepEqual([pausas,saltos],[2,2]);
});

test('mover: pone en el destino, espera a que suene, ajusta el segundo y recién entonces pausa el origen', async () => {
    let lecturas = 0, f;
    let n = 0;
    f = setup({ wait: async ms => f.advance(ms), handle(path, { method }) {
        if (path === '/api/token') return Response.json({ access_token: 'acceso-' + (++n), refresh_token: 'r' + n, expires_in: 3600 });
        if (path === '/v1/me/player' && method === 'GET') {
            lecturas++;
            // la Echo tarda en despertar y arranca desde 0 aunque se pidió el segundo 60
            return Response.json(lecturas < 3 ? { is_playing: false } : { is_playing: true, progress_ms: 0, device: { id: 'echo' }, item: { uri: 'spotify:track:abc', duration_ms: 200000 } });
        }
    } });
    await f.connect();                                                                       // perfil a (destino): acceso-1
    await f.spotify.finish({ code: 'codigo', state: f.params('b').get('state') });           // perfil b (origen): acceso-2
    const r = await f.spotify.mover({ destino: 'a', origen: 'b', uri: 'spotify:track:abc', deviceId: 'echo', positionMs: 60000 });
    assert.deepEqual(r, { ok: true, ajustado: true, pausado: true });
    const ordenes = f.calls.filter(c => c.method === 'PUT').map(c => ({ path: c.path, q: new URL(c.url).search, token: c.headers?.Authorization, body: c.body && JSON.parse(c.body) }));
    assert.equal(ordenes[0].path, '/v1/me/player/play');
    assert.deepEqual(ordenes[0].body, { uris: ['spotify:track:abc'], position_ms: 60000 });
    const seek = ordenes.find(o => o.path.endsWith('/seek'));
    const pausa = ordenes.find(o => o.path.endsWith('/pause'));
    assert.ok(seek && Number(new URLSearchParams(seek.q).get('position_ms')) >= 62000, 'se ajusta al segundo en que va (60 s + lo que tardó)');
    assert.ok(ordenes.indexOf(seek) < ordenes.indexOf(pausa), 'el origen se pausa después de ajustar el destino');
    assert.match(pausa.token, /acceso-2/);
});

test('mover: si el destino no suena en 10 s, la música sigue en el origen', async () => {
    let f;
    let n = 0;
    f = setup({ wait: async ms => f.advance(ms), handle(path, { method }) {
        if (path === '/api/token') return Response.json({ access_token: 'acceso-' + (++n), refresh_token: 'r' + n, expires_in: 3600 });
        if (path === '/v1/me/player' && method === 'GET') return Response.json({ is_playing: false, device: { id: 'echo' } });
    } });
    await f.connect();
    await f.spotify.finish({ code: 'codigo', state: f.params('b').get('state') });
    const r = await f.spotify.mover({ destino: 'a', origen: 'b', uri: 'spotify:track:abc', deviceId: 'echo', positionMs: 1000 });
    assert.deepEqual(r, { ok: false, motivo: 'no-sono' });
    assert.ok(!f.calls.some(c => c.path.endsWith('/pause')));
    await assert.rejects(f.spotify.mover({ destino: 'a', uri: 'spotify:playlist:x' }), /inválida/);
});

test('poner en un aparato que despierta: un 500 de Spotify se reintenta despertándolo, como el 404', async () => {
    let plays = 0;
    const f = setup({ handle(path, { method }) {
        if (path === '/v1/me/player/play') return ++plays <= 2 ? new Response(null, { status: 500 }) : new Response(null, { status: 204 });
        if (path === '/v1/me/player' && method === 'GET') return Response.json({ is_playing: true, device: { id: 'iph' } });
    } });
    await f.connect();
    await f.spotify.playPlaylist('a', 'spotify:track:abc', 'iph');
    assert.equal(plays, 3);                                                     // 500, reintento interno con 500, y tras despertarlo, bien
    assert.ok(f.calls.some(c => c.path === '/v1/me/player' && c.method === 'PUT'), 'se despertó el aparato');
});
