import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../server/db.mjs';
import { createAiTeam } from '../server/ai-team.mjs';

const start = Date.parse('2026-12-12T12:00:00-05:00');
const hour = 3600000;
function line(percent, reset, timestamp = start) {
    return JSON.stringify({ timestamp: new Date(timestamp).toISOString(), payload: {
        message: 'conversación privada', rate_limits: {
            primary: { used_percent: percent, resets_at: reset / 1000, window_minutes: 300 },
            secondary: { used_percent: 38, resets_at: (start + 48 * hour) / 1000, window_minutes: 10080 }
        }
    } });
}

async function setup(t) {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), 'equipo-ai-'));
    const home = path.join(base, 'usuario'), root = path.join(base, 'Casita Hub');
    const sessions = path.join(home, '.codex', 'sessions');
    const board = path.join(root, 'docs', 'agentes', 'TABLERO.md');
    const store = openStore(':memory:');
    t.after(async () => {
        store.db.close();
        await fs.rm(base, { recursive: true, force: true });
    });
    await fs.mkdir(path.dirname(board), { recursive: true });
    const state = { time: start, readers: {}, processes: [], calls: 0, accesses: [], reads: [] };
    const spy = {};
    for (const method of ['open', 'readFile', 'readdir', 'stat']) {
        spy[method] = async (file, ...args) => {
            state.accesses.push([method, file]);
            const result = await fs[method](file, ...args);
            if (method !== 'open') return result;
            return {
                stat: () => result.stat(), close: () => result.close(),
                read(buffer, offset, length, position) {
                    state.reads.push({ length, position });
                    return result.read(buffer, offset, length, position);
                }
            };
        };
    }
    state.team = createAiTeam({ root, home, store, fs: spy, now: () => state.time,
        readers: state.readers, listProcesses: async () => { state.calls++; return state.processes; } });
    state.rows = () => store.db.prepare('SELECT * FROM ai_quota_snapshot ORDER BY id').all();
    state.write = async (content, date = '2026/12/12') => {
        const file = path.join(sessions, date, 'prueba.jsonl');
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, content);
        return file;
    };
    state.reserve = rows => fs.writeFile(board, [
        '# Tablero', '## Reservas', '', '| Agente | Archivos | Tarea | Desde | Última señal |',
        '| --- | --- | --- | --- | --- |', ...rows, '', '## Bitácora',
        '| Codex | `ignorar` | Otra | 2026-12-12 10:00 | 2026-12-12 12:00 |'
    ].join('\r\n'));
    await state.reserve([]);
    state.codex = { name: 'Codex.exe', commandLine: 'codex exec --cd "' + root + '"' };
    state.get = async (id = 'codex', options) => (await state.team.snapshot(options)).agents.find(a => a.id === id);
    return Object.assign(state, { sessions, board });
}

test('Codex solo lee el final de la sesión más reciente y descarta conversaciones', async t => {
    const s = await setup(t);
    const old = await s.write(line(10, start + hour));
    await fs.utimes(old, 1, 1);
    const file = await s.write(['x'.repeat(300000), line(20, start + hour), line(40, start + hour),
        '{"payload":{"rate_limits":null}}', '{"mensaje":"privado"}', '{"rate_limits":'].join('\n'), '2026/12/05');
    await s.write(line(90, start + hour), '2026/12/04');
    const a = await s.get();
    assert.equal(a.usageObservedAt, start);
    assert.deepEqual(a.windows, [
        { id: '5h', label: '5 h', usedPercent: 40, resetsAt: start + hour, windowMinutes: 300 },
        { id: 'semana', label: 'Semanal', usedPercent: 38, resetsAt: start + 48 * hour, windowMinutes: 10080 }
    ]);
    assert.deepEqual(s.reads, [{ length: 262144, position: (await fs.stat(file)).size - 262144 }]);
    for (const [method, target] of s.accesses) {
        assert.ok(target === s.board || target.startsWith(s.sessions + path.sep));
        if (method === 'open') assert.equal(target, file);
        if (method === 'readFile') assert.equal(target, s.board);
    }
    assert.doesNotMatch(JSON.stringify([a, s.rows()]), /privada|privado/);
});

