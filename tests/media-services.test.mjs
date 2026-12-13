import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaServices } from '../server/media-services.mjs';

const env = { QBITTORRENT_URL: 'http://localhost:8080', QBITTORRENT_USER: 'usuario', QBITTORRENT_PASSWORD: 'ficticia' };
for (const name of ['SONARR', 'RADARR', 'JELLYFIN', 'PROWLARR', 'BAZARR']) {
    env[name + '_URL'] = 'http://127.0.0.1/' + name;
    env[name + '_API_KEY'] = 'simulada';
}
const login = sid => new Response('Ok.', { headers: { 'Set-Cookie': 'SID=' + sid + '; HttpOnly; Path=/' } });
test('Solo admite la PC local, sin credenciales en URL ni redirecciones', async () => {
    let calls = 0;
    for (const address of ['https://localhost.example.org', 'http://127.0.0.1@ejemplo.org', 'http://usuario:ficticia@localhost',
        'http://[::2]', 'http://192.168.0.1', 'file://localhost/etc', 'http://localhost?key=ficticia', 'inválida']) {
        const services = createMediaServices({ env: { SONARR_URL: address, SONARR_API_KEY: 'simulada' },
            fetchImpl: () => { calls++; } });
        const result = await services.status();
        assert.equal(result.sonarr.ok, false);
        assert.equal(result.radarr.configured, false);
        assert.doesNotMatch(JSON.stringify(result), /ficticia|simulada/);
        await assert.rejects(services.sonarr.series(), /esta PC/);
    }
    assert.equal(calls, 0);
});
test('Seis estados locales, peticiones simultáneas y caché de un minuto', async () => {
    let time = 0;
    const calls = [];
    const s = createMediaServices({ env: { ...env, SONARR_URL: 'http://[::1]:8989/' }, now: () => time,
        fetchImpl: async (url, options) => {
            calls.push({ url, ...options });
            if (url.endsWith('/login')) return login('uno');
            if (url.endsWith('/version')) return new Response('v5.0.0');
            return Response.json({ version: '1.2', Version: '1.2', data: { bazarr_version: '1.2' }, key: 'simulada' });
        } });
    const [first] = await Promise.all([s.status(), s.status()]);
    assert.equal(Object.keys(first).length, 6);
    for (const service of Object.values(first)) assert.ok(service.configured && service.ok && service.version);
    assert.equal(calls.length, 7);
    for (const call of calls) {
        assert.equal(call.redirect, 'error');
        assert.ok(call.signal instanceof AbortSignal);
        assert.doesNotMatch(call.url, /simulada|ficticia/);
    }
    assert.equal(calls.find(c => c.url.includes('JELLYFIN')).headers.Authorization, 'MediaBrowser Token="simulada"');
    assert.equal(calls.find(c => c.url.includes('[::1]')).headers['X-Api-Key'], 'simulada');
    first.sonarr.ok = false;
    time = 59999;
    assert.ok((await s.status()).sonarr.ok);
    assert.equal(calls.length, 7);
    time++;
    await s.status();
    assert.equal(calls.length, 13);
});
test('No filtra mensajes, cabeceras ni respuestas de error', async () => {
    for (const fetchImpl of [async () => { throw new Error('simulada'); },
        async () => new Response('ficticia', { status: 401 }), async () => new Response('simulada')]) {
        const s = createMediaServices({ env, fetchImpl });
        assert.doesNotMatch(JSON.stringify(await s.status()), /simulada|ficticia/);
        await assert.rejects(s.sonarr.series(), e => !/simulada|ficticia/.test(e.stack));
    }
});
for (const [service, resource, method, id] of [['sonarr', 'series', 'series', 'tvdbId'], ['radarr', 'movie', 'movies', 'tmdbId']]) {
    test(service + ' resume la biblioteca, búsquedas, altas, calendario y cola', async () => {
        const calls = [];
        const item = { id: 7, [id]: 123, title: 'Prueba', year: 2025, path: 'privado',
            images: [{ coverType: 'poster', remoteUrl: 'https://example.org/poster.jpg' }] };
        const client = createMediaServices({ env, fetchImpl: async (url, options) => {
            calls.push({ url: new URL(url), ...options });
            if (options.method === 'POST') return Response.json(item);
            if (url.includes('/queue')) return Response.json({ records: [{ ...item, size: 100, sizeleft: 57, status: 'downloading' }] });
            if (url.includes('/calendar')) return Response.json([{ title: 'Capítulo', series: item, airDate: '2026-01-02' }]);
            return Response.json([{ ...item, hasFile: !url.includes('lookup') }]);
        } })[service];
        assert.equal((await client[method]())[0].status, 'Lista para ver');
        const [result] = await client.search('a & b');
        assert.equal(calls.at(-1).url.searchParams.get('term'), 'a & b');
        assert.equal(result.poster, item.images[0].remoteUrl);
        assert.equal(result.status, 'Falta');
        assert.equal(result.path, undefined);
        const added = await client.add({ [id]: 123, qualityProfileId: 2, rootFolderPath: '/videos' });
        assert.equal(added.status, 'Buscando…');
        assert.ok(calls.at(-1).url.pathname.endsWith('/api/v3/' + resource));
        assert.equal(JSON.parse(calls.at(-1).body).qualityProfileId, 2);
        const [episode] = await client.calendar({ from: '2026-01-01', to: '2026-01-03' });
        assert.equal(episode.title, 'Prueba');
        assert.equal(episode.date, '2026-01-02');
        assert.equal(calls.at(-1).url.searchParams.get('start'), '2026-01-01');
        assert.equal((await client.queue())[0].status, 'Bajando 43 %');
    });
}
test('qBittorrent renueva SID ante 403 y limita las acciones a una descarga', async () => {
    const calls = [];
    let sessions = 0;
    const hash = 'a'.repeat(40);
    const { qbittorrent: qb } = createMediaServices({ env, fetchImpl: async (url, options) => {
        calls.push({ url, ...options });
        if (url.endsWith('/login')) return login(++sessions);
        if (options.headers.Cookie === 'SID=1') return new Response('', { status: 403 });
        if (url.endsWith('/info')) return Response.json([{ name: 'Serie', hash, progress: 0.43, dlspeed: 123, eta: 42, tracker: 'privado' }]);
        if (url.endsWith('/stop')) return new Response('', { status: 404 });
        return new Response('');
    } });
    const [torrent] = await qb.torrents();
    assert.equal(torrent.speed, 123);
    assert.equal(torrent.status, 'Bajando 43 %');
    assert.equal(torrent.tracker, undefined);
    assert.equal(calls.at(-1).headers.Cookie, 'SID=2');
    await qb.pause(hash);
    assert.match(calls.at(-1).url, /torrents\/pause$/);
    await qb.resume(hash);
    assert.match(calls.at(-1).url, /torrents\/start$/);
    await qb.remove(hash);
    assert.equal(calls.at(-1).body.get('deleteFiles'), 'false');
    await qb.remove(hash, { deleteFiles: true });
    assert.equal(calls.at(-1).body.get('deleteFiles'), 'true');
    assert.equal(calls.at(-1).body.get('hashes'), hash);
    await assert.rejects(qb.remove('all'), /inválido/);
    assert.equal(sessions, 2);
});
test('qBittorrent corta el segundo rechazo de sesión', async () => {
    let count = 0;
    const { qbittorrent } = createMediaServices({ env, fetchImpl: async url =>
        url.endsWith('/login') ? login(++count) : new Response('ficticia', { status: 403 }) });
    await assert.rejects(qbittorrent.torrents(), /denegó/);
    assert.equal(count, 2);
});
test('Jellyfin resume la biblioteca y Bazarr los subtítulos pendientes', async () => {
    let users = [{ Id: 'uno' }];
    const items = [{ Id: '7', Name: 'Video', ImageTags: { Primary: 'x' }, UserData: { PlayedPercentage: 35 } }];
    const { jellyfin, bazarr } = createMediaServices({ env, fetchImpl: async url => {
        if (url.endsWith('/Users')) return Response.json(users);
        if (url.includes('/Resume')) return Response.json({ Items: items });
        if (url.includes('/Latest')) return Response.json(items);
        return Response.json({ data: [{ title: 'Video', missing_subtitles: [{ name: 'Español' }] }] });
    } });
    assert.equal((await jellyfin.resume())[0].progress, 35);
    assert.equal((await jellyfin.latest())[0].title, 'Video');
    assert.deepEqual((await bazarr.wanted())[0].languages, ['Español']);
    users = [...users, { Id: 'dos' }];
    await assert.rejects(jellyfin.resume(), /usuario/);
    assert.equal((await jellyfin.resume('dos'))[0].title, 'Video');
});
test('Jellyfin admite la ruta anterior solo tras un 404', async () => {
    const paths = [];
    const { jellyfin } = createMediaServices({ env, fetchImpl: async url => {
        paths.push(new URL(url).pathname);
        return paths.length === 1 ? new Response('', { status: 404 }) : Response.json([]);
    } });
    assert.deepEqual(await jellyfin.latest('uno'), []);
    assert.deepEqual(paths, ['/JELLYFIN/Items/Latest', '/JELLYFIN/Users/uno/Items/Latest']);
});

