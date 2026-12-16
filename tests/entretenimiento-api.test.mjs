// Rutas de Entretenimiento: permisos, pedidos con aprobación y que el navegador nunca mande campos libres a Sonarr/Radarr.
import test from 'node:test';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';

function fakeMedia(calls) {
    const arr = name => ({
        series: async () => [{ id: 1, title: 'Serie', status: 'Lista para ver' }], movies: async () => [{ id: 2, title: 'Película', status: 'Falta' }],
        search: async term => [{ title: 'Resultado ' + term, tvdbId: 10, tmdbId: 20 }],
        calendar: async range => [{ title: 'Estreno', ...range }],
        queue: async () => [{ title: 'En cola', status: 'Bajando 40 %' }],
        add: async input => { calls.push([name, input]); return { title: 'Agregada', status: 'Buscando…' }; },
    });
    return {
        sonarr: arr('sonarr'), radarr: arr('radarr'),
        qbittorrent: { torrents: async () => [{ name: 'x', hash: 'a'.repeat(40) }], pause: async hash => { calls.push(['pause', hash]); return { ok: true }; },
            resume: async () => ({ ok: true }), remove: async (hash, options) => { calls.push(['remove', hash, options]); return { ok: true }; } },
        jellyfin: { resume: async () => [], latest: async () => [] },
        bazarr: { wanted: async () => [] },
        status: async () => ({ sonarr: { configured: true, ok: false, error: 'No responde en 127.0.0.1:8989' }, radarr: { configured: false, ok: false } }),
    };
}

async function setup(t, extraEnv = {}, extra = {}) {
    const store = openStore(':memory:');
    const calls = [];
    const env = { APP_SECRET: 'testing', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org', HOME_EMAIL: 'home@example.org', TAILSCALE_HOST: 'test.ts.net',
        SONARR_ROOT_FOLDER: 'D:\\Series', SONARR_QUALITY_PROFILE: '4', ...extraEnv };
    // sin la caché de 4 s de now-playing: las pruebas cambian lo que suena entre una consulta y otra
    const app = createApp({ store, env, media: fakeMedia(calls), assistant: { ask: async () => ({ answer: 'ok' }) }, musicaCacheMs: 0, ...extra });
    const srv = createServer(app.handle);
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    t.after(() => { srv.close(); store.db.close(); });
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    let cookie = '';
    const device = deviceCookies(store);
    async function request(who, path, method = 'GET', body) {
        const headers = { 'content-type': 'application/json', cookie: withDevice(cookie, who && device(who)), ...(who ? { 'tailscale-user-login': who + '@example.org', 'x-forwarded-for': who === 'owner' ? '100.65.0.1' : '100.65.0.2', 'x-forwarded-host': 'test.ts.net' } : {}) };
        const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
        if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
        return { status: res.status, body: await res.json().catch(() => null) };
    }
    assert.equal((await request(null, 'auth/setup', 'POST', { user: 'local', password: 'testing-only-123' })).status, 200);
    return { request, calls };
}

test('el estado de los servicios solo dice configurado/funciona; el detalle del error es para el administrador', async t => {
    const { request } = await setup(t);
    const owner = await request('owner', 'media/status');
    assert.equal(owner.status, 200);
    assert.deepEqual(owner.body.services.sonarr, { configured: true, ok: false, error: 'No responde en 127.0.0.1:8989' });
    const member = await request('member', 'media/status');
    assert.deepEqual(member.body.services.sonarr, { configured: true, ok: false });
    assert.equal(member.body.admin, false);
});

test('el administrador agrega directo y solo con los campos del servidor', async t => {
    const { request, calls } = await setup(t);
    const added = await request('owner', 'media/series', 'POST', { tvdbId: 10, title: 'Serie', rootFolderPath: 'C:\\Windows', monitored: false });
    assert.equal(added.status, 200);
    assert.deepEqual(calls, [['sonarr', { tvdbId: 10, rootFolderPath: 'D:\\Series', qualityProfileId: 4 }]]);
    const movie = await request('owner', 'media/movies', 'POST', { tmdbId: 20 });
    assert.equal(movie.status, 400);
    assert.match(movie.body.error, /RADARR_ROOT_FOLDER/);
});

