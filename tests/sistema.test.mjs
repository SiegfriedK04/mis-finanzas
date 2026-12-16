import test from 'node:test';
import assert from 'node:assert/strict';
import { createSistema, lhmTemps, powershell } from '../server/sistema.mjs';

test('CPU entre muestras, NVIDIA, temperaturas, caché compartida e historial', async () => {
    let t = 0, calls = 0, n = 0;
    const os = { cpus: () => [{ times: { idle: 30 * ++n, user: 70*n } }], totalmem: () => 10, freemem: () => 4,
        release: () => '11', hostname: () => 'PC', uptime: () => 20 };
    const run = async file => {
        if (file === 'nvidia-smi') return 'RTX, 32, 150, 8000, 67, 50.2';
        calls++;
        return JSON.stringify({ temps: [{Name:'CPU Package',Value:71}] });
    };
    const s = createSistema({ os, run, now: () => t, monitors: { disk: () => ({drive:'C:'}) } });
    const [a,b] = await Promise.all([s.snapshot(), s.snapshot()]);
    assert.equal(a,b);
    assert.equal(a.cpu.usage,70);
    assert.equal(a.memory.used,6);
    assert.equal(a.temperatura,71);
    assert.deepEqual(a.gpu,{ name:'RTX',usage:32,used:150,total:8000,temperature:67,watts:50.2 });
    await s.snapshot();
    assert.equal(calls,1);
    t = 7200000;
    await s.snapshot();
    assert.equal(s.history().length,1);
    s.stop();
});

test('contador gráfico de Windows y ayuda sin temperatura', async () => {
    // sin LibreHardwareMonitor: si está abierto en la PC, su servidor 8085 respondería de verdad
    const s = createSistema({ monitors:{disk:()=>({})}, fetchImpl: async () => { throw Error('sin servidor'); }, run: async (file,args) => {
        if (file === 'nvidia-smi') throw Error();
        return args.at(-1).includes('if ($true)') ? '{"gpu":42.2}' : '{}';
    } });
    const a = await s.snapshot();
    assert.equal(a.gpu.usage,42);
    assert.equal(a.temperatura,null);
    assert.match(a.note,/LibreHardwareMonitor/);
    s.stop();
});

test('temperatura desde el servidor local de LibreHardwareMonitor, solo de la rama del procesador', async () => {
    const arbol = { Text: 'Sensor', Children: [{ Text: 'LAPTOP', Children: [
        { Text: 'Intel Core i7-10750H', ImageURL: 'images_icon/cpu.png', Children: [
            { Text: 'Temperatures', Children: [{ Text: 'CPU Package', Value: '64,0 °C', Children: [] }, { Text: 'CPU Core #1', Value: '61.0 °C', Children: [] }] },
            { Text: 'Load', Children: [{ Text: 'CPU Total', Value: '12.0 %', Children: [] }] }] },
        { Text: 'NVIDIA GeForce RTX 2070 Super', ImageURL: 'images_icon/nvidia.png', Children: [
            { Text: 'Temperatures', Children: [{ Text: 'GPU Core', Value: '55.0 °C', Children: [] }] }] }] }] };
    const urls = [];
    const fetchImpl = async url => { urls.push(url); return { ok: true, json: async () => arbol }; };
    assert.deepEqual(await lhmTemps(fetchImpl), [{ Name: 'CPU Package', Value: 64 }, { Name: 'CPU Core #1', Value: 61 }]);
    assert.equal(urls[0], 'http://127.0.0.1:8085/data.json');
    assert.deepEqual(await lhmTemps(async () => { throw Error('apagado'); }), []);
    const s = createSistema({ monitors: { disk: () => ({}) }, fetchImpl, run: async file => { if (file === 'nvidia-smi') throw Error(); return '{}'; } });
    const a = await s.snapshot();
    assert.equal(a.temperatura, 64);
    assert.equal(a.note, '');
    s.stop();
});

test('historial del equipo: muestra cada 5 minutos, rangos agrupados y patrón semanal', async t => {
    const { openStore } = await import('../server/db.mjs');
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    let t0 = Date.UTC(2026, 11, 14, 15), n = 0;
    const os = { cpus: () => [{ times: { idle: 50 * ++n, user: 50 * n } }], totalmem: () => 100, freemem: () => 25,
        release: () => '11', hostname: () => 'PC', uptime: () => 20 };
    const s = createSistema({ os, store, now: () => t0, fetchImpl: async () => { throw Error(); },
        run: async file => { if (file === 'nvidia-smi') throw Error(); return JSON.stringify({ temps: [{ Name: 'CPU Package', Value: 60 }] }); },
        monitors: { disk: () => ({ drive: 'C:', free: 50e9, total: 100e9 }) } });
    for (let i = 0; i < 3; i++) { await s.grabar(); t0 += 5 * 60000; }
    const h = s.historial('24h');
    assert.equal(h.muestras, 3);
    assert.equal(h.puntos[0].cpu, 50);
    assert.equal(h.puntos[0].memory, 75);
    assert.equal(h.puntos[0].disk_free, 50);
    assert.equal(h.resumen.temp.max, 60);
    assert.equal(h.patron.cpu.dias[0][10], 50);
    const semana = s.historial('7d');
    assert.equal(semana.paso, 1800000);
    assert.ok(semana.puntos.length <= 2 && semana.puntos[0].cpuMax === 50);
});

