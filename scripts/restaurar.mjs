import sqlite from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { backupDir, createBackups, decryptBackup, panamaTime, previous, snapshot, verify } from '../server/backups.mjs';
import { basename } from 'node:path';

// Trae una copia cifrada (por ejemplo de OneDrive) a la carpeta de respaldos local, ya descifrada y verificada.
export function bringBack({ dbFile, dir = backupDir(dbFile), source, secret = process.env.APP_SECRET, log = console.log }) {
    const name = basename(source);
    if (!/^casita-\d{4}-\d\d-\d\d-\d{4}\.db\.cifrado$/.test(name)) throw new Error('Elige un archivo casita-AAAA-MM-DD-HHMM.db.cifrado.');
    const target = join(dir, name.replace(/\.cifrado$/, ''));
    if (existsSync(target)) throw new Error('Ese respaldo ya está en la carpeta local: restáuralo con npm run restaurar -- ' + basename(target));
    const data = decryptBackup(readFileSync(source), secret);
    mkdirSync(dir, { recursive: true });
    writeFileSync(target, data);
    const db = new sqlite.DatabaseSync(target, { readOnly: true });
    try { verify(db); } finally { db.close(); }
    log('Copia descifrada · ' + basename(target) + '. Ahora: npm run restaurar -- ' + basename(target));
}

function checkPort(port, host) {
    return new Promise((done, reject) => {
        const socket = connect({ port, host });
        socket.once('connect', () => {
            socket.destroy();
            reject(new Error('El puerto ' + port + ' está ocupado. Cierra la aplicación antes de restaurar.'));
        });
        socket.setTimeout(2000, () => socket.destroy(new Error()));
        socket.once('error', error => {
            if (error.code === 'ECONNREFUSED') done();
            else reject(new Error('No se pudo comprobar el puerto de la aplicación.'));
        });
    });
}

async function confirm() {
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try { return await input.question('Para reemplazar la base actual escribe RESTAURAR: '); }
    finally { input.close(); }
}

export async function restore({
    dbFile, dir = backupDir(dbFile), file, port = Number(process.env.PORT || 4300),
    host = process.env.HOST || '127.0.0.1', ask = confirm, log = console.log
}) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Puerto inválido.');
    const check = () => checkPort(port, host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host);
    if (file !== undefined) await check();
    const files = createBackups({ dbFile, dir }).list();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !previous.test(entry.name)) continue;
        const stat = statSync(join(dir, entry.name));
        files.push({ file: entry.name, at: stat.mtimeMs, bytes: stat.size });
    }
    if (file === undefined) {
        if (!files.length) log('No hay respaldos disponibles.');
        for (const item of files.sort((a, b) => b.at - a.at)) {
            log(item.file + ' · ' + panamaTime(item.at).slice(0, 16).replace('T', ' ') + ' Panamá · ' + item.bytes + ' bytes');
        }
        return;
    }
    if (!files.some(item => item.file === file)) throw new Error('Elige un archivo de la lista de respaldos.');
    const source = new sqlite.DatabaseSync(join(dir, file), { readOnly: true });
    try {
        source.exec('BEGIN');
        verify(source);
        if (!source.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) throw new Error('Respaldo vacío.');
        log('Respaldo elegido · ' + file);
        if (await ask() !== 'RESTAURAR') return log('Restauración cancelada.');
        await check();
        if (existsSync(dbFile)) {
            const stamp = panamaTime(Date.now()).slice(0, 23).replace(/[-:]/g, '').replace(/[T.]/g, '-');
            const before = 'casita-antes-de-restaurar-' + stamp + '.db';
            const target = join(dir, before);
            if (existsSync(target)) throw new Error('Ya existe una copia previa con esa fecha.');
            await snapshot(dbFile, target);
            log('Copia previa · ' + before);
        }
        await check();
        mkdirSync(dirname(dbFile), { recursive: true });
        // SQLite reemplaza el contenido en una transacción y gestiona el WAL del destino.
        await sqlite.backup(source, dbFile);
        log('Base restaurada.');
    } finally {
        source.close();
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const root = resolve(import.meta.dirname, '..');
    const dbFile = join(resolve(process.env.DATA_DIR || join(root, 'data')), 'finanzas.db');
    try {
        if (process.argv[2] === '--descifrar') {
            if (process.argv.length !== 4) throw new Error('Uso: npm run restaurar -- --descifrar "ruta\\casita-….db.cifrado"');
            bringBack({ dbFile, source: resolve(process.argv[3]) });
        } else {
            if (process.argv.length > 3) throw new Error('Indica un solo archivo.');
            await restore({ dbFile, file: process.argv[2] });
        }
    } catch (error) {
        console.error(error.code ? 'No se pudo completar la operación. Comprueba el archivo y los permisos.' : error.message);
        process.exitCode = 1;
    }
}
