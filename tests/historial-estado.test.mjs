import test from 'node:test';
import assert from 'node:assert/strict';
import { tramosConHuecos, faltantes } from '../web/lib/huecos.js';
import { agrupar } from '../server/historial.mjs';
import { createSistema } from '../server/sistema.mjs';
import { openStore } from '../server/db.mjs';

const MIN = 60000;
const pts = (...minutos) => minutos.map(m => ({ ts: m * MIN, v: m }));

test('Huecos de hasta 3 lecturas se unen; los largos se marcan punteados', () => {
    const paso = 2 * MIN;
    assert.equal(faltantes(0, 8 * MIN, paso), 3);
    // 0,2,4 y luego 12 (faltan 3: 6,8,10) → una sola línea
    let r = tramosConHuecos(pts(0, 2, 4, 12), 'v', paso);
    assert.equal(r.solidos.length, 1);
    assert.equal(r.punteados.length, 0);
    // 4 → 14 (faltan 4) → dos tramos y un trazo punteado entre ellos
    r = tramosConHuecos(pts(0, 2, 4, 14, 16), 'v', paso);
    assert.deepEqual(r.solidos.map(t => t.map(p => p.v)), [[0, 2, 4], [14, 16]]);
    assert.deepEqual(r.punteados.map(([a, b]) => [a.v, b.v]), [[4, 14]]);
});

test('Las lecturas vacías no parten la línea si el hueco es corto, y el paso infinito no corta', () => {
    const datos = [{ ts: 0, v: 1 }, { ts: 2 * MIN, v: null }, { ts: 4 * MIN, v: 3 }];
    assert.equal(tramosConHuecos(datos, 'v', 2 * MIN).solidos.length, 1);
    assert.equal(tramosConHuecos(pts(0, 1000), 'v', Infinity).solidos.length, 1);
    assert.deepEqual(tramosConHuecos([], 'v', 2 * MIN), { solidos: [], punteados: [] });
});

test('Con promedios por bloque (24 h, 7 días, 30 días) la línea queda continua', () => {
    const filas = Array.from({ length: 288 }, (_, i) => ({ ts: i * 5 * MIN, cpu: i % 10 }));
    for (const paso of [5 * MIN, 30 * MIN, 120 * MIN]) {
        const puntos = paso > 5 * MIN ? agrupar(filas, ['cpu'], paso) : filas;
        const r = tramosConHuecos(puntos, 'cpu', paso);
        assert.equal(r.solidos.length, 1, 'paso ' + paso);
        assert.equal(r.punteados.length, 0);
    }
    // PC apagada 3 h entre dos tramos de 7 días (bloques de 30 min): punteado
    const dias = [...filas.slice(0, 100), ...filas.slice(136)];
    const r = tramosConHuecos(agrupar(dias, ['cpu'], 30 * MIN), 'cpu', 30 * MIN);
    assert.equal(r.punteados.length, 1);
});

function crear({ store = null } = {}) {
    let t = 1_000_000;
    const lecturas = [];
    const os = { cpus: () => [{ times: { idle: 1, user: 1, sys: 1, nice: 0, irq: 0 } }], totalmem: () => 100, freemem: () => 50, uptime: () => 10, hostname: () => 'PC', release: () => '10' };
    const run = async (file, args) => { lecturas.push(file); return file === 'nvidia-smi' ? '30, 40, 1000, 8000' : JSON.stringify({ temps: [{ Name: 'Package', Value: 50 }] }); };
    const s = createSistema({ os, run, now: () => t, store, monitors: { disk: () => ({ drive: 'C:' }) }, fetchImpl: async () => { throw Error('x'); } });
    return { s, lecturas, avanzar: ms => t += ms };
}

test('La lectura combinada no se solapa: dos peticiones seguidas comparten una sola', async () => {
    const { s, lecturas } = crear();
    const [a, b] = await Promise.all([s.snapshot(), s.snapshot()]);
    assert.equal(a, b);
    assert.equal(lecturas.filter(f => f === 'powershell.exe').length, 1);
});

test('history() completa las últimas 2 h con las muestras guardadas antes de la primera lectura en memoria', async () => {
    const store = openStore(':memory:');
    const { s, avanzar } = crear({ store });
    const ahora = 1_000_000;
    const ins = store.db.prepare('INSERT INTO sys_sample(ts,cpu,memory,gpu,temp) VALUES (?,?,?,?,?)');
    for (const m of [60, 50, 40]) ins.run(ahora - m * MIN, 10, 50, 5, 60);
    await s.snapshot();
    const h = s.history();
    assert.equal(h.length, 4);
    assert.deepEqual(h.map(p => p.ts), [ahora - 60 * MIN, ahora - 50 * MIN, ahora - 40 * MIN, ahora]);
    assert.equal(h[0].temperatura, 60);
    avanzar(0);
    store.db.close();
});
