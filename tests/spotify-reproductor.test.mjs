import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createSpotify } from '../server/spotify.mjs';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { deviceCookies } from './fixtures/equipos.mjs';

const lista = 'spotify:playlist:L';
const pista = id => ({ type: 'track', uri: 'spotify:track:' + id, name: String(id), artists: [{ name: 'Luna' }],
    album: { name: 'Mar', images: [{ url: 'foto' }] }, duration_ms: 20000 });
const vacio = (status = 204) => new Response(null, { status });

test('Spotify distingue artistas y limita cada racha sin exponer detalles',async()=>{
    let fallo={code:'ENOTFOUND'}, intentos=0;
    const {spotify,avanzar}=await conectar((ruta,params)=>{
        if (ruta==='/search') {
            assert.equal(params.get('type'),'artist');
            return {artists:{items:[{name:'Mar Azul'}]}};
        }
        if (ruta!=='/me/player') return;
        intentos++;
        if (fallo) throw Object.assign(new Error('detalle privado'),{cause:fallo,name:fallo.name});
    });
    assert.deepEqual(await spotify.searchArtists('a','Mar Asul'),[{name:'Mar Azul'}]);
    const comprobar=name=>assert.rejects(spotify.nowPlaying('a'),e=>e.name===name && !e.message.includes('privado') && !e.cause);
    await comprobar('ENOTFOUND');
    assert.equal(intentos,2); // lectura y reintento, todavía sin pausa
    assert.equal(await spotify.nowPlaying('a'),null);
    assert.equal(intentos,4); // la segunda lectura fallida inicia la pausa
    for (const espera of [30,60,120,240,300,300]) {
        const previo=intentos;
        avanzar(espera*1000-1);
        assert.equal(await spotify.nowPlaying('a'),null);
        assert.equal(intentos,previo);
        avanzar(1);
        assert.equal(await spotify.nowPlaying('a'),null);
        assert.equal(intentos,previo+2);
    }
    avanzar(300000);
    fallo={message:'unexpected redirect'};
    await comprobar('redirect');
    avanzar(30000);
    fallo={name:'AbortError'};
    await comprobar('AbortError');
    avanzar(30000);
    fallo=null;
    await spotify.nowPlaying('a');
    avanzar(5000);   // la lectura buena se reutiliza 5 s
    fallo={name:'AbortError'};
    await comprobar('AbortError');
});

async function conectar(responder = () => {}) {
    let tiempo = 1000;
    const llamadas = [], datos = new Map();
    const spotify = createSpotify({
        store: { getSetting: k => datos.get(k), setSetting: (k, v) => datos.set(k, v) },
        secret: 'prueba', env: { SPOTIFY_CLIENT_ID: 'prueba' }, now: () => tiempo,
        wait:async()=>{},
        async fetchImpl(url, opciones) {
            const { pathname, searchParams } = new URL(url);
            if (pathname === '/api/token') return Response.json({ access_token: 'a', refresh_token: 'b', expires_in: 3600 });
            if (pathname === '/v1/me') return Response.json({ product: 'premium' });
            const ruta = pathname.slice(3);
            llamadas.push({ ruta, params: searchParams, ...opciones });
            const res = await responder(ruta, searchParams, opciones);
            return res instanceof Response ? res : res ? Response.json(res) : vacio();
        },
    });
    for (const perfil of ['a', 'b']) {
        const state = new URL(spotify.authUrl(perfil)).searchParams.get('state');
        await spotify.finish({ code: 'prueba', state });
    }
    return { spotify, llamadas, avanzar: ms => tiempo += ms };
}

