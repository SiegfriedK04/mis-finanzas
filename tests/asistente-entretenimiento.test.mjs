import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createAiRouter } from '../server/ai-router.mjs';

function setup(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const calls = [];
    const record = (name, result) => async (...args) => { calls.push([name, ...args]); return result; };
    const spotify = {
        pause: record('pause'), play: record('play'), next: record('next'), previous: record('previous'),
        search: record('search', { playlists: [{ title: 'Mañanas', uri: 'spotify:playlist:abc' }] }),
        devices: record('devices', [{ id: 'pc', name: 'PC' }, { id: 'tv', type: 'TV' }, { id: 'echo', name: 'Echo Dot' }]),
        playPlaylist: record('playlist'), nowPlaying: record('track', { title: 'Luz', artists: ['Sol'], playing: true }),
    };
    const alexa = {
        devices: async () => [{ serial: 'apagada', online: false }, { serial: 'sala', online: true }],
        volume: record('volume'), say: record('say'),
        nowPlaying: record('echo', { state: 'PLAYING', title: 'Flor', artist: 'Mar', volume: 35 }),
    };
    const media = {
        radarr: { search: record('movies', [{ title: 'Dune', year: 2021, tmdbId: 42 }]), add: record('movie') },
        sonarr: { search: record('series', [{ title: 'The Bear', year: 2022, tvdbId: 15 }]), add: record('show') },
    };
    const env = { SONARR_ROOT_FOLDER: '/series', SONARR_QUALITY_PROFILE: '2', RADARR_ROOT_FOLDER: '/cine', RADARR_QUALITY_PROFILE: '3' };
    const assistant = createOllamaAssistant({ store, media, spotify, alexa, env, fetchImpl: record('modelo') });
    const external = { name: 'Simulado', available: () => true, ask: record('externo', { answer: 'externo' }) };
    const router = createAiRouter({ store, assistant, providers: { fast: [external], cli: [external] } });
    const ask = async (question, profile = 'owner', mode = 'fast') => {
        const reply = await store.asProfile(profile, () => router.ask({ question, profile, mode }));
        assert.equal(reply.provider, /sonando|suena/i.test(question) ? 'Casita · al instante' : 'Reglas locales');
        assert.equal(reply.route, 'local');
        return reply.answer;
    };
    return { ask, store, calls, spotify, alexa, media, assistant, env };
}

for (const [command, first, second] of [
    ['pause', 'pausa la música', 'Casita, pausa musica.'],
    ['play', 'sigue la música', 'reanuda la musica'],
    ['next', 'siguiente canción', 'ponme la siguiente cancion'],
    ['previous', 'la anterior', 'vuelve a la canción anterior'],
]) {
    test('Spotify por perfil · ' + first, async t => {
        const { ask, calls } = setup(t);
        await ask(first, 'owner', 'deep');
        await ask(second, 'member');
        assert.deepEqual(calls, [[command, 'owner'], [command, 'member']]);
    });
}

test('Listas en la TV y Alexa con el aparato y la cuenta solicitados', async t => {
    const { ask, calls, spotify } = setup(t);
    for (const [question, term, device] of [
        ['pon mi lista de la mañana en la TV', 'mañana', 'tv'],
        ['ponme la lista Mañanas en la televisión', 'Mañanas', 'tv'],
        ['pon la lista Mañanas en la Alexa', 'Mañanas', 'echo'],
        ['ponme la playlist Mañanas en Alexa', 'Mañanas', 'echo'],
    ]) {
        assert.match(await ask(question, 'member'), /Mañanas/);
        assert.deepEqual(calls.splice(0), [['search', 'member', term], ['devices', 'member'], ['playlist', 'member', 'spotify:playlist:abc', device]]);
    }
    spotify.devices = async () => [{ id: 'pc', name: 'PC' }];
    assert.match(await ask('pon la lista Mañanas en la TV'), /Entretenimiento.*Poner.*TV/);
    assert.match(await ask('pon la lista Mañanas en Alexa'), /Vincula/);
    assert.ok(calls.every(([key]) => key === 'search'));
});

test('Alexa ajusta el volumen por pasos o directamente, respetando los límites', async t => {
    const { ask, calls, alexa } = setup(t);
    for (const [phrase, expected] of [
        ['sube el volumen de la Alexa', 45], ['súbele el volumen a Alexa', 45],
        ['baja el volumen de la Alexa', 25], ['bájale el volumen a Alexa', 25],
        ['volumen de Alexa a 30', 30], ['pon el volumen de la Alexa al 0%', 0],
    ]) {
        await ask(phrase);
        const change = ['volume', 'sala', expected];
        assert.deepEqual(calls.splice(0), expected === 45 || expected === 25 ? [['echo', 'sala'], change] : [change]);
    }
    for (const [current, verb, expected] of [[98, 'sube', 100], [3, 'baja', 0]]) {
        alexa.nowPlaying = async () => ({ volume: current });
        await ask(verb + ' el volumen de Alexa');
        assert.deepEqual(calls.pop(), ['volume', 'sala', expected]);
    }
    alexa.nowPlaying = async () => ({ volume: null });
    await ask('sube el volumen de Alexa');
    await ask('volumen de Alexa a 110');
    assert.deepEqual(calls, []);
});

