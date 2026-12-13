import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const day = 86400000;
const panama = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Panama' });
const names = { claude: 'Claude Code', codex: 'Codex' };
const labels = { '5h': '5 h', semana: 'Semanal' };

function reservations(board, now) {
    const section = board.split(/^## Reservas\s*$/m)[1]?.split(/^## /m)[0] ?? '';
    const result = new Map();
    const date = value => Date.parse(value.replace(' ', 'T') + ':00-05:00');
    for (const line of section.split(/\r?\n/)) {
        const [, name, files, task, since, signal] = line.split('|').map(s => s.trim());
        // "Codex · lint" o "Codex-2" cuentan como Codex: cada instancia firma su fila
        const id = name?.toLowerCase().split(/[\s·:\-–(]/)[0];
        if (!Object.hasOwn(names, id) || !since || !signal) continue;
        const lastSignal = date(signal);
        if (!Number.isFinite(lastSignal) || !Number.isFinite(date(since))) continue;
        const old = result.get(id);
        const paths = [...files.matchAll(/`([^`]+)`/g)].map(m => m[1]);
        const latest = Math.max(old?.lastSignal ?? 0, lastSignal);
        result.set(id, {
            files: [...new Set([...(old?.files ?? []), ...paths])],
            task: old ? old.task + ' · ' + task : task,
            since: Math.min(old?.since ?? Infinity, date(since)),
            lastSignal: latest, stale: now - latest > 2 * 3600000
        });
    }
    return result;
}

async function newestSession(fs, home, now) {
    let newest;
    for (let i = 0; i < 8; i++) {
        const dir = path.join(home, '.codex', 'sessions', ...panama.format(now - i * day).split('-'));
        const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
            const file = path.join(dir, entry.name);
            const stat = await fs.stat(file).catch(() => null);
            if (stat && (!newest || stat.mtimeMs > newest.mtimeMs)) newest = { file, mtimeMs: stat.mtimeMs };
        }
    }
    return newest;
}

async function codexUsage(fs, home, now) {
    const session = await newestSession(fs, home, now);
    if (!session) return null;
    const handle = await fs.open(session.file, 'r');
    try {
        const { size, mtimeMs } = await handle.stat();
        const buffer = Buffer.alloc(Math.min(size, 256 * 1024));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, size - buffer.length);
        const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
        for (let i = lines.length - 1; i >= 0; i--) {
            if (!lines[i].includes('"rate_limits"')) continue;
            let row;
            try { row = JSON.parse(lines[i]); } catch { continue; }
            const limits = row?.payload?.rate_limits ?? row?.rate_limits;
            if (!limits) continue;
            const windows = [];
            for (const [key, id] of [['primary', '5h'], ['secondary', 'semana']]) {
                const w = limits[key];
                if (!Number.isFinite(w?.used_percent) || !Number.isFinite(w.resets_at)) continue;
                windows.push({ id, label: labels[id], usedPercent: w.used_percent,
                    resetsAt: w.resets_at * 1000, windowMinutes: Number.isFinite(w.window_minutes)
                        ? w.window_minutes : (id === '5h' ? 300 : 10080) });
            }
            if (windows.length) {
                const time = Date.parse(row.timestamp);
                return { windows, observedAt: Number.isFinite(time) ? time : mtimeMs };
            }
        }
        return null;
    } finally {
        await handle.close();
    }
}

function history(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS ai_quota_snapshot (
            id INTEGER PRIMARY KEY, agent TEXT, window TEXT, used_percent REAL, resets_at INTEGER, observed INTEGER
        );
        CREATE INDEX IF NOT EXISTS ai_quota_latest ON ai_quota_snapshot(agent, window, id);
        CREATE TABLE IF NOT EXISTS ai_quota_reset (
            id INTEGER PRIMARY KEY, agent TEXT, window TEXT, reset_at INTEGER, used_before REAL, detected INTEGER,
            UNIQUE(agent, window, reset_at)
        );
    `);
    const last = db.prepare('SELECT * FROM ai_quota_snapshot WHERE agent=? AND window=? ORDER BY id DESC LIMIT 1');
    const save = db.prepare('INSERT INTO ai_quota_snapshot(agent,window,used_percent,resets_at,observed) VALUES(?,?,?,?,?)');
    const reset = db.prepare('INSERT OR IGNORE INTO ai_quota_reset(agent,window,reset_at,used_before,detected) VALUES(?,?,?,?,?)');
    const recent = db.prepare('SELECT * FROM ai_quota_reset ORDER BY reset_at DESC, id DESC LIMIT ?');
    function record(agent, w, observed, now) {
        const prev = last.get(agent, w.id);
        if (prev && (observed < prev.observed ||
            (prev.used_percent === w.usedPercent && prev.resets_at === w.resetsAt))) return;
        if (prev && prev.resets_at < now && prev.resets_at < w.resetsAt) {
            reset.run(agent, w.id, prev.resets_at, prev.used_percent, now);
        }
        save.run(agent, w.id, w.usedPercent, w.resetsAt, observed);
    }
    function resets({ limit = 50 } = {}) {
        return recent.all(Number.isSafeInteger(limit) ? Math.max(0, limit) : 50).map(row => {
            const label = row.window === '5h' ? 'de 5 h' : 'semanal';
            return { id: row.id, agent: row.agent, window: row.window, resetAt: row.reset_at,
                usedBefore: row.used_before, detected: row.detected,
                text: `${names[row.agent]} · ventana ${label} reiniciada (había usado ${row.used_before} %)` };
        });
    }
    return { record, resets };
}

async function read(reader) {
    try { return await reader?.(); } catch { return null; }
}

// Todas las fechas públicas y de SQLite se expresan en milisegundos Unix.
export function createAiTeam({ store, root, home = os.homedir(), now = Date.now, fs = fsPromises,
    listProcesses, readers = {} }) {
    const { record, resets } = history(store.db);
    let cache;
    function activity() {
        return read(listProcesses).then(rows => {
            const running = { codex: false, claude: false };
            for (const { name, commandLine } of rows ?? []) {
                const cmd = (commandLine ?? '').toLowerCase().replaceAll('\\', '/');
                if (/^codex/i.test(name) && cmd.includes(' exec ') &&
                    cmd.includes(root.toLowerCase().replaceAll('\\', '/'))) running.codex = true;
                if (/^(claude|node)(\.exe)?$/i.test(name) && cmd.includes('claude')) running.claude = true;
            }
            return running;
        });
    }

    async function snapshot({ refresh = false } = {}) {
        const checkedAt = now();
        if (refresh || !cache || checkedAt - cache.at >= 20000) cache = { at: checkedAt, value: activity() };
        const [running, board, claude, codex, ollama, fast] = await Promise.all([
            cache.value, read(() => fs.readFile(path.join(root, 'docs', 'agentes', 'TABLERO.md'), 'utf8')),
            read(readers.claude), read(() => codexUsage(fs, home, checkedAt)), read(readers.ollama), read(readers.fast)
        ]);
        const reserved = reservations(board ?? '', checkedAt);
        function agent(id, plan, usage, source) {
            const reservation = reserved.get(id) ?? null;
            const windows = (usage?.windows ?? []).map(w => {
                // El cero provisional nunca sustituye el consumo real en el historial.
                record(id, w, usage.observedAt ?? checkedAt, checkedAt);
                return w.resetsAt < checkedAt ? { ...w, usedPercent: 0, stale: true } : w;
            });
            let status = 'sin-datos';
            if (windows.some(w => !w.stale && w.usedPercent >= 100)) status = 'limite';
            else if (running[id] && reservation && !reservation.stale) status = 'trabajando';
            else if (reservation?.stale) status = 'reserva-vencida';
            else if (windows.length || running[id]) status = 'disponible';
            return { id, name: names[id], kind: 'agente', plan, status, windows, running: running[id],
                reservation, usageSource: usage ? source : null, usageObservedAt: usage?.observedAt ?? null };
        }
        const providers = Object.entries(fast ?? {}).filter(([, p]) => p?.configured).map(([key]) => key);
        const local = ollama?.ok === true;
        const assistant = { kind: 'asistente', windows: [], usageSource: null, usageObservedAt: null, reservation: null };
        return { checkedAt, agents: [
            agent('claude', 'Claude Pro', claude, 'Claude Code'),
            agent('codex', 'ChatGPT Plus', codex, 'Sesiones locales de Codex'),
            { ...assistant, id: 'ollama', name: 'Ollama (qwen3)', plan: 'Local, sin límite',
                status: local ? 'disponible' : 'apagado', running: local },
            { ...assistant, id: 'rapidos', name: 'Modelos rápidos', plan: providers.join(', ') || 'Sin keys',
                status: providers.length ? 'disponible' : 'sin-datos', running: false }
        ] };
    }
    return { snapshot, resets };
}