test('Listas paginadas hasta 50 y canciones con respaldo, metadatos y desplazamiento sin filtrar', async () => {
    for (const codigo of [403, 404]) {
        const { spotify, llamadas } = await conectar((ruta, params) => {
            if (ruta === '/me/playlists') return { items: Array(30).fill({ name: 'Lista', items: { total: 8 } }), total: 60 };
            if (ruta.endsWith('/items')) return vacio(codigo);
            if (ruta.endsWith('/tracks')) return { items: [{ track: pista(1) }, null, { track: null }, { track: { type: 'episode' } }], total: 80 };
            return { name: 'Lista', images: [{ url: 'portada' }] };
        });
        assert.equal((await spotify.playlists('a')).length, 50);
        assert.equal(llamadas[1].params.get('offset'), '30');
        assert.deepEqual(await spotify.playlistTracks('a', lista, 50), {
            uri: lista, title: 'Lista', image: 'portada', offset: 50, next: 54, total: 80,
            tracks: [{ title: '1', uri: pista(1).uri, artists: ['Luna'], album: 'Mar', image: 'foto', durationMs: 20000 }],
        });
        assert.deepEqual(llamadas.slice(2, 4).map(x => x.ruta), ['/playlists/L/items', '/playlists/L/tracks']);
        assert.equal(llamadas[3].params.get('limit'), '50');
        assert.equal(llamadas[3].params.get('offset'), '50');
        await assert.rejects(spotify.playlistTracks('a', lista, -1), /posición/);
    }
});

test('Inicio de lista por canción o posición, repetir, aleatorio y cola validada antes de enviar', async () => {
    const { spotify, llamadas } = await conectar();
    for (const offset of [{ uri: pista(1).uri }, { position: 0 }]) {
        await spotify.playPlaylist('a', lista, undefined, offset);
        assert.deepEqual(JSON.parse(llamadas.at(-1).body), { context_uri: lista, offset });
    }
    await assert.rejects(spotify.playPlaylist('a', lista, undefined, { position: -1 }));
    await assert.rejects(spotify.repeat('a', 'todo'));
    await assert.rejects(spotify.shuffle('a', 'false'));
    assert.deepEqual(await spotify.repeat('a', 'context'), { ok: true, repeat: 'context' });
    assert.deepEqual(await spotify.shuffle('a', false), { ok: true, shuffle: false });
    assert.deepEqual(llamadas.slice(2).map(x => [x.method, x.ruta, x.params.get('state')]),
        [['PUT', '/me/player/repeat', 'context'], ['PUT', '/me/player/shuffle', 'false']]);
    const uris = [pista(2).uri, pista(1).uri];
    for (const mal of [[], [...uris, lista], Array(21).fill(uris[0])]) await assert.rejects(spotify.queue('a', mal));
    assert.deepEqual(await spotify.queue('a', uris, 'TV'), { queued: 2 });
    assert.deepEqual(llamadas.slice(4).map(x => [x.method, x.ruta, x.params.get('uri'), x.params.get('device_id')]),
        uris.map(uri => ['POST', '/me/player/queue', uri, 'TV']));
});

test('Recomienda por artista sin repetir resultados ni canciones de otras páginas, de la pista o en reproducción', async () => {
    const { spotify, llamadas } = await conectar((ruta, params) => {
        if (ruta.endsWith('/items')) return { total: 2, items: [{ item: pista(Number(params.get('offset'))) }] };
        if (ruta === '/tracks/0') return pista(0);
        if (ruta === '/me/player') return { item: pista(0) };
        if (ruta === '/search') return { tracks: { items: [pista(0), pista(1), pista(2), pista(2)] } };
    });
    assert.deepEqual(await spotify.recomendar('a', lista), { queued: 1, titles: ['2'] });
    assert.equal(llamadas.find(l => l.ruta === '/search').params.get('q'), 'artist:"Luna"');
    assert.equal(llamadas.find(l => l.ruta === '/me/player/queue' && l.method === 'POST').params.get('uri'), pista(2).uri);
    // la 2 ya se recomendó hace menos de 3 h: no vuelve a salir (más en tests/musica-telefonos.test.mjs)
    assert.deepEqual((await spotify.recomendar('a', pista(0).uri)).titles, ['1']);
    assert.deepEqual((await spotify.recomendar('a')).titles, []);
});

