import { panamaToday } from './fechas.mjs';
import sqlite from 'node:sqlite';
import { randomUUID, randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const day = 86400000;
const automatic = /^casita-(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)\.db$/;
const mirrored = /^casita-(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)\.db\.cifrado$/;
const MAGIC = Buffer.from('CASITA-RESPALDO-1');

// Copia cifrada (AES-256-GCM, clave derivada de APP_SECRET): la nube solo guarda un archivo ilegible.
export function encryptBackup(data, secret) {
    if (!secret) throw new Error('Falta APP_SECRET para cifrar la copia.');
    const salt = randomBytes(16), iv = randomBytes(12), key = scryptSync(String(secret), salt, 32);
    const cipher = createCipheriv('aes-256-gcm', key, iv), body = Buffer.concat([cipher.update(data), cipher.final()]);
    return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}
export function decryptBackup(data, secret) {
    if (!secret) throw new Error('Falta APP_SECRET para descifrar la copia.');
    if (data.length < MAGIC.length + 44 || !data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('No es una copia cifrada de Casita.');
    let at = MAGIC.length;
    const salt = data.subarray(at, at += 16), iv = data.subarray(at, at += 12), tag = data.subarray(at, at += 16);
    const decipher = createDecipheriv('aes-256-gcm', scryptSync(String(secret), salt, 32), iv);
    decipher.setAuthTag(tag);
    try { return Buffer.concat([decipher.update(data.subarray(at)), decipher.final()]); }
    catch { throw new Error('La clave no coincide o el archivo está dañado.'); }
}

export const previous = /^casita-antes-de-restaurar-\d{8}-\d{6}-\d{3}\.db$/;

export function backupDir(dbFile) {
    return resolve(process.env.BACKUP_DIR || join(dirname(dbFile), 'respaldos'));
}

// Panamá tiene desfase fijo UTC−5, sin horario de verano.
export function panamaTime(at) {
    return new Date(at - 5 * 3600000).toISOString();
}

export function verify(db) {
    const rows = db.prepare('PRAGMA integrity_check').all();
    if (rows.length !== 1 || rows[0].integrity_check !== 'ok') {
        throw new Error('Falló la comprobación de integridad.');
    }
}

export async function snapshot(dbFile, target) {
    const temp = target + '.' + randomUUID() + '.tmp';
    try {
        const source = new sqlite.DatabaseSync(dbFile, { readOnly: true });
        try {
            if (sqlite.backup) await sqlite.backup(source, temp);
            else source.prepare('VACUUM INTO ?').run(temp);
        } finally {
            source.close();
        }
        // SQLite acepta un archivo de cero bytes como una base nueva.
        if (!statSync(temp).size) throw new Error('Copia vacía.');
        const copy = new sqlite.DatabaseSync(temp, { readOnly: true });
        try { verify(copy); } finally { copy.close(); }
        renameSync(temp, target);
    } finally {
        for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(temp + suffix, { force: true });
    }
}

export function createBackups({ dbFile, dir = backupDir(dbFile), keep = 14, now = Date.now, log = console, mirror = () => null, secret = null }) {
    if (!Number.isSafeInteger(keep) || keep < 1) throw new Error('Cantidad de respaldos inválida.');
    const state = join(dir, 'estado.json');
    let failed = null, pending, timer, mirrorState = null;
    try {
        failed = JSON.parse(readFileSync(state, 'utf8')).failed ?? null;
    } catch { /* Primera ejecución o carpeta inaccesible. */ }

    function list() {
        mkdirSync(dir, { recursive: true });
        const files = [];
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const file = entry.name;
            const match = automatic.exec(file);
            if (!entry.isFile() || !match) continue;
            const at = Date.parse(match[1] + 'T' + match[2] + ':' + match[3] + ':00-05:00');
            if (!Number.isFinite(at) || panamaToday(at) !== match[1]) continue;
            files.push({ file, at, bytes: statSync(join(dir, file)).size });
        }
        return files.sort((a, b) => b.at - a.at);
    }

    function recordFailure(error) {
        const reason = error.code === 'ENOSPC' ? 'Sin espacio disponible.'
            : ['EACCES', 'EPERM'].includes(error.code) ? 'Acceso denegado.'
            : 'No se pudo crear, verificar o conservar el respaldo.';
        failed = { at: now(), error: reason };
        try {
            writeFileSync(state, JSON.stringify({ failed }));
        } catch { /* Si el disco falla, queda en memoria. */ }
        log.error('Respaldo fallido. ' + reason);
    }

    function status() {
        let files = [];
        try { files = list(); } catch (error) { recordFailure(error); }
        const target = mirror();
        let copies = 0, mirrorLast = null;
        if (target) {
            try {
                const found = readdirSync(target).filter(f => mirrored.test(f)).sort().reverse();
                copies = found.length; mirrorLast = found[0] ?? null;
            } catch { /* carpeta sin crear o sin acceso */ }
        }
        return { last: files[0] ?? null, count: files.length, failed, dir,
            mirror: target ? { dir: target, count: copies, last: mirrorLast, failed: mirrorState?.failed ?? null } : null };
    }

    // Segunda copia, cifrada, en otra carpeta (OneDrive u otro disco). Un fallo aquí no anula el respaldo local.
    function copyOut(file) {
        const target = mirror();
        if (!target) return;
        try {
            mkdirSync(target, { recursive: true });
            writeFileSync(join(target, file + '.cifrado.tmp'), encryptBackup(readFileSync(join(dir, file)), secret));
            renameSync(join(target, file + '.cifrado.tmp'), join(target, file + '.cifrado'));
            const old = readdirSync(target).filter(f => mirrored.test(f)).sort().reverse().slice(keep);
            for (const f of old) rmSync(join(target, f));
            mirrorState = { at: now(), failed: null };
        } catch (error) {
            mirrorState = { at: now(), failed: { at: now(), error: error.message?.startsWith('Falta APP_SECRET') ? error.message : 'No se pudo escribir la copia en la otra carpeta.' } };
            log.error('Copia externa fallida.');
        }
    }

    async function save() {
        const instante = now(), time = panamaTime(instante);
        const file = 'casita-' + panamaToday(instante) + '-' + time.slice(11, 16).replace(':', '') + '.db';
        mkdirSync(dir, { recursive: true });
        await snapshot(dbFile, join(dir, file));
        const files = list();
        for (const old of files.slice(keep)) rmSync(join(dir, old.file));
        const saved = files.find(item => item.file === file);
        log.log('Respaldo ' + file + ' · ' + saved.bytes + ' bytes');
        copyOut(file);
        return saved;
    }

    function run() {
        pending ??= save().catch(error => {
            recordFailure(error);
            return null;
        }).finally(() => { pending = null; });
        return pending;
    }

    function schedule() {
        const at = now();
        const today = Math.floor(at / day) * day + 8 * 3600000; // 03:00 en Panamá
        timer = setTimeout(() => {
            schedule();
            void run();
        }, (today > at ? today : today + day) - at);
        timer.unref();
    }

    function start() {
        if (timer) return pending;
        schedule();
        const { last } = status();
        if (!last || now() - last.at > day) return run();
    }

    return { run, list, status, start };
}
