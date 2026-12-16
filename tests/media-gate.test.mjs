import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createMediaGate } from '../server/media-gate.mjs';
import { createMediaGuard, minimumVideo } from '../server/media-guard.mjs';
import { createMediaServices } from '../server/media-services.mjs';

async function fixture(t, names = ['pelicula.mkv'], onEvent) {
    const base = await fs.mkdtemp(path.join(tmpdir(), 'puerta-'));
    t.after(() => fs.rm(base, { recursive: true, force: true }));
    const downloadsDir = path.join(base, 'descargas'), libraryDir = path.join(base, 'biblioteca');
    const root = path.join(downloadsDir, 'Peli');
    await fs.mkdir(root, { recursive: true });
    await fs.mkdir(libraryDir);
    const torrent = { category: 'peliculas', state: 'stoppedDL', hash: 'a'.repeat(40), name: 'Peli',
        progress: 0, added_on: 123, save_path: downloadsDir, content_path: root };
    const files = names.map((name, index) => ({ name: 'Peli/' + name, size: minimumVideo, index, priority: 1 }));
    const all = [torrent], calls = [], scans = [], defender = { code: 0, text: 'No threats found' };
    const guard = createMediaGuard({ downloadsDir, libraryDir, quarantineDir: path.join(base, 'cuarentena'),
        spawnImpl(exe, args, options) {
            scans.push({ exe, args, options });
            const child = new EventEmitter();
            child.stdout = new EventEmitter();
            setImmediate(async () => {
                await defender.duringScan?.();
                child.stdout.emit('data', defender.text);
                child.emit('close', defender.code);
            });
            return child;
        } });
    let saved;
    const store = { getSetting: (_, d) => structuredClone(saved ?? d), setSetting: (_, value) => { saved = structuredClone(value); } };
    const media = createMediaServices({ env: { QBITTORRENT_URL: 'http://127.0.0.1:8080', QBITTORRENT_USER: 'prueba',
        QBITTORRENT_PASSWORD: 'simulada', SONARR_URL: 'http://127.0.0.1:8989', RADARR_URL: 'http://127.0.0.1:7878',
        SONARR_API_KEY: 'prueba', RADARR_API_KEY: 'prueba' }, fetchImpl: async (url, options) => {
        const { port, pathname } = new URL(url);
        const route = pathname.split('/').at(-1);
        if (route === 'login') return new Response('Ok.', { headers: { 'set-cookie': 'SID=prueba' } });
        if (route === 'info') return Response.json(all);
        const body = options.body;
        calls.push({ route, port, body });
        if (route === 'files') return Response.json(files);
        if (route === 'filePrio') for (const i of body.get('id').split('|')) files[i].priority = Number(body.get('priority'));
        if (route === 'command') return Response.json({ id: 42, status: 'queued' });
        if (route === '42') return Response.json({ id: 42, status: 'completed' });
        if (route === 'stop') torrent.state = 'stoppedUP';
        return new Response('');
    } });
    async function complete() {
        torrent.progress = 1;
        await fs.writeFile(path.join(root, 'pelicula.mkv'), Buffer.from('1a45dfa3', 'hex'));
        await fs.truncate(path.join(root, 'pelicula.mkv'), minimumVideo);
    }
    const restart = () => createMediaGate({ media, guard, store, onEvent });
    return { ...restart(), media, restart, complete, files, torrent, all, calls, scans, defender, root, guard, libraryDir };
}

test('Un aviso rechazado no interrumpe la revisión de descargas', async t => {
    const notifier = { notify: t.mock.fn(async () => { throw new Error('Fallo simulado'); }) };
    const f = await fixture(t, undefined, e => notifier.notify(e));
    await f.complete();
    await f.tick();
    await f.tick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notifier.notify.mock.callCount(), 1);
    assert.equal(f.status().items[0].state, 'importado');
});