test('Reproducción con cola, reloj local, 429 por cuenta y 204 que borra la última canción', async () => {
    let codigo = 200;
    const { spotify, llamadas, avanzar } = await conectar(ruta => {
        if (ruta.endsWith('/queue')) return { queue: Array.from({ length: 12 }, (_, i) => pista(i + 2)) };
        if (codigo === 429) return new Response(null, { status: 429, headers: { 'Retry-After': '7' } });
        if (codigo === 204) return vacio();
        return { item: pista(1), is_playing: true, progress_ms: 300, timestamp: 9, shuffle_state: true,
            repeat_state: 'track', context: { uri: lista, type: 'playlist', extra: 1 } };
    });
    const song = await spotify.nowPlaying('a');
    assert.equal(song.timestamp, 1000);
    assert.equal(song.repeat, 'track');
    assert.equal(song.shuffle, true);
    assert.deepEqual(song.context, { uri: lista, type: 'playlist' });
    assert.equal(song.queue.length, 10);
    assert.deepEqual(song.queue[0], { title: '2', artists: ['Luna'], image: 'foto', uri: pista(2).uri });
    codigo = 429;
    assert.deepEqual(await spotify.nowPlaying('a'), song);   // dentro de 5 s: sin consulta nueva
    assert.equal(llamadas.length, 2);
    avanzar(5000);
    assert.deepEqual(await spotify.nowPlaying('a'), song);
    avanzar(6999);
    codigo = 204;
    assert.deepEqual(await spotify.nowPlaying('a'), song);
    await assert.rejects(spotify.pause('a'), /esperar/);
    assert.equal(llamadas.length, 4);
    assert.equal(await spotify.nowPlaying('b'), null);
    avanzar(1);
    assert.equal(await spotify.nowPlaying('a'), null);
    codigo = 429;
    assert.equal(await spotify.nowPlaying('a'), null);
});

test('Una cola lenta no retiene el estado del reproductor', { timeout: 3500 }, async () => {
    const { spotify } = await conectar(ruta => ruta.endsWith('/queue') ? new Promise(() => {}) : { item: pista(1) });
    assert.deepEqual((await spotify.nowPlaying('a')).queue, []);
});

async function servidor(t, servicios) {
    const store = openStore(':memory:');
    const env = { APP_SECRET: 'prueba', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org', TAILSCALE_HOST: 'test.ts.net' };
    const app = createApp({ store, env, ...servicios });
    const srv = createServer(app.handle);
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    t.after(() => { srv.close(); store.db.close(); });
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    const headers = { 'content-type': 'application/json' };
    const inicio = await fetch(base + 'auth/setup', { method: 'POST', headers, body: JSON.stringify({ user: 'local', password: 'testing-only-123' }) });
    assert.equal(inicio.status, 200);
    Object.assign(headers, { cookie: deviceCookies(store)('owner'), 'tailscale-user-login': 'owner@example.org',
        'x-forwarded-for': '100.65.0.1', 'x-forwarded-host': 'test.ts.net' });
    const pedir = async (ruta, body) => {
        const res = await fetch(base + ruta, { headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body) });
        return { status: res.status, ...await res.json() };
    };
    return Object.assign(pedir, { base, headers });
}

test('La caché suma el tiempo una sola vez y registra solo el código del fallo', async t => {
    const errores = [];
    let consultas = 0;
    const pedir = await servidor(t, { log: { error: mensaje => errores.push(mensaje) }, spotify: {
        async nowPlaying() {
            if (++consultas > 1) throw Object.assign(new Error('privado'), { httpStatus: 503 });
            return { title: 'Mar', playing: true, progressMs: 200, timestamp: Date.now() - 1000 };
        },
    } });
    const base = await pedir('spotify/now-playing');
    for (let i = 0; i < 2; i++) {
        const hit = await pedir('spotify/now-playing');
        assert.ok(hit.progressMs >= 1200);
        assert.equal(hit.progressMs, 200 + hit.timestamp - base.timestamp);
    }
    assert.equal(consultas, 1);
    await pedir('spotify/now-playing?device=TV');
    assert.deepEqual(errores, ['Música · falló la consulta de reproducción Spotify (HTTP 503)']);
});

