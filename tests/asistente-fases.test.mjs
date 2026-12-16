import { backup } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { avisoSemanal, reporteSemanal } from '../server/asistente/semanal.mjs';

function casa(t) {
    const store = openStore(':memory:');
    t.after(()=>store.db.close());
    const assistant = createOllamaAssistant({store});
    createAiRouter({store,assistant});
    const ask = question=>store.asProfile('owner',()=>assistant.local({question,profile:'owner'}));
    const ejecutar = (action,perfil='owner')=>store.asProfile(perfil,()=>assistant.acciones.ejecutar(action,{perfil}));
    return {store,ask,ejecutar,aprendizaje:assistant.motor.aprendizaje};
}

for (const [tipo,frase] of Object.entries({
    compra_grande:'quiero comprar una lavadora',evento:'planeemos el cumpleaños de Ana',
    presupuesto_mes:'armemos el presupuesto del mes',proyecto_casa:'quiero pintar el cuarto',
})) test('Guía completa de '+tipo,async t=>{
    const {store,ask,ejecutar} = casa(t);
    store.summary = ()=>({realBalance:200,scheduledRecurring:150});
    assert.equal((await ask(frase)).guia.plantilla,tipo);
    await ask('cancelar');
    assert.ok(!(await ask('sigamos con el plan')).guia);
    let r = await ask(frase);
    for (let i=0;i<5 && r.guia;i++) r = await ask('no sé');
    assert.equal(r.plan.ahorro.mensual,200);
    const vieja = (await ask(r.choices[0].text)).action;
    r = await ask('cambia el presupuesto a $600');
    assert.equal(r.plan.costos.total,600);
    assert.equal(r.plan.ahorro.meses,3);
    if (tipo==='presupuesto_mes') assert.equal(r.plan.costos.partes[0].monto,150);
    await assert.rejects(ejecutar(vieja));
    r = await ask('mejor en tres meses');
    assert.equal(store.projects().length,0);
    for (const b of r.choices) {
        const {action} = await ask(b.text);
        await assert.rejects(ejecutar(action,'member'));
        await assert.rejects(ejecutar({...action,tipo:action.tipo==='meta'?'proyecto':'meta'}));
        assert.ok((await ejecutar(action)).ok);
        await assert.rejects(ejecutar(action));
    }
    assert.equal(store.projects().length,1);
    assert.equal(store.projects()[0].target_amount,600);
    assert.equal(store.openTasks().length,3);
    assert.equal(store.db.prepare('SELECT count(*) n FROM ai_recordatorio').get().n,3);
    assert.equal(store.db.prepare('SELECT count(*) n FROM calendar_event').get().n,0);
});

test('Tarea confirmada, sin repetición, deshacer por perfil y crear proyecto',async t=>{
    const {store,ask,ejecutar} = casa(t);
    store.saveProject({name:'Cuarto',target_amount:300});
    const {action} = await ask('agrega comprar pintura al proyecto del cuarto');
    assert.equal(store.openTasks().length,0);
    await assert.rejects(ejecutar(action,'member'));
    const r = await ejecutar(action);
    assert.equal(store.openTasks()[0].title,'comprar pintura');
    await assert.rejects(ejecutar(action));
    await assert.rejects(ejecutar(r.action,'member'));
    await ejecutar((await ask('deshacer tarea')).action);
    assert.equal(store.openTasks().length,0);
    assert.match((await ask('crea una tarea medir en el proyecto de cocina')).answer,/crearlo/);
    const nueva = await ask('meta de $450');
    assert.equal(store.projects().length,1);
    const creada = await ejecutar(nueva.action);
    assert.equal(store.projects().length,2);
    const tarea = store.openTasks()[0];
    store.saveTask({...tarea,title:'Otra'});
    await assert.rejects(ejecutar(creada.action));
});

test('Semana del administrador, montos ocultos, lunes de Panamá y sin duplicar al reiniciar',async t=>{
    const {store,aprendizaje} = casa(t), {db} = store;
    let ms = Date.parse('2026-12-14T07:59:00-05:00');
    const now = ()=>ms;
    for (const p of ['Casita · al instante','Otro'])
        db.prepare("INSERT INTO ai_call(stamp,profile,module,task,provider,route,private,ms,ok) VALUES(?,'owner','chat','chat',?,'local',1,10,1)").run(ms,p);
    for (const perfil of ['owner','member']) {
        db.prepare('INSERT INTO ai_desconocida(profile,text,created) VALUES(?,?,?)').run(perfil,perfil+' duda',ms);
        const id = db.prepare("INSERT INTO ai_message(profile,role,text,meta,created) VALUES(?,'assistant',?,?,?)").run(perfil,perfil+' respuesta $400',JSON.stringify({provider:'Casita'}),ms).lastInsertRowid;
        db.prepare("INSERT INTO ai_feedback(messageId,profile,valor,esperaba,fecha) VALUES(?,?,'mal',?,?)").run(id,perfil,perfil+' esperaba',ms);
    }
    db.prepare("INSERT INTO ai_message(profile,role,text,meta,created) VALUES('owner','assistant','respuesta externa',?,?)").run(JSON.stringify({provider:'Otro'}),ms);
    db.prepare("INSERT INTO ai_message(profile,role,text,meta,created) VALUES('owner','assistant','respuesta directa',?,?)").run(JSON.stringify({provider:'Casita · al instante'}),ms);
    const {texto} = reporteSemanal({db,now});
    for (const parte of ['50 %','owner duda','owner esperaba','respuesta externa','[monto]']) assert.ok(texto.includes(parte));
    assert.doesNotMatch(texto,/member|400|respuesta directa/);
    const avisos = [], opciones = {store,aprendizaje,now,notifier:{notify:async(c,m)=>avisos.push(m)}};
    const revisar = avisoSemanal(opciones);
    await revisar();
    assert.equal(avisos.length,0);
    ms+=60000;
    await Promise.all([revisar(),revisar()]);
    await avisoSemanal(opciones)();
    ms+=86400000;
    await revisar();
    assert.equal(avisos.length,1);
    assert.deepEqual(avisos[0].profiles,['owner']);
    assert.doesNotMatch(avisos[0].body,/duda|esperaba|respuesta externa/);
});

test('La consola del reporte abre una copia de prueba en modo de solo lectura',async t=>{
    const {store} = casa(t);
    const dir = mkdtempSync(join(tmpdir(),'casita-semana-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const archivo = join(dir,'prueba.db');
    store.db.prepare("INSERT INTO ai_desconocida(profile,text,created) VALUES('owner','consulta simulada $123',?)").run(Date.now());
    await backup(store.db,archivo);
    const texto = execFileSync(process.execPath,['scripts/reporte-asistente.mjs',archivo],{encoding:'utf8'});
    assert.ok(texto.includes('consulta simulada [monto]'));
    assert.ok(!texto.includes('$123'));
});