test('confirma exclusiones antes de arrancar y no repite la selección', async t => {
    const f = await fixture(t, ['pelicula.mkv', 'Leeme.txt', 'portada.jpg', 'es.srt']);
    await Promise.all([f.tick(), f.tick()]);
    await f.restart().tick();
    assert.deepEqual(f.files.map(x => x.priority), [1, 0, 0, 1]);
    assert.deepEqual(f.calls.map(x => x.route), ['files', 'filePrio', 'files', 'start']);
    assert.equal(f.calls[1].body.get('hash'), f.torrent.hash);
});
for (const name of ['pelicula.mp4.exe', 'pelicula\u202e4pm.exe', 'peli\u202e.mkv', 'peli\n.mkv',
    'peli.lnk', 'es.srt', 'corta.mkv']) {
    test('rechaza y borra parciales de ' + JSON.stringify(name), async t => {
        const f = await fixture(t, [name]);
        if (name === 'corta.mkv') f.files[0].size = 10 * 1024 * 1024;
        await f.tick();
        await f.restart().tick();
        assert.equal(f.status().items[0].state, 'rechazado');
        assert.deepEqual(f.calls.map(x => x.route), ['files', 'delete']);
        assert.equal(f.calls[1].body.get('deleteFiles'), 'true');
    });
}
for (const extra of ['setup.exe', 'Codec.Installer.bat', 'Ver aquí.lnk', 'abrir.ps1']) {
    test('descarta el torrent entero si junto al video trae ' + extra, async t => {
        const f = await fixture(t, ['pelicula.mkv', extra]);
        await f.tick();
        assert.equal(f.status().items[0].state, 'rechazado');
        assert.match(f.status().items[0].reason, /programa o script/);
        assert.deepEqual(f.calls.map(x => x.route), ['files', 'delete']);
    });
}
test('acepta una película cuyo título tiene palabras como One o Run', async t => {
    const f = await fixture(t, ['Ready.Player.One.2018.1080p.mkv', 'Ready.Player.One.2018.es.srt']);
    await f.tick();
    assert.deepEqual(f.calls.map(x => x.route), ['files', 'start']);
});
for (const category of ['peliculas', 'series']) {
    test('analiza la carpeta y confirma la importación de ' + category + ' tras reiniciar', async t => {
        const f = await fixture(t);
        f.torrent.category = category;
        await f.complete();
        await f.tick();
        assert.equal(f.status().items[0].state, 'aprobado');
        const next = f.restart();
        await next.tick();
        await f.restart().tick();
        assert.equal(next.status().items[0].state, 'importado');
        assert.equal(f.scans.length, 1);
        assert.equal(f.scans[0].options.windowsHide, true);
        assert.deepEqual(f.scans[0].args, ['-Scan', '-ScanType', '3', '-File', f.root, '-DisableRemediation']);
        assert.deepEqual(f.calls.map(x => x.route), ['files', 'command', '42']);
        assert.equal(f.calls[1].port, category === 'series' ? '8989' : '7878');
        assert.deepEqual(JSON.parse(f.calls[1].body), { path: f.root, downloadClientId: f.torrent.hash,
            importMode: 'Move', name: category === 'series' ? 'DownloadedEpisodesScan' : 'DownloadedMoviesScan' });
    });
}
for (const dirty of ['found', 'extra', 'enlace']) {
    test('aísla la carpeta entera por ' + dirty, async t => {
        const f = await fixture(t);
        await f.complete();
        if (dirty === 'found') f.defender.text = 'found';
        if (dirty === 'extra') await fs.writeFile(path.join(f.root, 'extra.exe'), 'MZ');
        if (dirty === 'enlace') await fs.symlink(f.libraryDir, path.join(f.root, 'otra'), 'junction');
        await f.sweep();
        assert.equal(f.status().items[0].state, 'rechazado');
        assert.deepEqual(f.calls.map(c => c.route), ['files', 'delete']);
        await assert.rejects(fs.access(f.root));
        await fs.access(f.libraryDir);
        const [record] = await f.guard.quarantined();
        assert.ok(record.reason && record.date && record.name === 'Peli');
    });
}
test('Defender fallido deja en espera hasta un análisis limpio', async t => {
    const f = await fixture(t);
    await f.complete();
    f.defender.code = 2;
    f.defender.text = 'Error';
    await f.tick();
    assert.match(f.status().items[0].reason, /Defender/);
    assert.deepEqual(f.calls.map(c => c.route), ['files']);
    f.defender.code = 0;
    await f.tick();
    assert.equal(f.calls.at(-1).route, 'command');
});
test('respeta otras categorías, espera metadatos y evita carpetas compartidas', async t => {
    const f = await fixture(t, []);
    f.torrent.category = 'manual';
    await f.tick();
    assert.deepEqual(f.calls, []);
    f.all.push({ ...f.torrent, hash: 'b'.repeat(40) });
    f.torrent.category = 'series';
    await f.tick();
    assert.match(f.status().items[0].reason, /metadatos/);
    f.files.push({ name: 'extras.zip', size: 100 });
    await f.resume(f.torrent.hash);
    assert.match(f.status().items[0].reason, /compartida/);
    assert.deepEqual(f.calls.map(c => c.route), ['files', 'files']);
});
test('revisa la biblioteca al iniciar y cada hora sin seguir enlaces', async t => {
    const f = await fixture(t);
    const sub = path.join(f.libraryDir, 'es.srt');
    await fs.writeFile(sub, 'Hola');
    await fs.writeFile(path.join(f.libraryDir, 'otro.srt'), 'MZ');
    await f.guard.auditLibrary();
    assert.deepEqual(await fs.readdir(f.libraryDir), ['es.srt']);
    let count = 0;
    f.guard.auditLibrary = async () => { count++; };
    t.mock.timers.enable({ apis: ['setInterval'] });
    f.start();
    await f.tick();
    t.mock.timers.tick(3600000);
    f.stop();
    await f.tick();
    assert.equal(count, 2);
});

