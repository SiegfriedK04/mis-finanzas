import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createSpotify, limpiarCola } from '../server/spotify.mjs';
import { createNotifier, createTelefonos, modeloTelefono } from '../server/notify.mjs';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { deviceCookies } from './fixtures/equipos.mjs';

const pista = (id, artista = 'Freya') => ({ type: 'track', uri: 'spotify:track:' + id, name: 'T' + id, artists: [{ name: artista }],
    album: { name: 'Mar', images: [{ url: 'foto' }] }, duration_ms: 20000 });

async function conectar(responder) {
    let tiempo = 1000;
    const llamadas = [], datos = new Map();
    const spotify = createSpotify({
        store: { getSetting: k => datos.get(k), setSetting: (k, v) => datos.set(k, v) },
        secret: 'prueba', env: { SPOTIFY_CLIENT_ID: 'prueba' }, now: () => tiempo, wait: async () => {},
        async fetchImpl(url, opciones) {
            const { pathname, searchParams } = new URL(url);
            if (pathname === '/api/token') return Response.json({ access_token: 'a', refresh_token: 'b', expires_in: 3600 });
            if (pathname === '/v1/me') return Response.json({ product: 'premium' });
            const ruta = pathname.slice(3);
            llamadas.push({ ruta, params: searchParams, ...opciones });
            const res = await responder(ruta, searchParams, opciones);
            return res instanceof Response ? res : res ? Response.json(res) : new Response(null, { status: 204 });
        },
    });
    await spotify.finish({ code: 'prueba', state: new URL(spotify.authUrl('a')).searchParams.get('state') });
    return { spotify, llamadas, avanzar: ms => tiempo += ms };
}

test('limpiarCola quita la actual del inicio y las repetidas seguidas', () => {
    const c = id => ({ uri: 'spotify:track:' + id });
    assert.deepEqual(limpiarCola([c(1), c(1), c(2), c(2), c(3), c(2)], 'spotify:track:1').map(x => x.uri),
        ['spotify:track:2', 'spotify:track:3', 'spotify:track:2']);
    assert.deepEqual(limpiarCola(Array(10).fill(c(1)), 'spotify:track:1'), []);
});

test('«A continuación» sale sin la canción actual repetida y vacía si solo estaba ella', async () => {
    let cola = Array(12).fill(pista(1)).concat([pista(2)]);
    const { spotify, avanzar } = await conectar(ruta => ruta.endsWith('/queue') ? { queue: cola }
        : { item: pista(1), is_playing: true, repeat_state: 'track' });
    assert.deepEqual((await spotify.nowPlaying('a')).queue.map(x => x.uri), ['spotify:track:2']);
    cola = Array(10).fill(pista(1));
    avanzar(6000);
    const s = await spotify.nowPlaying('a');
    assert.deepEqual(s.queue, []);
    assert.equal(s.repeat, 'track');
});

test('«Añadir parecidas» no repite entre llamadas, ni lo de la cola, ni lo que suena', async () => {
    const todas = Array.from({ length: 40 }, (_, i) => pista(100 + i));
    const { spotify, llamadas } = await conectar((ruta, params, op) => {
        if (ruta === '/me/player') return { item: pista(1) };
        if (ruta === '/me/player/queue' && op?.method !== 'POST') return { queue: [pista(100), pista(101)], currently_playing: pista(1) };
        if (ruta === '/search') return { tracks: { items: todas.slice(Number(params.get('offset')), Number(params.get('offset')) + 10) } };
    });
    const uris = [];
    for (let i = 0; i < 2; i++) {
        const r = await spotify.recomendar('a');
        assert.equal(r.queued, 10);
        uris.push(...llamadas.filter(l => l.method === 'POST').map(l => l.params.get('uri')).slice(uris.length));
    }
    assert.equal(new Set(uris).size, 20);
    assert.ok(!uris.includes('spotify:track:100') && !uris.includes('spotify:track:101') && !uris.includes('spotify:track:1'));
});

