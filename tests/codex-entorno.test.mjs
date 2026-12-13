import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { codexStatus, resolveCli } from '../server/codex.mjs';
import { startLocalOllama } from '../server/ollama-assistant.mjs';

test('Codex prefiere el alias, luego Appx y finalmente la versión más reciente', async () => {
    const env = { LOCALAPPDATA: tmpdir() };
    const alias = join(tmpdir(), 'Microsoft', 'WindowsApps', 'codex.exe');
    const store = { exists: () => true, locate: async () => tmpdir() };
    const resolve = () => resolveCli('codex', env, { store });
    assert.deepEqual(await resolve(), [alias]);
    store.exists = file => file !== alias;
    assert.deepEqual(await resolve(), [join(tmpdir(), 'app', 'resources', 'codex.exe')]);
    store.locate = async () => { throw Error(); };
    store.list = async () => [9, 10].map(n => 'OpenAI.Codex_26.' + n + '.0.0_x64__2p2nqsd0c76g0');
    assert.match((await resolve())[0], /Codex_26\.10\./);
});

function entorno(folder) {
    return { PATH: folder, APPDATA: folder, APP_SECRET: 'prueba', MAIL_PASSWORD: 'prueba',
        ACCESS_TOKEN: 'prueba', OPENAI_API_KEY: 'prueba', OLLAMA_HOST: '0.0.0.0', NODE_OPTIONS: 'prueba' };
}

function simular(calls) {
    return (cmd, args, options) => {
        calls.push({ cmd, args, options });
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.stdin = { end: () => child.emit('close', 0) };
        child.unref = () => {};
        return child;
    };
}

function comprobar({ options }, env, extra = {}) {
    assert.equal(options.shell, false);
    assert.doesNotMatch(Object.keys(options.env).join(' '), /SECRET|PASSWORD|TOKEN|API_KEY/i);
    assert.deepEqual(options.env, { PATH: env.PATH, APPDATA: env.APPDATA, NO_COLOR: '1', ...extra });
}

test('Codex ignora wrappers de shell, resuelve el binario y da prioridad al script de npm', async t => {
    const folder = await mkdtemp(join(tmpdir(), 'entorno-codex-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const calls = [], env = entorno(folder), spawnImpl = simular(calls);
    await writeFile(join(folder, 'codex.cmd'), '');
    const missing = await codexStatus({ env, spawnImpl });
    assert.equal(missing.installed, false);
    assert.match(missing.detail, /No se encontró Codex.*Microsoft Store/);
    assert.equal(calls.length, 0);

    const native = join(folder, process.platform === 'win32' ? 'codex.exe' : 'codex');
    await writeFile(native, '', { mode: 0o700 });
    assert.equal((await codexStatus({ env, spawnImpl })).signedIn, true);
    assert.equal(calls[0].cmd, native);
    assert.deepEqual(calls[0].args, ['login', 'status']);
    comprobar(calls[0], env);

    const script = join(folder, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    await mkdir(dirname(script), { recursive: true });
    await writeFile(script, '');
    assert.equal((await codexStatus({ env, spawnImpl })).signedIn, true);
    assert.equal(calls[1].cmd, process.execPath);
    assert.deepEqual(calls[1].args, [script, 'login', 'status']);
    comprobar(calls[1], env);
});

test('Ollama solo escucha en esta PC y recibe el entorno filtrado sin shell', () => {
    const calls = [], env = entorno(tmpdir());
    assert.equal(startLocalOllama({ env, spawnImpl: simular(calls) }), true);
    assert.equal(calls[0].cmd, 'ollama');
    assert.deepEqual(calls[0].args, ['serve']);
    comprobar(calls[0], env, { OLLAMA_HOST: '127.0.0.1' });
});