test('memoria por programa: agrupa procesos por familia, suma los drivers y guarda la evolución', async t => {
    const { agruparProcesos, familia } = await import('../server/sistema.mjs');
    assert.equal(familia('ChatGPT'), 'Codex (app)');
    assert.equal(familia('svchost'), 'Windows');
    assert.equal(familia('OCControl.Service'), 'Alienware / Dell');
    assert.equal(familia('algo-raro'), 'Otros');
    const g = agruparProcesos({ p: [{ n: 'svchost', c: 90, m: 1200 }, { n: 'explorer', c: 1, m: 300 }, { n: 'OCControl.Service', c: 1, m: 900 }], np: 1073741824, pp: 0 });
    assert.deepEqual(g.map(x => [x.nombre, x.mb, x.n]), [['Windows', 1500, 91], ['Drivers de Windows (memoria reservada)', 1024, 0], ['Alienware / Dell', 900, 1]]);

    const { openStore } = await import('../server/db.mjs');
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    let ts = Date.UTC(2026, 11, 14, 15), oc = 200;
    const os = { cpus: () => [{ times: { idle: 1, user: 1 } }], totalmem: () => 100, freemem: () => 50, release: () => '11', hostname: () => 'PC', uptime: () => 1 };
    const s = createSistema({ os, store, now: () => ts, fetchImpl: async () => { throw Error(); }, monitors: { disk: () => ({}) },
        run: async (file, args) => {
            if (file === 'nvidia-smi') throw Error();
            if (String(args.at(-1)).includes('Group-Object ProcessName')) return JSON.stringify({ p: [{ n: 'OCControl.Service', c: 1, m: oc }, { n: 'node', c: 2, m: 80 }], np: 500 * 1048576, pp: 0 });
            return '{}';
        } });
    for (let i = 0; i < 4; i++) { await s.grabar(); ts += 5 * 60000; oc += 400; }
    const r = await s.procesos('24h');
    assert.equal(r.ahora[0].nombre, 'Alienware / Dell');
    assert.equal(r.ahora[0].mb, 1400);
    const serie = r.series.find(x => x.nombre === 'Alienware / Dell');
    assert.deepEqual(serie.puntos.map(p => p.mb), [200, 600, 1000, 1400]);
    assert.ok(r.series.some(x => x.nombre === 'Drivers de Windows (memoria reservada)'));
});

test('La tarjeta gráfica se lee una sola vez para el monitor y el modo juego', async () => {
    let t = 0, lecturas = 0;
    const os = { cpus: () => [{ times: { idle: 1, user: 1 } }], totalmem: () => 10, freemem: () => 4, release: () => '11', hostname: () => 'PC', uptime: () => 20 };
    const run = async (file, args) => {
        if (file === 'nvidia-smi') {
            if (args[0].startsWith('--query-gpu')) { lecturas++; return 'RTX, 10, 150, 8000, 60, 50'; }
            return '';
        }
        return JSON.stringify({});
    };
    const s = createSistema({ os, run, now: () => t, monitors: { disk: () => ({ drive: 'C:' }) } });
    await s.snapshot();
    t = 2000;
    assert.equal((await s.gpuOcupada()).ocupada, false);
    assert.equal(lecturas, 1);   // el monitor ya la había leído hace menos de 5 s
    t = 40000;
    await s.gpuOcupada();
    assert.equal(lecturas, 2);
    s.stop();
});

test('Cada monitor tiene su cola de PowerShell: uno lento no frena a otro, y dentro de uno se serializa', async () => {
    const orden = [];
    let soltar;
    const lento = new Promise(r => { soltar = r; });
    const run = async (_, args) => {
        const nombre = args.at(-1).split('; ').at(-1);
        orden.push('inicio ' + nombre);
        if (nombre === 'lento') await lento;
        orden.push('fin ' + nombre);
        return '{}';
    };
    const a = powershell(run, 'lento', 'red');
    const b = powershell(run, 'rapido', 'sistema');
    const c = powershell(run, 'detras', 'red');
    await b;
    assert.deepEqual(orden, ['inicio lento', 'inicio rapido', 'fin rapido']);
    soltar();
    await Promise.all([a, c]);
    assert.deepEqual(orden.slice(3), ['fin lento', 'inicio detras', 'fin detras']);
});
