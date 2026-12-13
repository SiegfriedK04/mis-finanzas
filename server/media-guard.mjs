import * as files from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { execFile, spawn } from 'node:child_process';

const video = new Set(['.mp4', '.m4v', '.mkv', '.webm']);
const subtitles = new Set(['.srt', '.ass', '.ssa', '.sub', '.idx', '.vtt']);
const pending = { ok: false, reason: 'no se pudo analizar' };
const unsafe = { ok: false, reason: 'Ruta o enlace no permitido' };
const inside = (root, file) => {
    const rel = path.relative(root, file);
    return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};

export const minimumVideo = 50 * 1024 * 1024;
function safeName(name) {
    return !/[\p{Cc}\p{Cf}:<>|"*?]/u.test(name) && !name.includes('..')
        && name.split(/[\\/]/).every(part => part && !/[. ]$/.test(part)
            && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part));
}

export function mediaType(name) {
    if (typeof name !== 'string' || !safeName(name)) return null;
    const ext = path.extname(name).toLowerCase();
    return video.has(ext) ? 'video' : subtitles.has(ext) ? 'subtitle' : null;
}

function inspect(name, bytes, size) {
    const ext = path.extname(name).toLowerCase();
    if (!mediaType(name)) return 'Nombre o extensión no permitida';
    const start = bytes.subarray(0, 4).toString('hex');
    if (/^(4d5a|504b|52617221)/.test(start)) return 'Cabecera de ejecutable o archivo comprimido';
    if (subtitles.has(ext)) return !bytes.length || bytes.includes(0) ? 'El subtítulo no es texto' : null;
    const valid = ext === '.mkv' || ext === '.webm' ? start === '1a45dfa3' : bytes.toString('latin1', 4, 8) === 'ftyp';
    if (!valid) return 'Cabecera de video inválida';
    if (size < minimumVideo) return 'demasiado pequeño para ser una película o un episodio';
    return null;
}