test('Las rutas respetan el perfil compartido y el destino real de cada orden', async t => {
    const spotify = {
        sharedProfiles: () => ['member'], devices: async () => [{ id: 'tv', type: 'TV' }],
        nowPlaying: async () => ({ device: { type: 'Smartphone' } }),
    };
    for (const nombre of ['playlistTracks', 'playPlaylist', 'repeat', 'shuffle', 'queue', 'recomendar'])
        spotify[nombre] = async (...args) => ({ args });
    const pedir = await servidor(t, { spotify });
    assert.deepEqual((await pedir('spotify/playlist-tracks?owner=member&uri=' + lista + '&offset=50')).args, ['member', lista, 50]);
    assert.equal((await pedir('spotify/playlist-tracks?owner=otro')).status, 403);
    const destino = { owner: 'member', deviceId: 'tv' };
    for (const accion of ['repeat', 'shuffle', 'recomendar'])
        assert.equal((await pedir('spotify/' + accion, destino)).status, 403);
    const uris = [pista(1).uri];
    assert.deepEqual((await pedir('spotify/queue', { ...destino, uris })).args, ['member', uris, 'tv']);
    const offset = { position: 3 };
    assert.deepEqual((await pedir('spotify/playlist', { ...destino, uri: lista, offset })).args, ['member', lista, 'tv', offset]);
    spotify.nowPlaying = async () => ({ device: { type: 'Speaker', id: 'echo' } });
    assert.deepEqual((await pedir('spotify/repeat', { shared: true, state: 'track' })).args, ['member', 'track']);
    assert.deepEqual((await pedir('spotify/shuffle', { ...destino, on: false })).args, ['member', false]);
    assert.deepEqual((await pedir('spotify/recomendar', { ...destino, uri: lista })).args, ['member', lista, 'echo']);
});

test('ya no hay ruta del DJ: no se le manda nada a la Echo', async t => {
    const llamadas = [];
    const pedir = await servidor(t, { alexa: { async textCommand(serial, frase) { llamadas.push([serial, frase]); } } });
    await pedir('alexa/dj?serial=E1', {});
    assert.deepEqual(llamadas, []);
});

test('Lo que suena se consulta una vez por perfil cada 5 s, salvo lectura fresca u orden nueva', async () => {
    const { spotify, llamadas, avanzar } = await conectar(ruta => ruta.endsWith('/queue') ? { queue: [] } : { item: pista(1), is_playing: true });
    const estados = () => llamadas.filter(l => l.ruta === '/me/player').length;
    await Promise.all([spotify.nowPlaying('a'), spotify.nowPlaying('a'), spotify.nowPlaying('a')]);
    assert.equal(estados(), 1);
    await spotify.nowPlaying('b');
    assert.equal(estados(), 2);       // otro perfil, otra consulta
    avanzar(4999);
    await spotify.nowPlaying('a');
    assert.equal(estados(), 2);
    await spotify.nowPlaying('a', undefined, true);
    assert.equal(estados(), 3);       // la lectura fresca sí consulta
    await spotify.pause('a');
    await spotify.nowPlaying('a');
    assert.equal(estados(), 4);       // tras una orden se lee de nuevo
    avanzar(5000);
    await spotify.nowPlaying('a');
    assert.equal(estados(), 5);
});

test('mover: respeta los aparatos de la casa del otro perfil, avisa a las pantallas y explica si no sonó', async t => {
    const movidas = [];
    let resultado = { ok: true, ajustado: true, pausado: true };
    const spotify = {
        sharedProfiles: () => ['member'], devices: async () => [{ id: 'echo', type: 'Speaker' }],
        nowPlaying: async () => ({ device: { type: 'Smartphone' } }),
        async mover(datos) { movidas.push(datos); return resultado; },
    };
    const pedir = await servidor(t, { spotify });
    // del iPhone propio a la Echo de la otra cuenta
    const r = await pedir('spotify/mover', { owner: 'member', deviceId: 'echo', uri: 'spotify:track:abc', positionMs: 61000, origen: {} });
    assert.equal(r.ok, true);
    assert.deepEqual(movidas.at(-1), { destino: 'member', origen: 'owner', uri: 'spotify:track:abc', deviceId: 'echo', positionMs: 61000 });
    // pausar el teléfono de la otra cuenta no se permite
    assert.equal((await pedir('spotify/mover', { deviceId: 'echo', uri: 'spotify:track:abc', origen: { owner: 'member' } })).status, 403);
    resultado = { ok: false, motivo: 'no-sono' };
    assert.match((await pedir('spotify/mover', { owner: 'member', deviceId: 'echo', uri: 'spotify:track:abc', origen: {} })).mensaje, /sigue donde estaba/);
});

