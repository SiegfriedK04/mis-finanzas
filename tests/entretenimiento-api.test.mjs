// Rutas de Entretenimiento: permisos, pedidos con aprobación y que el navegador nunca mande campos libres a Sonarr/Radarr.
import test from 'node:test';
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
    const app = createApp({ store, env, media: fakeMedia(calls), assistant: { ask: async () => ({ answer: 'ok' }) }, ...extra });
    const srv = createServer(app.handle);
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    t.after(() => { srv.close(); store.db.close(); });
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    let cookie = '';
    async function request(who, path, method = 'GET', body) {
        const headers = { 'content-type': 'application/json', cookie, ...(who ? { 'tailscale-user-login': who + '@example.org', 'x-forwarded-for': who === 'owner' ? '100.65.0.1' : '100.65.0.2', 'x-forwarded-host': 'test.ts.net' } : {}) };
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
        apps: async () => [{ id: 'netflix', name: 'Netflix' }, { id: 'spotify-beehive', name: 'Spotify - Music and Podcasts' }],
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
        nowPlaying: async profile => profile === 'casa' ? { title: 'Canción', artists: [], playing: true } : null,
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
