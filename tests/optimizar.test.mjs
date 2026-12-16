import test from 'node:test';
import assert from 'node:assert/strict';
import { crearOptimizador, vigilarMemoria } from '../server/optimizar.mjs';

const proceso = (Name, ProcessId, ParentProcessId = 0, Paquete = false) =>
    ({ Name, ProcessId, ParentProcessId, Paquete, WorkingSetSize: 10485760, SessionId: 1 });

test('CIM simulado agrupa por paquete y vuelve a comprobar antes de taskkill', async () => {
    const tasklist = [proceso('node.exe', process.pid), proceso('EpicGamesLauncher.exe', 11),
        proceso('EpicWebHelper.exe', 12, 11), proceso('ChatGPT.exe', 13, 0, true),
        proceso('codex.exe', 14, 13, true), proceso('ChatGPT.exe', 15), proceso('chrome.exe', 16)];
    const cierres = [], registro = [];
    let lecturas = 0;
    const run = async (archivo, args) => {
        if (archivo === 'powershell.exe') { lecturas++; return JSON.stringify(tasklist); }
        assert.equal(archivo, 'taskkill');
        cierres.push(args);
    };
    const opt = crearOptimizador({ run, log:{ log: linea => registro.push(linea) }, voz:{ cerrar:()=>cierres.push('voz') } });
    const vista = await opt.memoria();
    assert.equal(vista.apps.find(a => a.id === 'codex-app').procesos, 2);
    assert.equal(vista.apps.find(a => a.id === 'epic').mb, 20);
    assert.ok(vista.otros.some(a => a.nombre === 'chatgpt.exe' && !('id' in a)));
    await opt.memoria();
    assert.equal(lecturas, 1);
    tasklist.push(proceso('codex.exe', 17, 16, true));
    const resultado = await opt.optimizar({ apps:['codex-app','epic'], voz:true });
    assert.match(resultado.errores[0].motivo, /codex exec/);
    assert.deepEqual(resultado.cerradas, ['epic','voz']);
    assert.deepEqual(cierres, [['/T','/F','/FI','IMAGENAME eq EpicGamesLauncher.exe','/PID','11'],'voz']);
    assert.match(registro[0], /Sistema · optimizar · epic, voz/);
    tasklist.push(proceso('chrome.exe', 18, 12));
    assert.equal((await opt.optimizar({apps:['epic'],voz:false})).errores.length, 1);
    await assert.rejects(opt.optimizar({apps:['epic'],voz:false,pid:16}), {code:400});
    assert.equal(cierres.length, 2);
});

test('El aviso requiere dos lecturas bajas consecutivas y espera tres horas', async () => {
    let hora = 0, gb = 1;
    const avisos = [];
    const revisar = vigilarMemoria({notify:(tipo,aviso)=>avisos.push(aviso)}, {freemem:()=>gb * 1024**3}, ()=>hora);
    await revisar();
    gb = 1.5;
    await revisar();
    gb = 1;
    await revisar();
    assert.equal(avisos.length, 0);
    await revisar();
    assert.deepEqual(avisos[0].profiles, ['owner']);
    assert.equal(avisos[0].url, '/#estado');
    hora = 3 * 3600000 - 1;
    await revisar();
    assert.equal(avisos.length, 1);
    hora++;
    await revisar();
    assert.equal(avisos.length, 2);
});
