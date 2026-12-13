import test from 'node:test';
import assert from 'node:assert/strict';
import sqlite from 'node:sqlite';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createBackups } from '../server/backups.mjs';
import { restore } from '../scripts/restaurar.mjs';

const day = 86400000;
function setup(t) {
    const root = mkdtempSync(join(tmpdir(), 'casita-'));
    const dbFile = join(root, 'prueba.db'), dir = join(root, 'copias');
    const db = new sqlite.DatabaseSync(dbFile);
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE prueba(id INTEGER PRIMARY KEY, dato BLOB); INSERT INTO prueba VALUES(1, NULL)');
    t.after(() => {
        if (db.isOpen) db.close();
        rmSync(root, { recursive: true, force: true });
    });
    const clock = { at: Date.parse('2026-12-12T02:30:00Z') };
    const options = { dbFile, dir, now: () => clock.at, log: { log() {}, error() {} } };
    return { db, clock, options, backups: createBackups(options) };
}

function count(path) {
    const db = new sqlite.DatabaseSync(path, { readOnly: true });
    try { return db.prepare('SELECT count(*) AS n FROM prueba').get().n; }
    finally { db.close(); }
}

test('copia consistente durante una escritura WAL sin confirmar', async t => {
    const { db, options, backups } = setup(t);
    db.exec('INSERT INTO prueba VALUES(2, zeroblob(2000000)); BEGIN');
    const saving = backups.run();
    db.exec('INSERT INTO prueba VALUES(3, NULL)');
    const saved = await saving;
    db.exec('COMMIT');
    assert.equal(saved.file, 'casita-2026-12-11-2130.db');
    assert.ok(saved.bytes > 2000000);
    assert.equal(count(join(options.dir, saved.file)), 2);
    assert.equal(count(options.dbFile), 3);
});

test('usa VACUUM INTO cuando no está disponible la API de respaldo', async t => {
    const { options, backups } = setup(t);
    const original = sqlite.backup;
    try {
        sqlite.backup = undefined;
        const saved = await backups.run();
        assert.equal(count(join(options.dir, saved.file)), 1);
    } finally { sqlite.backup = original; }
});

test('rota solo las 14 copias automáticas más recientes', async t => {
    const { backups, clock, options } = setup(t);
    backups.list();
    const others = ['otra.db', 'casita-manual.db', 'casita-antes-de-restaurar-20260101-010101-001.db', 'nota.txt'];
    for (const file of others) writeFileSync(join(options.dir, file), 'conservar');
    for (let i = 0; i < 16; i++) {
        await backups.run();
        clock.at += day;
    }
    assert.deepEqual(backups.list().map(x => x.at), Array.from({ length: 14 }, (_, i) => clock.at - (i + 1) * day));
    for (const file of others) assert.equal(readFileSync(join(options.dir, file), 'utf8'), 'conservar');
});

test('descarta una copia corrupta y conserva el fallo al reiniciar', async t => {
    const { backups, options, clock } = setup(t);
    const good = await backups.run();
    t.mock.method(sqlite, 'backup', async (_, temp) => writeFileSync(temp, 'archivo dañado'));
    assert.equal(await backups.run(), null);
    const { failed, last } = backups.status();
    assert.deepEqual(last, good);
    assert.equal(failed.at, clock.at);
    assert.ok(failed.error);
    assert.deepEqual(createBackups(options).status().failed, failed);
    assert.deepEqual(readdirSync(options.dir).sort(), [good.file, 'estado.json']);
});

test('arranque, límite de 24 horas y ejecución diaria a las 03:00 de Panamá', async t => {
    const { clock, options, backups } = setup(t);
    const timers = [];
    t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
        const timer = { fn, ms, unref() { this.free = true; } };
        timers.push(timer);
        return timer;
    });
    await backups.start();
    assert.equal(backups.status().count, 1);
    assert.equal(timers[0].ms, 5.5 * 3600000);
    assert.ok(timers[0].free);
    clock.at += day;
    assert.equal(createBackups(options).start(), undefined);
    clock.at += 60000;
    const restarted = createBackups(options);
    await restarted.start();
    assert.equal(restarted.status().count, 2);
    const next = timers.at(-1);
    clock.at += next.ms;
    next.fn();
    await restarted.start(); // espera la operación en curso
    assert.equal(restarted.status().last.file, 'casita-2026-12-13-0300.db');
    assert.equal(timers.at(-1).ms, day);
});

async function listen(t) {
    const server = createServer(socket => socket.destroy());
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { if (server.listening) server.close(); });
    return server;
}

test('restaurar se niega con el puerto ocupado antes de pedir confirmación', async t => {
    const { options } = setup(t);
    const server = await listen(t);
    await assert.rejects(restore({ ...options, host: '127.0.0.1', port: server.address().port,
        file: 'copia.db', ask: () => assert.fail() }), /ocupado/);
});

test('si la app arranca durante la confirmación se cancela la restauración', async t => {
    const { db, options, backups } = setup(t);
    const { file } = await backups.run();
    db.exec('INSERT INTO prueba VALUES(2, NULL)');
    db.close();
    const server = await listen(t);
    const port = server.address().port;
    await new Promise(done => server.close(done));
    const ask = async () => {
        server.listen(port, '127.0.0.1');
        await once(server, 'listening');
        return 'RESTAURAR';
    };
    await assert.rejects(restore({ ...options, port, host: '127.0.0.1', file, ask, log() {} }), /ocupado/);
    assert.equal(count(options.dbFile), 2);
});

test('lista, exige confirmación y permite recuperar la base anterior sin borrar copias', async t => {
    const { options, db, backups } = setup(t);
    const { file } = await backups.run();
    db.exec('INSERT INTO prueba VALUES(2, NULL)');
    db.close();
    const server = await listen(t);
    const messages = [];
    const args = { ...options, port: server.address().port, host: '127.0.0.1', log: line => messages.push(line) };
    await new Promise(done => server.close(done));
    await restore(args);
    assert.ok(messages[0].includes(file) && messages[0].includes('bytes'));
    await restore({ ...args, file, ask: () => 'no' });
    assert.equal(count(options.dbFile), 2);
    const ask = () => 'RESTAURAR';
    await restore({ ...args, file, ask });
    assert.equal(count(options.dbFile), 1);
    const before = readdirSync(options.dir).find(name => name.startsWith('casita-antes-'));
    assert.equal(count(join(options.dir, before)), 2);
    await restore({ ...args, file: before, ask });
    assert.equal(count(options.dbFile), 2);
    assert.equal(count(join(options.dir, file)), 1);
    assert.equal(count(join(options.dir, before)), 2);
});