test('version: cambia cuando se vuelve a compilar la página', async t => {
    const { mkdtempSync, writeFileSync, utimesSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'casita-dist-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html>');
    utimesSync(join(dir, 'index.html'), new Date(1000000), new Date(1000000));
    const pedir = await servidor(t, { staticDir: dir });
    const antes = (await pedir('version')).version;
    assert.ok(antes);
    utimesSync(join(dir, 'index.html'), new Date(2000000), new Date(2000000));
    assert.notEqual((await pedir('version')).version, antes);
});

test('una orden de música que funcionó avisa «musica» a las pantallas abiertas', async t => {
    const frescas = [];
    const spotify = { sharedProfiles: () => [], nowPlaying: async (id, _i, fresco) => { if (fresco) frescas.push(id); return null; }, devices: async () => [], async pause() { return null; } };
    const pedir = await servidor(t, { spotify });
    const corte = new AbortController();
    t.after(() => corte.abort());
    const res = await fetch(pedir.base + 'events', { headers: pedir.headers, signal: corte.signal });
    const lector = res.body.getReader(), texto = new TextDecoder();
    let leido = '';
    const espera = (async () => {
        while (!leido.includes('data: musica')) { const { value, done } = await lector.read(); if (done) break; leido += texto.decode(value); }
    })().catch(() => {});
    const pausa = await pedir('spotify/pause', {});
    assert.equal(pausa.status, 200, JSON.stringify(pausa));
    await Promise.race([espera, new Promise((_, no) => setTimeout(() => no(new Error('no llegó el aviso')), 2500))]);
    assert.match(leido, /data: musica/);
    // el segundo aviso sale con una lectura nueva de Spotify (no la guardada de antes de que reflejara la orden)
    await new Promise(r => setTimeout(r, 1900));
    assert.deepEqual(frescas, ['owner']);
});

test('mover al iPhone propio con Spotify dormido (502): no da error; abre Spotify en el iPhone o explica, y no pausa nada', async t => {
    const spotify = {
        sharedProfiles: () => ['member'], devices: async () => [{ id: 'iph', type: 'Smartphone' }],
        nowPlaying: async () => ({ device: { type: 'Speaker', id: 'echo' } }),
        async mover() { throw Object.assign(new Error('Spotify respondió con el error 502.'), { httpStatus: 502 }); },
        async transfer() { throw Object.assign(new Error('x'), { httpStatus: 502 }); },
    };
    const pedir = await servidor(t, { spotify });
    const desdePc = await pedir('spotify/mover', { deviceId: 'iph', uri: 'spotify:track:abc', positionMs: 5000, origen: { owner: 'member' } });
    assert.equal(desdePc.status, 200);
    assert.equal(desdePc.via, 'sin-avisos');   // sin avisos activados en la prueba
    pedir.headers['user-agent'] = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)';
    const desdeIphone = await pedir('spotify/mover', { deviceId: 'iph', uri: 'spotify:track:abc', origen: { owner: 'member' } });
    assert.deepEqual([desdeIphone.via, desdeIphone.url], ['abrir', 'https://open.spotify.com/track/abc']);
    // «Mi iPhone» con la canción de la Echo: tampoco falla
    const mio = await pedir('spotify/mi-iphone', { uri: 'spotify:track:abc', origen: { owner: 'member' }, positionMs: 1000 });
    assert.equal(mio.via, 'abrir');
});
