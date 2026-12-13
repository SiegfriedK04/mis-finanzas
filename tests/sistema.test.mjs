import test from 'node:test';
import assert from 'node:assert/strict';
import { createSistema, lhmTemps } from '../server/sistema.mjs';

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
    const s = createSistema({ monitors:{disk:()=>({})}, run: async (file,args) => {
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
