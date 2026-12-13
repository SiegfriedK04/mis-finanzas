import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';
import { createMediaGuard, mediaType } from '../server/media-guard.mjs';
import { excludedPatterns } from '../server/media-policy.mjs';

test('el guardián decide por la extensión final y acepta títulos con palabras que parecen extensiones', () => {
    for (const pattern of excludedPatterns) {
        assert.ok(!pattern.endsWith('.*'), pattern);
        assert.equal(mediaType('pelicula.mkv' + pattern.slice(1)), null, pattern);
    }
    for (const title of ['Ready.Player.One.2018.1080p.mkv', 'Rogue.One.2016.mkv', 'Chicken.Run.2000.mkv',
        'Inspector.Gadget.1999.mkv', 'Mission.Impossible.Dead.Reckoning.Part.One.2023.mkv', 'Doc.Martin.S01E01.es.srt']) {
        assert.ok(mediaType(title), title);
    }
    for (const ext of ['mp4', 'mkv', 'm4v', 'webm', 'srt', 'ass', 'ssa', 'sub', 'idx', 'vtt']) {
        assert.ok(!excludedPatterns.includes('*.' + ext));
        assert.ok(mediaType('Serie.S01E02.es.' + ext));
    }
});

async function fixture(t, { code = 0, chunks = [], absent, change, hang } = {}) {
    const root = await fs.mkdtemp(path.join(tmpdir(), 'guardia-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const downloadsDir = path.join(root, 'descargas'), libraryDir = path.join(root, 'videos');
    const quarantineDir = path.join(root, 'aislados');
    await fs.mkdir(downloadsDir);
    const calls = [];
    function spawnImpl(...args) {
        calls.push(args);
        const child = new EventEmitter();
        child.stderr = new EventEmitter();
        child.kill = () => { child.killed = true; };
        if (hang) setImmediate(() => {
            t.mock.timers.tick(120000);
            assert.ok(child.killed);
        });
        if (!hang) setImmediate(async () => {
            if (absent) return child.emit('error', new Error('ENOENT'));
            if (change) await fs.appendFile(args[1][4], 'más');
            for (const chunk of chunks) child.stderr.emit('data', chunk);
            child.emit('close', code);
        });
        return child;
    }
    const guard = createMediaGuard({ downloadsDir, libraryDir, quarantineDir, spawnImpl, now: () => 0 });
    async function put(name, content, large = false) {
        const file = path.join(downloadsDir, name);
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, content);
        if (large) await fs.truncate(file, 51 * 1024 * 1024);
        return file;
    }
    return { ...guard, calls, put, root, downloadsDir, libraryDir, quarantineDir };
}
for (const ext of ['mp4', 'M4V', 'mkv', 'webm']) {
    test('Acepta video ' + ext + ' tras analizarlo sin consola', async t => {
        const f = await fixture(t);
        const name = 'Serie/Un episodio.' + ext;
        const file = await f.put(name, ['mp4', 'M4V'].includes(ext) ? '0000ftyp' : Buffer.from('1a45dfa3', 'hex'), true);
        assert.deepEqual(await f.scan(file), { ok: true, moved: 'library' });
        const [[exe, args, options]] = f.calls;
        assert.match(exe, /MpCmdRun\.exe$/);
        assert.deepEqual(args, ['-Scan', '-ScanType', '3', '-File', file, '-DisableRemediation']);
        assert.equal(options.windowsHide, true);
        assert.equal(options.shell, false);
        await fs.access(path.join(f.libraryDir, name));
        await assert.rejects(fs.access(file));
    });
}
for (const [name, content] of [
    ['falso.mp4', 'MZ00ftyp'], ['archivo.mp4', 'PK\x03\x04ftyp'], ['algo.m4v', 'Rar!ftyp'],
    ['pelicula.mp4.exe', 'video'], ['peli.exe.mp4', '0000ftyp'], ['peli..mkv', 'nada'],
    ['falso.srt', 'hola\0'], ['codec.bat', 'hola'], ['corto.mp4', '0000ftyp'], ['video.webm', '0000ftyp'],
]) {
    test('Aísla ' + name + ' con fecha y motivo', async t => {
        const f = await fixture(t);
        const file = await f.put(name, content);
        const result = await f.scan(file);
        assert.equal(result.moved, 'quarantine');
        assert.equal(result.ok, false);
        assert.ok(result.reason);
        if (name === 'corto.mp4') assert.match(result.reason, /demasiado pequeño/);
        const [record] = await f.quarantined();
        assert.equal(record.reason, result.reason);
        assert.equal(record.name, name);
        assert.equal(record.date, new Date(0).toISOString());
        assert.equal(f.calls.length, 0);
        await assert.rejects(fs.access(file));
        assert.equal((await fs.readdir(f.quarantineDir)).length, 2);
    });
}
test('Barrido recursivo de subtítulos y nombres repetidos', async t => {
    const f = await fixture(t);
    for (const ext of ['srt', 'ass', 'ssa', 'sub', 'idx', 'vtt']) await f.put('serie/es.' + ext, 'Hola');
    await f.put('uno/a.exe', 'a');
    await f.put('dos/a.exe', 'b');
    const result = await f.sweep();
    assert.deepEqual([result.library, result.quarantine, result.pending], [6, 2, 0]);
    assert.equal((await f.quarantined()).length, 2);
    assert.equal((await f.sweep()).items.length, 0);
});
for (const options of [{ code: 2 }, { chunks: ['FO', 'UND'] }, { absent: true }, { change: true }, { code: null }]) {
    test('Defender y cambios durante el análisis ' + JSON.stringify(options), async t => {
        const f = await fixture(t, options);
        const file = await f.put('es.srt', 'Hola');
        const result = await f.scan(file);
        assert.equal(result.ok, false);
        if (options.chunks) assert.equal(result.moved, 'quarantine');
        else {
            assert.equal(result.reason, 'no se pudo analizar');
            await fs.access(file);
        }
    });
}
test('Interrumpe a Defender a los dos minutos y mantiene la descarga en espera', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const f = await fixture(t, { hang: true });
    const file = await f.put('es.srt', 'Hola');
    assert.deepEqual(await f.scan(file), { ok: false, reason: 'no se pudo analizar' });
    await fs.access(file);
    assert.equal(f.calls.length, 1);
});
test('No acepta rutas externas, recorridos con .. ni enlaces de entrada y salida', async t => {
    const f = await fixture(t);
    const other = path.join(f.root, 'otra');
    await fs.mkdir(other);
    const file = path.join(other, 'es.srt');
    await fs.writeFile(file, 'Hola');
    await fs.symlink(other, path.join(f.downloadsDir, 'enlace'), 'junction');
    await fs.link(file, path.join(f.downloadsDir, 'duro.srt'));
    await f.put('es.srt', 'Hola');
    for (const input of [file, '../otra/es.srt', 'x/../es.srt', 'enlace/es.srt', 'duro.srt', 'es.srt:flujo']) {
        assert.equal((await f.scan(input)).ok, false);
    }
    assert.equal(f.calls.length, 0);
    await fs.symlink(other, f.libraryDir, 'junction');
    assert.equal((await f.scan('es.srt')).ok, false);
    await fs.access(file);
});
test('No reemplaza un archivo existente ni acepta raíces solapadas', async t => {
    const f = await fixture(t);
    assert.throws(() => createMediaGuard({ ...f, libraryDir: f.downloadsDir }), /separadas/);
    await f.put('es.srt', 'Primero');
    assert.ok((await f.scan('es.srt')).ok);
    await f.put('es.srt', 'Segundo');
    assert.equal((await f.scan('es.srt')).ok, false);
    assert.equal(await fs.readFile(path.join(f.libraryDir, 'es.srt'), 'utf8'), 'Primero');
});