test('Alexa distingue mensajes de anuncios y conserva el dictado', async t => {
    const { ask, calls } = setup(t);
    for (const [phrase, text, announce] of [
        ['Alexa di ¡Buen día!', '¡Buen día!', false], ['Alexa, di: apaga la TV', 'apaga la TV', false],
        ['anuncia en la Alexa que ya llegué', 'ya llegué', true], ['Alexa, anuncia que gasté 30', 'gasté 30', true],
    ]) {
        await ask(phrase);
        assert.deepEqual(calls.pop(), ['say', 'sala', text, announce]);
    }
});

test('Qué suena prioriza Spotify activo y consulta Alexa si está en pausa o falla', async t => {
    const { ask, spotify } = setup(t);
    assert.match(await ask('¿qué está sonando?'), /Luz.*Sol.*Spotify/);
    spotify.nowPlaying = async () => ({ title: 'Otra', playing: false });
    assert.match(await ask('que cancion suena ahora'), /Flor.*Mar.*Alexa/);
    spotify.nowPlaying = async () => { throw Error('interno'); };
    assert.match(await ask('¿Qué suena?'), /Flor.*Alexa/);
});

test('Administrador confirma una sola vez y solo usa la configuración del servidor', async t => {
    const { ask, calls } = setup(t);
    assert.match(await ask('pide la película Dune'), /confirmo/);
    assert.deepEqual(calls, [['movies', 'Dune']]);
    await ask('confirmo', 'member');
    await ask('confirmo');
    await ask('confirmo');
    assert.deepEqual(calls.slice(1), [['movie', { tmdbId: 42, rootFolderPath: '/cine', qualityProfileId: 3 }]]);
    assert.match(await ask('agrega la serie The Bear'), /confirmo/);
    assert.deepEqual(calls.at(-1), ['series', 'The Bear']);
    await ask('confirmo');
    assert.deepEqual(calls.at(-1), ['show', { tvdbId: 15, rootFolderPath: '/series', qualityProfileId: 2 }]);
});

test('El otro perfil solo deja pedidos pendientes sin duplicados', async t => {
    const { ask, store, calls } = setup(t);
    for (const phrase of ['agrega la pelicula Dune', 'pide la película Dune', 'pídeme la serie The Bear'])
        assert.match(await ask(phrase, 'member'), /pendiente/);
    const rows = store.getSetting('media:requests');
    assert.deepEqual(rows.map(({ kind, ref, profile, state }) => [kind, ref, profile, state]),
        [['movies', 42, 'member', 'pending'], ['series', 15, 'member', 'pending']]);
    assert.ok(calls.every(([key]) => ['movies', 'series'].includes(key)));
});

test('Las opciones por año o número y la cancelación respetan el perfil', async t => {
    const { ask, media, calls, store } = setup(t);
    media.radarr.search = async () => [{ title: 'Dune', year: 1984, tmdbId: 1 }, { title: 'Dune', year: 2021, tmdbId: 2 }];
    assert.match(await ask('pide la película Dune'), /Cuál.*Dune \(1984\).*Dune \(2021\)/s);
    await ask('pide la película Dune', 'member');
    await ask('opción 2', 'member');
    assert.equal(store.getSetting('media:requests')[0].ref, 2);
    assert.match(await ask('la de 1984'), /1984.*confirmo/);
    await ask('cancelar');
    await ask('confirmo');
    assert.deepEqual(calls, []);
});

test('Servicios ausentes o con fallos dan instrucciones sin filtrar errores', async t => {
    const { ask, store, spotify, media, alexa } = setup(t);
    const empty = createOllamaAssistant({ store });
    for (const [question, name] of [['pausa la música', /Spotify/], ['Alexa di Hola', /Alexa/], ['pide la serie Sol', /Sonarr/]])
        assert.match((await store.asProfile('member', () => empty.local({ question }))).answer, name);
    spotify.pause = alexa.say = media.radarr.search = async () => { throw Error('detalle técnico'); };
    for (const phrase of ['pausa la música', 'Alexa di hola', 'pide la película Dune'])
        assert.doesNotMatch(await ask(phrase), /detalle técnico/);
});

test('Los comentarios sobre entretenimiento no son órdenes', async t => {
    const { assistant, calls } = setup(t);
    for (const question of ['me gusta la música de la mañana', 'Alexa dijo hola', '¿Cómo se pausa la música?', 'vi la película Dune', 'la anterior era mejor'])
        assert.equal(await assistant.local({ question, profile: 'owner' }), null);
    assert.deepEqual(calls, []);
});

test('La sesión prevalece sobre un perfil explícito y sin sesión no hay cuenta por defecto', async t => {
    const { assistant, store, calls } = setup(t);
    assert.match((await assistant.ask({ question: 'pausa la música' })).answer, /perfil/);
    await store.asProfile('member', () => assistant.ask({ question: 'pausa la música', profile: 'owner' }));
    assert.deepEqual(calls, [['pause', 'member']]);
});

test('Una confirmación simultánea se consume una sola vez y sin calidad no hay descarga', async t => {
    const { ask, calls, env } = setup(t);
    await ask('pide la película Dune');
    await Promise.all([ask('confirmo'), ask('confirmo')]);
    assert.equal(calls.filter(([name]) => name === 'movie').length, 1);
    delete env.SONARR_QUALITY_PROFILE;
    await ask('agrega la serie The Bear');
    assert.match(await ask('confirmo'), /configurar.*Sonarr/);
    assert.ok(!calls.some(([name]) => name === 'show'));
});