test('los demás piden un título y queda esperando el OK del administrador', async t => {
    const { request, calls } = await setup(t);
    assert.deepEqual((await request('member', 'media/series', 'POST', { tvdbId: 10, title: 'Serie' })).body, { requested: true });
    await request('member', 'media/series', 'POST', { tvdbId: 10, title: 'Serie' });
    assert.equal(calls.length, 0);
    const mine = await request('member', 'media/requests');
    assert.equal(mine.body.length, 1, 'un pedido repetido no se duplica');
    assert.equal((await request('member', `media/requests/${mine.body[0].id}/approve`, 'POST', {})).status, 403);
    const approved = await request('owner', `media/requests/${mine.body[0].id}/approve`, 'POST', {});
    assert.equal(approved.body.state, 'approved');
    assert.deepEqual(calls[0], ['sonarr', { tvdbId: 10, rootFolderPath: 'D:\\Series', qualityProfileId: 4 }]);
});

test('descargas y cuarentena son solo del administrador; borrar nunca borra archivos', async t => {
    const { request, calls } = await setup(t);
    const hash = 'a'.repeat(40);
    assert.equal((await request('member', 'media/torrents')).status, 403);
    assert.equal((await request('member', 'media/series/queue')).status, 403);
    assert.equal((await request('owner', 'media/torrents')).status, 200);
    assert.equal((await request('owner', `media/torrents/${hash}/pause`, 'POST', {})).status, 200);
    assert.equal((await request('owner', `media/torrents/${hash}`, 'DELETE', {})).status, 200);
    assert.deepEqual(calls.at(-1), ['remove', hash, { deleteFiles: false }]);
    assert.equal((await request('owner', 'media/torrents/zzz/pause', 'POST', {})).status, 404);
    const sweep = await request('owner', 'media/sweep', 'POST', {});
    assert.equal(sweep.status, 400);
    assert.match(sweep.body.error, /MEDIA_DOWNLOADS/);
});

test('búsqueda y calendario validan lo que llega', async t => {
    const { request } = await setup(t);
    assert.equal((await request('member', 'media/movies/search?term=a')).status, 400);
    assert.equal((await request('member', 'media/movies/search?term=Dune')).body[0].title, 'Resultado Dune');
    assert.equal((await request('member', 'media/series/calendar?from=2026-12-01&to=2026-12-31')).status, 200);
    assert.equal((await request('member', 'media/series/calendar?from=ayer&to=hoy')).status, 400);
});

function fakeSpotify(log, seen) {
    return {
        devices: async () => seen.slice(),
        playPlaylist: async (profile, uri, deviceId) => { log.push(['play', uri, deviceId]); return { ok: true }; },
        transfer: async (profile, deviceId) => { log.push(['transfer', deviceId]); return { ok: true }; },
    };
}

test('Poner ofrece los aparatos de Spotify, las TV LG y avisa de Alexa sin vincular', async t => {
    const log = [], seen = [{ id: 'pc', name: 'PC de la sala', type: 'Computer', active: false }];
    const devices = { overview: async () => ({ devices: [{ id: 'tv1', name: 'TV LG', remote: true, online: true }, { id: 'ac', name: 'Aire', remote: false }] }) };
    const { request } = await setup(t, {}, { spotify: fakeSpotify(log, seen), devices });
    const { status, body } = await request('owner', 'spotify/targets');
    assert.equal(status, 200);
    assert.deepEqual(body.devices.map(d => d.id), ['pc']);
    assert.deepEqual(body.tvs, [{ id: 'tv1', name: 'TV LG', online: true }]);
    assert.deepEqual(body.alexas, []);   // sin AdGuard configurado no se inventa nada
});

test('abrir en la TV lanza la app de Spotify, espera a que aparezca y pone la lista ahí', async t => {
    const log = [], seen = [], acts = [];
    const devices = {
        apps: async (id, force, opciones) => {
            assert.equal(force, false);
            assert.equal(opciones.iconos, false);
            return [{ id: 'netflix', name: 'Netflix' }, { id: 'spotify-beehive', name: 'Música' }];
        },
        act: async input => { acts.push(input); seen.push({ id: 'tvspot', name: 'TV LG', type: 'TV', active: false }); return { ok: true }; },
    };
    const { request } = await setup(t, {}, { spotify: fakeSpotify(log, seen), devices });
    const { status, body } = await request('owner', 'spotify/tv', 'POST', { entityId: 'tv1', uri: 'spotify:playlist:abc123' });
    assert.equal(status, 200);
    assert.equal(body.device.id, 'tvspot');
    assert.deepEqual(acts, [{ entity_id: 'tv1', action: 'launch', value: 'spotify-beehive', confirmed: true }]);
    assert.deepEqual(log, [['play', 'spotify:playlist:abc123', 'tvspot']]);
});