test('si se pierde la respuesta de importación no reenvía el pedido', async t => {
    const f = await fixture(t);
    await f.complete();
    let attempts = 0;
    f.media.radarr.importDownload = async () => { attempts++; throw Error(); };
    await f.tick();
    const next = f.restart();
    await next.tick();
    assert.equal(attempts, 1);
    assert.match(next.status().items[0].reason, /sin confirmar/);
});

test('la revisión manual concurrente no omite exclusiones ni abre una segunda revisión', async t => {
    const f = await fixture(t, ['pelicula.mkv', 'extras.zip']);
    const [action, sweep] = await Promise.all([f.resume(f.torrent.hash), f.sweep()]);
    assert.equal(action.ok, true);
    assert.equal(sweep.pending, 1);
    assert.deepEqual(f.calls.map(c => c.route), ['files', 'filePrio', 'files', 'start']);
});

test('la puerta no reanuda si qBittorrent ignora la prioridad', async t => {
    const f = await fixture(t, ['pelicula.mkv', 'extras.zip']);
    f.media.qbittorrent.exclude = async () => {};
    await f.tick();
    assert.match(f.status().items[0].reason, /exclusiones/);
    assert.deepEqual(f.calls.map(c => c.route), ['files', 'files']);
});

test('un archivo suelto nunca autoriza el análisis ni la importación de su carpeta compartida', async t => {
    const f = await fixture(t);
    await f.complete();
    const file = path.join(f.root, 'pelicula.mkv');
    f.torrent.content_path = file;
    f.torrent.save_path = f.root;
    f.files[0].name = 'pelicula.mkv';
    await fs.writeFile(path.join(f.root, 'manual.txt'), 'otro');
    await f.tick();
    assert.equal(f.scans[0].args[4], file);
    assert.equal(JSON.parse(f.calls.at(-1).body).path, file);
    f.all.length = 0;
    const next = f.restart();
    await next.tick();
    assert.equal(next.status().items[0].state, 'importado');
});

test('si cambia la carpeta durante el análisis queda en espera', async t => {
    const f = await fixture(t);
    await f.complete();
    const file = path.join(f.root, 'pelicula.mkv');
    f.defender.duringScan = () => fs.appendFile(file, 'cambio');
    await f.tick();
    assert.equal(f.scans.length, 1);
    assert.equal(f.status().items[0].state, 'en revisión');
    assert.deepEqual(f.calls.map(c => c.route), ['files']);
});