test('qBittorrent 5.1+ entra con 204 sin texto; Jellyfin sirve pósteres solo como imagen y por la ruta de Casita', async () => {
    const env = { QBITTORRENT_URL: 'http://127.0.0.1:8080', QBITTORRENT_USER: 'u', QBITTORRENT_PASSWORD: 'p', JELLYFIN_URL: 'http://127.0.0.1:8096', JELLYFIN_API_KEY: 'simulada' };
    const id = 'a'.repeat(32);
    const s = createMediaServices({ env, fetchImpl: async url => {
        if (url.includes('auth/login')) return new Response(null, { status: 204, headers: { 'set-cookie': 'QBT_SID_8080=abc; HttpOnly' } });
        if (url.includes('torrents/info')) return Response.json([]);
        if (url.includes('/Images/Primary')) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
        if (url.includes('/Users')) return Response.json([{ Id: 'u1' }]);
        if (url.includes('Resume')) return Response.json({ Items: [{ Id: id, Name: 'X', ImageTags: { Primary: 't' } }] });
        return new Response('no', { status: 404 });
    } });
    assert.deepEqual(await s.qbittorrent.torrents(), []);
    const [item] = await s.jellyfin.resume();
    assert.equal(item.poster, '/api/media/jellyfin/image/' + id);
    const image = await s.jellyfin.image(id);
    assert.equal(image.type, 'image/jpeg'); assert.equal(image.body.length, 3);
    await assert.rejects(() => s.jellyfin.image('../System/Info'), /inválida/);
});