test('aparatos de otra cuenta: los compartidos se usan con esa cuenta y las Echo ponen música con su propio Spotify', async t => {
    const log = [];
    const spotify = {
        sharedProfile: () => 'casa',
        devices: async profile => profile === 'casa' ? [{ id: 'tv', name: 'TV LG', type: 'TV', active: false }] : [{ id: 'cel', name: 'iPhone', type: 'Smartphone', active: true }],
        nowPlaying: async profile => profile === 'casa' ? { title: 'Canción', artists: [], playing: true, device: { id: 'tv', name: 'TV LG', type: 'TV' } } : null,
        playPlaylist: async (profile, uri, deviceId) => { log.push(['playlist', profile, deviceId]); return { ok: true }; },
        pause: async profile => { log.push(['pause', profile]); return { ok: true }; },
    };
    const alexa = {
        status: () => ({ connected: true }),
        devices: async () => [{ serial: 'E1', name: 'Echo de la sala', online: true }],
        playMusic: async (serial, phrase) => { log.push(['alexa', serial, phrase]); return { ok: true }; },
    };
    const { request } = await setup(t, {}, { spotify, alexa });
    const targets = (await request('owner', 'spotify/targets')).body;
    assert.deepEqual(targets.devices.map(d => [d.id, !!d.shared]), [['cel', false], ['tv', true]]);
    assert.deepEqual(targets.echos.map(e => e.serial), ['E1']);
    // en la cuenta propia no suena nada: se ve lo de la cuenta compartida, marcado
    assert.equal((await request('owner', 'spotify/now-playing')).body.shared, true);
    await request('owner', 'spotify/playlist', 'POST', { uri: 'spotify:playlist:abc', deviceId: 'tv', shared: true });
    await request('owner', 'spotify/playlist', 'POST', { uri: 'spotify:playlist:abc', deviceId: 'cel' });
    await request('owner', 'spotify/pause', 'POST', { shared: true });
    await request('owner', 'alexa/music', 'POST', { serial: 'E1', phrase: 'la lista Mañanas' });
    assert.equal(log[0][1], 'casa'); assert.equal(log[0][2], 'tv');
    assert.notEqual(log[1][1], 'casa');
    assert.deepEqual(log[2], ['pause', 'casa']);
    assert.deepEqual(log[3], ['alexa', 'E1', 'la lista Mañanas']);
});

// Dos perfiles comparten: cada uno ve lo que suena en los aparatos de la casa del otro, nunca su teléfono.
test('TV y Echo de cualquier perfil, sin teléfonos, con respaldo de Alexa y registro seguro', async t => {
    const logs = [];
    let type = 'TV', own = null;
    const spotify = {
        connected: () => true,
        devices: async id => id === 'owner' ? [] : [{ id: 'otro', type }],
        nowPlaying: async id => {
            if (id === 'owner') return own;
            if (!type) throw Error('detalle privado');
            return { title: 'Otra', playing: true, device: { type } };
        },
    };
    const alexa = { status: () => ({ connected: true }), devices: async () => [{ online: true, serial: '1', name: 'Sala' }],
        nowPlaying: async () => ({ state: 'PLAYING', title: 'Radio', artist: 'Grupo' }) };
    const { request } = await setup(t, {}, { spotify, alexa, log: { error: msg => logs.push(msg) } });
    const now = async () => (await request('owner', 'spotify/now-playing')).body;
    for (type of ['TV', 'Speaker', 'CastAudio', 'AVR']) {
        assert.equal((await now()).title, 'Otra');
        assert.equal((await request('owner', 'spotify/targets')).body.devices[0].readOnly, undefined);   // la TV y la Echo son de todos
    }
    own = { title: 'Propia', playing: true };
    assert.equal((await now()).title, 'Propia');
    own = null;
    type = 'Smartphone';
    assert.equal((await now()).serial, '1');
    assert.deepEqual((await request('owner', 'spotify/targets')).body.devices, []);
    type = null;
    assert.equal((await now()).title, 'Radio');
    assert.deepEqual(logs, ['Música · falló la consulta de reproducción Spotify (error de conexión o del servicio)']);
});