test('Sin canciones nuevas: lo dice, y a las 3 h vuelven a poder salir', async () => {
    const { spotify, avanzar } = await conectar(ruta => {
        if (ruta === '/me/player') return { item: pista(1) };
        if (ruta === '/search') return { tracks: { items: [pista(1), pista(2)] } };
    });
    assert.deepEqual((await spotify.recomendar('a')).titles, ['T2']);
    const vacio = await spotify.recomendar('a');
    assert.equal(vacio.queued, 0);
    assert.match(vacio.message, /Ya añadí todas las que encontré de este artista/);
    avanzar(3 * 3600000 + 1);
    assert.deepEqual((await spotify.recomendar('a')).titles, ['T2']);
});

test('Si la búsqueda no alcanza, completa con los álbumes del artista', async () => {
    const { spotify } = await conectar((ruta, params) => {
        if (ruta === '/me/player') return { item: pista(1) };
        if (ruta === '/search') return params.get('type') === 'artist' ? { artists: { items: [{ id: 'ART', name: 'Freya' }] } } : { tracks: { items: [pista(1)] } };
        if (ruta === '/artists/ART/albums') return { items: [{ id: 'AL' }] };
        if (ruta === '/albums/AL/tracks') return { items: [pista(7), pista(8), pista(1)] };
    });
    assert.deepEqual((await spotify.recomendar('a')).titles.sort(), ['T7', 'T8']);
});

// ── teléfono por perfil ──
test('El teléfono se anota por perfil solo desde un iPhone, se actualiza y se olvida', () => {
    const datos = new Map();
    let ahora = 1000;
    const t = createTelefonos({ store: { getSetting: (k, d) => datos.get(k) ?? d, setSetting: (k, v) => datos.set(k, v) }, now: () => ahora });
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
    assert.equal(modeloTelefono(ua), 'iPhone · iOS 18.2');
    assert.equal(t.anotar('owner', { ip: '100.124.201.1', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }), false);
    assert.equal(t.ver('owner'), null);
    assert.equal(t.anotar('owner', { ip: '100.124.201.1', userAgent: ua }), true);
    assert.equal(t.anotar('owner', { ip: '100.124.201.1', userAgent: ua }), false);   // no escribe de nuevo en menos de 1 min
    assert.equal(t.anotar('member', { ip: '192.168.1.40', userAgent: ua }), true);
    assert.deepEqual(t.ver('owner'), { modelo: 'iPhone · iOS 18.2', ip: '100.124.201.1', visto: 1000 });
    assert.equal(t.ver('member').ip, '192.168.1.40');
    ahora += 120000;
    t.anotar('owner', { ip: '127.0.0.1', userAgent: ua });   // sin IP útil: conserva la anterior
    assert.deepEqual(t.ver('owner'), { modelo: 'iPhone · iOS 18.2', ip: '100.124.201.1', visto: 121000 });
    t.recordarSpotify('owner', { id: 'cel', name: 'iPhone de G' });
    t.olvidar('owner');
    assert.equal(t.ver('owner'), null);
    assert.equal(t.spotify('owner'), null);
    assert.ok(t.ver('member'));
});