function defender(file, spawnImpl, timeout = 120000) {
    return new Promise(resolve => {
        const executable = path.win32.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe');
        let child, timer, found = false, tail = '';
        function finish(result) {
            clearTimeout(timer);
            resolve(result);
        }
        function read(chunk) {
            const text = tail + chunk.toString().replaceAll('\0', '');
            found ||= /\bfound\b|amenaza detectada|encontr[oó] una amenaza/i.test(text.replace(/(?:no threats? |no malware |not )found|found no threats?/gi, ''));
            tail = text.slice(-80);
        }
        try {
            child = spawnImpl(executable, ['-Scan', '-ScanType', '3', '-File', file, '-DisableRemediation'],
                { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
            timer = setTimeout(() => {
                finish(null);
                child.kill();
            }, timeout);
            child.on('error', () => finish(null));
            child.stdout?.on('data', read);
            child.stderr?.on('data', read);
            child.on('close', code => finish(code == null ? null : found ? false : code === 0 ? true : null));
        } catch { finish(null); }
    });
}

export function createMediaGuard({ downloadsDir, libraryDir, quarantineDir, spawnImpl = spawn,
    fs = files, log = console, now = Date.now }) {
    const roots = [downloadsDir, libraryDir, quarantineDir].map(dir => path.resolve(dir));
    const [downloads, library, quarantine] = roots;
    const active = new Set();
    if (roots.some((dir, i) => roots.some((other, j) => i !== j && inside(dir, other)))) {
        throw new Error('Descargas, biblioteca y cuarentena deben estar separadas.');
    }

    // No atravesar un enlace ni siquiera para crear una subcarpeta.
    async function directory(dir, create = false) {
        const parent = path.dirname(dir);
        if (parent !== dir) await directory(parent, create);
        let stat;
        try { stat = await fs.lstat(dir); }
        catch (error) {
            if (!create || error.code !== 'ENOENT') throw error;
            try { await fs.mkdir(dir); }
            catch (failure) { if (failure.code !== 'EEXIST') throw failure; }
            stat = await fs.lstat(dir);
        }
        if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(unsafe.reason);
    }

    async function original(file) {
        await directory(path.dirname(file));
        const stat = await fs.lstat(file);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1
            || !inside(await fs.realpath(downloads), await fs.realpath(file))) throw new Error(unsafe.reason);
        return stat;
    }

    async function scan(input) {
        if (typeof input !== 'string' || !input || input.split(/[\\/]/).includes('..')) return { ...unsafe };
        const file = path.resolve(downloads, input);
        const relative = path.relative(downloads, file);
        if (!relative || !inside(downloads, file) || relative.includes(':')) return { ...unsafe };
        if (active.has(file)) return { ...pending };
        active.add(file);
        try {
            const stat = await original(file);
            const name = path.basename(file);
            let reason = await checkFile(file, relative, stat);
            if (!reason) {
                const clean = await defender(file, spawnImpl);
                if (clean === null) return { ...pending };
                if (!clean) reason = 'Windows Defender detectó un problema';
            }

            const target = reason ? path.join(quarantine, randomUUID() + '.bloqueado') : path.join(library, relative);
            await directory(path.dirname(target), true);
            const fresh = await original(file);
            if (['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'].some(field => fresh[field] !== stat[field])) return { ...pending };

            // En el mismo volumen, link crea el destino sin sobrescribir otra película.
            await fs.link(file, target);
            let recorded = false;
            try {
                if (reason) {
                    const record = { name, reason, date: new Date(now()).toISOString() };
                    await fs.writeFile(target + '.json', JSON.stringify(record), { flag: 'wx' });
                    recorded = true;
                }
                await fs.unlink(file);
            } catch (error) {
                await fs.unlink(target);
                if (recorded) await fs.unlink(target + '.json');
                throw error;
            }
            if (reason) await denyExecution(target).catch(() => log.warn?.("No se pudo reforzar la ACL."));
            return reason ? { ok: false, moved: 'quarantine', reason } : { ok: true, moved: 'library' };
        } catch (error) {
            if (error.message === unsafe.reason) return { ...unsafe };
            if (error.code === 'EEXIST') return { ok: false, reason: 'El destino ya existe' };
            if (error.code === 'EXDEV') return { ok: false, reason: 'Las carpetas deben estar en el mismo volumen' };
            log.warn?.('No se pudo revisar o mover una descarga.');
            return { ...pending };
        } finally { active.delete(file); }
    }

    async function sweep() {
        const result = { library: 0, quarantine: 0, pending: 0, items: [] };
        async function visit(dir) {
            await directory(dir);
            for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
                const file = path.join(dir, entry.name);
                if (entry.isDirectory() && !entry.isSymbolicLink()) await visit(file);
                else {
                    const item = await scan(file);
                    result[item.moved || 'pending']++;
                    result.items.push({ name: path.relative(downloads, file), ...item });
                }
            }
        }
        try { await visit(downloads); }
        catch { throw new Error('No se pudo recorrer la carpeta de descargas.'); }
        return result;
    }


    async function checkFile(file, relative, stat) {
        if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) return unsafe.reason;
        if (!mediaType(relative)) return 'Extensión o nombre no permitido';
        const handle = await fs.open(file, 'r');
        try {
            const { buffer, bytesRead } = await handle.read(Buffer.alloc(8192), 0, 8192, 0);
            return inspect(path.basename(file), buffer.subarray(0, bytesRead), stat.size);
        } finally { await handle.close(); }
    }

    // Un cambio de nombre en NTFS puede conservar la ACL original.
    async function denyExecution(file) {
        if (process.platform !== 'win32') return;
        const stat = await fs.lstat(file);
        if (stat.isSymbolicLink()) return;
        if (stat.isDirectory()) {
            for (const name of await fs.readdir(file)) await denyExecution(path.join(file, name));
        } else if (stat.isFile() && stat.nlink === 1) {
            await promisify(execFile)('icacls.exe', [file, '/deny', '*S-1-1-0:(X)', '/L'], { windowsHide: true });
        }
    }

    async function isolate(file, name, reason) {
        await directory(quarantine, true);
        await directory(path.dirname(file));
        const target = path.join(quarantine, randomUUID() + '.bloqueado');
        await fs.rename(file, target);
        await fs.writeFile(target + '.json', JSON.stringify({ name, reason, date: new Date(now()).toISOString() }), { flag: 'wx' });
        await denyExecution(target).catch(() => log.warn?.('No se pudo reforzar la ACL de un elemento aislado.'));
        return { ok: false, moved: 'quarantine', reason };
    }

    function downloadPath(input) {
        if (!input || !path.isAbsolute(input) || input.split(/[\\/]/).includes('..')) return null;
        const file = path.resolve(input);
        const rel = path.relative(downloads, file);
        return rel && inside(downloads, file) && !rel.includes(':') ? file : null;
    }

    async function review(input, title, expected) {
        const root = downloadPath(input);
        if (!root) return { ...unsafe };
        await directory(path.dirname(root));
        async function snapshot() {
            const seen = new Map();
            let reason;
            async function visit(file) {
                const stat = await fs.lstat(file);
                const relative = path.relative(downloads, file);
                if (stat.isDirectory() && !stat.isSymbolicLink()) {
                    await directory(file);
                    const names = await fs.readdir(file);
                    if (!names.length || !safeName(relative)) reason ||= 'Carpeta vacía o sospechosa';
                    for (const name of names.sort()) await visit(path.join(file, name));
                } else {
                    reason ||= await checkFile(file, relative, stat);
                    seen.set(file, [stat.size, stat.ino, stat.dev, stat.ctimeMs, stat.mtimeMs]);
                }
            }
            await visit(root);
            if (reason) return { reason };
            if (seen.size !== expected.length || new Set(expected.map(f => f.path)).size !== seen.size
                || expected.some(f => seen.get(f.path)?.[0] !== f.size)) {
                return { mismatch: true };
            }
            return { signature: JSON.stringify([...seen]) };
        }
        const before = await snapshot();
        if (before.reason) return isolate(root, title, before.reason);
        if (before.mismatch) return { ok: false, reason: 'El contenido no coincide con el torrent' };
        const clean = await defender(root, spawnImpl, 30 * 60_000);
        if (clean === null) return { ok: false, reason: 'Defender no completó el análisis. En espera.' };
        if (!clean) return isolate(root, title, 'Windows Defender detectó una amenaza');
        if ((await snapshot()).signature !== before.signature) return { ...pending };
        return { ok: true };
    }

    async function auditLibrary() {
        let count = 0, errors = 0;
        async function visit(dir) {
            await directory(dir);
            for (const name of await fs.readdir(dir)) {
                const file = path.join(dir, name);
                try {
                    const stat = await fs.lstat(file);
                    if (stat.isDirectory() && !stat.isSymbolicLink()) await visit(file);
                    else {
                        const relative = path.relative(library, file);
                        const reason = await checkFile(file, relative, stat);
                        if (reason) {
                            await isolate(file, relative, reason);
                            count++;
                        }
                    }
                } catch { errors++; }
            }
        }
        await visit(library);
        if (errors) throw new Error('Quedaron archivos de la biblioteca sin revisar.');
        return count;
    }

    async function quarantined() {
        const result = [];
        try {
            await directory(quarantine, true);
            for (const name of await fs.readdir(quarantine)) {
                if (!/^[\da-f-]{36}\.bloqueado\.json$/.test(name)) continue;
                const file = path.join(quarantine, name);
                const stat = await fs.lstat(file);
                if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16384) continue;
                const record = JSON.parse(await fs.readFile(file, 'utf8'));
                result.push({ id: name.slice(0, 36), name: record.name, reason: record.reason, date: record.date });
            }
        } catch { throw new Error('No se pudo consultar la cuarentena.'); }
        return result;
    }
    return { scan, sweep, quarantined, downloadPath, review, auditLibrary };
}