function twoSharers(log, { ownPlaying = null, housePhone = false } = {}) {
    const lists = {
        casa: [{ id: 'echo', name: 'Echo Dot de Stephany', type: 'Speaker', active: !housePhone }, { id: 'iphone-s', name: 'iPhone de Stephany', type: 'Smartphone', active: housePhone }],
        otro: [{ id: 'tv2', name: 'TV del cuarto', type: 'TV', active: false }],
    };
    const playback = {
        casa: { title: 'Canción de la casa', artists: ['Banda'], playing: true, device: housePhone ? lists.casa[1] : lists.casa[0] },
        otro: null,
    };
    return {
        sharedProfiles: () => ['casa', 'otro'],
        devices: async profile => lists[profile] || [{ id: 'cel', name: 'Mi iPhone', type: 'Smartphone', active: true }],
        nowPlaying: async profile => profile in playback ? playback[profile] : ownPlaying,
        pause: async profile => { log.push(['pause', profile]); return { ok: true }; },
        playPlaylist: async (profile, uri, deviceId) => { log.push(['playlist', profile, deviceId]); return { ok: true }; },
    };
}

test('compartir entre perfiles: se ve lo que suena en la Echo del otro perfil, aunque la cuenta propia tenga algo en pausa', async t => {
    const log = [];
    const { request } = await setup(t, {}, { spotify: twoSharers(log, { ownPlaying: { title: 'Pausada', artists: [], playing: false, device: { id: 'cel', type: 'Smartphone' } } }) });
    const now = (await request('owner', 'spotify/now-playing')).body;
    assert.equal(now.title, 'Canción de la casa');
    assert.equal(now.shared, true);
    assert.equal(now.owner, 'casa');
    // por nombre de la Echo (el panel de Alexa lo pide así cuando Alexa no sabe qué suena)
    const echo = (await request('owner', 'spotify/now-playing?device=' + encodeURIComponent('Echo Dot de Stephany'))).body;
    assert.equal(echo.title, 'Canción de la casa');
    assert.equal(echo.owner, 'casa');
    assert.equal((await request('owner', 'spotify/now-playing?device=Cocina')).body.playing, null);
    // destinos: los aparatos de la casa de los dos perfiles, nunca el teléfono ajeno
    const targets = (await request('owner', 'spotify/targets')).body.devices;
    assert.deepEqual(targets.map(d => [d.id, d.owner ?? null]), [['cel', null], ['echo', 'casa'], ['tv2', 'otro']]);
    // los controles van con la cuenta del dueño del aparato
    await request('owner', 'spotify/pause', 'POST', { shared: true, owner: 'casa' });
    await request('owner', 'spotify/playlist', 'POST', { uri: 'spotify:playlist:abc', deviceId: 'tv2', shared: true, owner: 'otro' });
    assert.deepEqual(log, [['pause', 'casa'], ['playlist', 'otro', 'tv2']]);
    // un dueño que no comparte no se puede usar
    await request('owner', 'spotify/pause', 'POST', { shared: true, owner: 'nadie' });
    assert.notEqual(log.at(-1)[1], 'nadie');
});

test('compartir entre perfiles: lo que suena en el teléfono del otro perfil no se ve ni se controla', async t => {
    const log = [];
    const { request } = await setup(t, {}, { spotify: twoSharers(log, { housePhone: true }) });
    assert.equal((await request('owner', 'spotify/now-playing')).body.playing, null);
    assert.equal((await request('owner', 'spotify/now-playing?device=' + encodeURIComponent('iPhone de Stephany'))).body.playing, null);
    const pause = await request('owner', 'spotify/pause', 'POST', { shared: true, owner: 'casa' });
    assert.equal(pause.status, 403);
    const phone = await request('owner', 'spotify/playlist', 'POST', { uri: 'spotify:playlist:abc', deviceId: 'iphone-s', shared: true, owner: 'casa' });
    assert.equal(phone.status, 403);
    assert.deepEqual(log, []);
});