async function servidor(t, { spotify, avisos } = {}) {
    const store = openStore(':memory:');
    const env = { APP_SECRET: 'prueba', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org', TAILSCALE_HOST: 'test.ts.net' };
    const notifier = createNotifier({ store, secret: env.APP_SECRET, send: async (sub, payload) => { avisos?.push(JSON.parse(payload)); } });
    const app = createApp({ store, env, spotify, notifier });
    const srv = createServer(app.handle);
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    t.after(() => { srv.close(); store.db.close(); });
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    const headers = { 'content-type': 'application/json' };
    await fetch(base + 'auth/setup', { method: 'POST', headers, body: JSON.stringify({ user: 'local', password: 'testing-only-123' }) });
    Object.assign(headers, { cookie: deviceCookies(store)('owner'), 'tailscale-user-login': 'owner@example.org',
        'x-forwarded-for': '100.65.0.1', 'x-forwarded-host': 'test.ts.net' });
    const pedir = async (ruta, { body, metodo, ua } = {}) => {
        const res = await fetch(base + ruta, { headers: { ...headers, ...(ua ? { 'user-agent': ua } : {}) }, method: metodo || (body ? 'POST' : 'GET'), body: body ? JSON.stringify(body) : undefined });
        return { status: res.status, ...await res.json() };
    };
    return { pedir, store, notifier };
}
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

test('La API aprende el iPhone del perfil y permite olvidarlo', async t => {
    const { pedir } = await servidor(t, {});
    assert.equal((await pedir('telefono')).telefono, null);
    await pedir('telefono', { ua: IPHONE });
    const r = await pedir('telefono', { ua: IPHONE });
    assert.equal(r.telefono.ip, '100.65.0.1');
    assert.equal(r.esteEquipo, true);
    assert.equal((await pedir('telefono', { metodo: 'DELETE', ua: 'curl' })).ok, true);
    assert.equal((await pedir('telefono')).telefono, null);
});

function spotifyFalso({ aparatos, uri = 'spotify:track:abc123' }) {
    const llamadas = [];
    return { llamadas, connected: () => true, devices: async () => aparatos, transfer: async (p, id) => { llamadas.push(['transfer', id]); return { ok: true }; },
        nowPlaying: async () => ({ title: 'x', uri, playing: true, device: { id: 'pc', type: 'Computer' } }), sharedProfiles: () => [], sharedProfile: () => null };
}

test('Mi iPhone: si Spotify lo ve, se transfiere y se recuerda', async t => {
    const spotify = spotifyFalso({ aparatos: [{ id: 'pc', type: 'Computer', name: 'PC' }, { id: 'cel', type: 'Smartphone', name: 'iPhone' }] });
    const { pedir } = await servidor(t, { spotify });
    const objetivos = await pedir('spotify/targets');
    assert.equal(objetivos.devices.find(d => d.id === 'cel').name, 'Mi iPhone');
    assert.equal(objetivos.telefono.enSpotify, true);
    const r = await pedir('spotify/mi-iphone', { body: {} });
    assert.equal(r.via, 'spotify');
    assert.deepEqual(spotify.llamadas, [['transfer', 'cel']]);
});

test('Mi iPhone: elegir un Smartphone lo recuerda aunque haya dos', async t => {
    const spotify = spotifyFalso({ aparatos: [{ id: 'c1', type: 'Smartphone', name: 'Otro' }, { id: 'c2', type: 'Smartphone', name: 'Mío' }] });
    const { pedir } = await servidor(t, { spotify });
    await pedir('spotify/transfer', { body: { deviceId: 'c2' } });
    const objetivos = await pedir('spotify/targets');
    assert.deepEqual(objetivos.devices.filter(d => d.miIphone).map(d => d.id), ['c2']);
    await pedir('spotify/mi-iphone', { body: {} });
    assert.deepEqual(spotify.llamadas.at(-1), ['transfer', 'c2']);
});

test('Mi iPhone sin aparecer en Spotify: abre el enlace desde el iPhone y avisa al teléfono desde la PC', async t => {
    const avisos = [];
    const spotify = spotifyFalso({ aparatos: [{ id: 'pc', type: 'Computer', name: 'PC' }] });
    const { pedir, notifier } = await servidor(t, { spotify, avisos });
    const objetivos = await pedir('spotify/targets');
    assert.equal(objetivos.telefono.enSpotify, false);
    const abrir = await pedir('spotify/mi-iphone', { body: {}, ua: IPHONE });
    assert.equal(abrir.via, 'abrir');
    assert.equal(abrir.url, 'https://open.spotify.com/track/abc123');
    // desde la PC y sin avisos activados
    const sin = await pedir('spotify/mi-iphone', { body: {} });
    assert.equal(sin.via, 'sin-avisos');
    assert.match(sin.mensaje, /avisos/);
    // con avisos activados en un teléfono
    notifier.subscribe('owner', { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'p', auth: 'a' } }, 'iPhone');
    notifier.setPrefs('owner', { enabled: true });
    const aviso = await pedir('spotify/mi-iphone', { body: {} });
    assert.equal(aviso.via, 'aviso');
    assert.equal(avisos.at(-1).body, 'Toca para abrir Spotify');
    // el aviso abre el reproductor de Casita con el enlace de Spotify para tocarlo ahí
    assert.equal(avisos.at(-1).url, '/#entretenimiento?vista=musica&cancion=1&abrir=' + encodeURIComponent('https://open.spotify.com/track/abc123'));
    assert.deepEqual(spotify.llamadas, []);
});