test('Una ventana vencida conserva el último uso real y registra un solo reinicio al avanzar', async t => {
    const s = await setup(t);
    await s.write(line(30, start + hour));
    await s.get();
    await s.write(line(40, start + hour));
    await s.get();
    s.time += hour + 1000;
    const w = (await s.get()).windows[0];
    assert.equal(w.usedPercent, 0);
    assert.equal(w.stale, true);
    assert.equal(s.rows().length, 3);
    assert.deepEqual(s.team.resets(), []);
    await s.write(line(2, start + 6 * hour, s.time));
    await s.get();
    await s.get();
    assert.equal(s.rows().length, 4);
    assert.deepEqual(s.team.resets(), [{ id: 1, agent: 'codex', window: '5h', resetAt: start + hour,
        usedBefore: 40, detected: s.time, text: 'Codex · ventana de 5 h reiniciada (había usado 40 %)' }]);
    await s.write(line(2, start + 7 * hour, s.time));
    await s.get();
    assert.equal(s.team.resets().length, 1);
    s.time += 7 * hour;
    await s.write(line(3, start + 12 * hour, s.time));
    await s.get();
    assert.deepEqual(s.team.resets({ limit: 1 }).map(r => r.resetAt), [start + 7 * hour]);
    assert.equal(s.team.resets().length, 2);
});

const fresh = '| Codex | `b`, `c` | Motor | 2026-12-12 09:00 | 2026-12-12 10:00 |';
const expired = '| Codex | `a`, `b` | Wiki | 2026-12-12 08:00 | 2026-12-12 09:59 |';

test('Agrupa reservas en hora de Panamá y distingue actividad sin reserva', async t => {
    const s = await setup(t);
    s.processes = [s.codex, { name: 'node.exe', commandLine: 'node Claude.js' }];
    await s.reserve([fresh, expired, expired.replace('Codex', 'Claude')]);
    const a = await s.get();
    assert.equal(a.status, 'trabajando');
    assert.deepEqual(a.reservation.files, ['b', 'c', 'a']);
    assert.equal(a.reservation.lastSignal, start - 2 * hour);
    assert.equal((await s.get('claude')).status, 'reserva-vencida');
    s.time++;
    assert.equal((await s.get()).status, 'reserva-vencida');
    await s.reserve([]);
    assert.equal((await s.get()).status, 'disponible');
    assert.equal((await s.get()).running, true);
});

test('Sin sesiones ni lectores, ignora procesos ajenos y respeta caché y actualización manual', async t => {
    const s = await setup(t);
    s.processes = [{ name: 'codex.exe', commandLine: 'codex exec otro' },
        { ...s.codex, commandLine: s.codex.commandLine.replace('exec', 'app') }];
    assert.deepEqual((await s.team.snapshot()).agents.map(a => a.status),
        ['sin-datos', 'sin-datos', 'apagado', 'sin-datos']);
    s.processes = [s.codex];
    s.time += 19999;
    assert.equal((await s.get()).running, false);
    s.time++;
    assert.equal((await s.get()).running, true);
    s.processes = [];
    assert.equal((await s.get('codex', { refresh: true })).running, false);
    assert.equal(s.calls, 3);
});

test('El límite tiene prioridad sobre reservas vigentes o vencidas hasta que vence la ventana', async t => {
    const s = await setup(t);
    s.processes = [s.codex];
    await s.write(line(100, start + 1000));
    await s.reserve([fresh]);
    assert.equal((await s.get()).status, 'limite');
    await s.reserve([expired]);
    assert.equal((await s.get()).status, 'limite');
    s.time += 2000;
    assert.equal((await s.get()).status, 'reserva-vencida');
});

test('Los lectores son independientes y los modelos rápidos solo muestran proveedores configurados', async t => {
    const s = await setup(t);
    s.readers.claude = () => ({ observedAt: start, windows: [
        { id: 'semana', label: 'Semanal', usedPercent: 100, resetsAt: start + hour, windowMinutes: 10080 }
    ] });
    s.readers.ollama = async () => ({ ok: true });
    s.readers.fast = () => ({ groq: { configured: true }, otro: { configured: false } });
    assert.equal((await s.get('claude')).status, 'limite');
    assert.equal((await s.get('ollama')).status, 'disponible');
    assert.equal((await s.get('rapidos')).plan, 'groq');
    s.readers.claude = () => { throw new Error('Sin conexión'); };
    assert.equal((await s.get('claude')).status, 'sin-datos');
    assert.equal((await s.get('rapidos')).status, 'disponible');
});