// Regla de Gabriel (13-dic): la TV y las Echo de la otra cuenta se controlan sin que esa persona active «Compartir»;
// su teléfono nunca.
test('los aparatos de la casa de la otra cuenta se usan sin compartir; el teléfono ajeno no', async t => {
    const log = [];
    const lists = {
        owner: [{ id: 'mio', name: 'iPhone de Gabriel', type: 'Smartphone', active: true }],
        member: [{ id: 'echo-s', name: 'Echo Dot de Stephany', type: 'Speaker', active: false }, { id: 'iphone-s', name: 'iPhone de Stephany', type: 'Smartphone', active: false }],
    };
    const spotify = {
        connected: () => true,
        sharedProfiles: () => [],   // nadie activó «Compartir»
        devices: async profile => lists[profile] || [],
        nowPlaying: async () => null,
        playPlaylist: async (profile, uri, deviceId) => { log.push(['playlist', profile, deviceId]); return { ok: true }; },
        transfer: async (profile, deviceId) => { log.push(['transfer', profile, deviceId]); return { ok: true }; },
    };
    const { request } = await setup(t, {}, { spotify });
    const targets = (await request('owner', 'spotify/targets')).body.devices;
    assert.deepEqual(targets.map(d => [d.id, d.owner ?? null, d.readOnly ?? null]), [['mio', null, null], ['echo-s', 'member', null]]);
    const ok = await request('owner', 'spotify/playlist', 'POST', { uri: 'spotify:track:abc', deviceId: 'echo-s', shared: true, owner: 'member' });
    assert.equal(ok.status, 200);
    const phone = await request('owner', 'spotify/transfer', 'POST', { deviceId: 'iphone-s', shared: true, owner: 'member' });
    assert.equal(phone.status, 403);
    assert.deepEqual(log, [['playlist', 'member', 'echo-s']]);
});

// La Echo en pausa por Spotify sigue mostrándose (con su carátula) aunque Alexa todavía diga «sonando»;
// sin nada en ningún aparato, se devuelve lo último que sonó para ese perfil.
test('pausa en la Echo de la otra cuenta: manda Spotify sobre Alexa, y luego queda la última canción', async t => {
    let estado = 'pausa';
    const echo = { id: 'echo-s', name: 'Echo Dot de Stephany', type: 'Speaker', volume: 30 };
    const spotify = {
        connected: () => true,
        sharedProfiles: () => [],
        devices: async () => [],
        nowPlaying: async profile => profile !== 'member' || estado === 'nada' ? null
            : { title: 'eros', artists: ['Alleh'], uri: 'spotify:track:eros', image: 'https://i.scdn.co/x', playing: estado === 'sonando', device: echo },
    };
    const alexa = { status: () => ({ connected: true }), devices: async () => [{ online: true, serial: 'S1', name: 'Echo Dot de Stephany' }],
        nowPlaying: async () => estado === 'nada' ? null : { state: 'PLAYING', title: 'eros', artist: 'Alleh' } };
    const { request } = await setup(t, {}, { spotify, alexa });
    const now = async () => (await request('owner', 'spotify/now-playing')).body;
    const pausada = await now();
    assert.equal(pausada.playing, false);
    assert.equal(pausada.image, 'https://i.scdn.co/x');
    assert.equal(pausada.owner, 'member');
    estado = 'sonando';
    assert.equal((await now()).playing, true);
    estado = 'nada';
    const vacia = await now();
    assert.equal(vacia.playing, null);
    assert.equal(vacia.last.title, 'eros');
    assert.equal(vacia.last.uri, 'spotify:track:eros');
    assert.equal(vacia.last.deviceId, 'echo-s');            // para «Ponerla otra vez» en el mismo aparato
    assert.equal(vacia.last.owner, 'member');
    assert.equal((await request('member', 'spotify/now-playing')).body.last ?? null, null);   // cada perfil tiene la suya
});

test('now-playing reutiliza la respuesta unos segundos y una orden la invalida', async t => {
    let consultas = 0;
    const spotify = { connected: () => true, sharedProfiles: () => [], devices: async () => [], control: async () => ({ ok: true }),
        nowPlaying: async () => { consultas++; return { title: 'eros', artists: [], uri: 'spotify:track:eros', playing: true, device: { id: 'pc', name: 'PC', type: 'Computer' } }; } };
    const { request } = await setup(t, {}, { spotify, musicaCacheMs: 60000 });
    await request('owner', 'spotify/now-playing');
    const porConsulta = consultas;                           // una por cada cuenta de la casa, en paralelo
    assert.ok(porConsulta >= 1);
    await Promise.all([request('owner', 'spotify/now-playing'), request('owner', 'spotify/now-playing')]);
    assert.equal(consultas, porConsulta);
    await request('owner', 'spotify/control', 'POST', { action: 'pause' });
    await request('owner', 'spotify/now-playing');
    assert.equal(consultas, 2 * porConsulta);
});
