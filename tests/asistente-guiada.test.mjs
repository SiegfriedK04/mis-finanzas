import { viajes, fechas, ruidos, confusas } from './revision-1534.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { crearAcciones } from '../server/asistente/acciones.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createAiRouter } from '../server/ai-router.mjs';

const inicio = 'quiero planear un viaje a Nueva York';
function casa(t) {
    const store = openStore(':memory:');
    t.after(()=>store.db.close());
    let reloj = Date.parse('2026-12-15');
    const fuentes = {fetchImpl:async()=>{throw Error('Sin red')},devices:{
        entities:async()=>[{id:'tv',name:'TV de la sala',type:'DEVICE_TV',state:'Encendido',actions:[{id:'power_off'}]}],
        act:async()=>({ok:true}),
    }};
    const crear = ()=>crearMotor({store,fuentes,now:()=>reloj});
    let motor = crear();
    const ask = (pregunta,perfil='a')=>motor.responder({pregunta,perfil,hoy:'2026-12-15'});
    return {store,ask,acciones:crearAcciones({store,fuentes}),reiniciar:()=>{motor=crear()},avanzar:ms=>{reloj+=ms}};
}
test('Viaje, cambios, equipo, costos y las cuatro confirmaciones sin duplicar la meta',async t=>{
    const {store,ask,acciones} = casa(t);
    const meses = [];
    store.summary = mes=>{meses.push(mes);return {realBalance:mes==='2026-11'?900:300}};
    assert.equal((await ask(inicio)).guia.paso,2);
    await ask('en julio');
    assert.equal((await ask('0')).guia.paso,3);
    await ask('5');
    const cambio = await ask('mejor 6 días');
    assert.equal(cambio.guia.resumen.at(-1).valor,'6');
    assert.equal((await ask('apaga la TV de la sala')).intencion,'equipo_accion');
    assert.equal((await ask('sigamos con el viaje')).guia.paso,4);
    for (const texto of ['2','$3,500','museos y parques','moderado']) await ask(texto);
    const {plan,choices} = await ask('hotel medio');
    assert.equal(plan.itinerario.length,6);
    assert.match(plan.itinerario[0].actividades[0],/Museo/);
    assert.equal(plan.clima,null);
    assert.equal(plan.costos.total,960+245*5+60*12+70+150+370);
    assert.deepEqual(meses,['2026-11','2026-10','2026-09']);
    assert.equal(plan.ahorro.mensual,500);
    assert.equal(plan.ahorro.meses,7);
    const vieja = (await ask(choices[0].text)).action;
    assert.equal((await ask('ya tenemos visa')).plan.costos.total,plan.costos.total-370);
    await assert.rejects(acciones.ejecutar(vieja,{perfil:'a'}));
    assert.equal(store.projects().length,0);
    for (const b of choices) {
        const {action} = await ask(b.text);
        await assert.rejects(acciones.ejecutar(action,{perfil:'b'}));
        assert.ok((await acciones.ejecutar({...action,monto:1},{perfil:'a'})).ok);
        await assert.rejects(acciones.ejecutar(action,{perfil:'a'}));
    }
    assert.equal(store.projects().length,1);
    assert.equal(store.projects()[0].target_amount,plan.costos.total-370);
    assert.equal(store.openTasks().length,plan.pendientes.length);
    assert.equal(store.db.prepare('SELECT count(*) n FROM calendar_event').get().n,2);
    assert.equal(store.db.prepare('SELECT count(*) n FROM ai_recordatorio').get().n,3);
});
test('Guía por perfil, retomar tras reiniciar, cancelar y expirar a los 30 minutos',async t=>{
    const {ask,reiniciar,avanzar} = casa(t);
    assert.equal((await ask('planeemos las vacaciones')).guia.paso,1);
    const r = await ask('no sé');
    assert.match(r.answer,/Usaré Nueva York/);
    assert.equal((await ask('ayúdame con el viaje a NY','b')).guia.paso,2);
    await ask('marzo');
    reiniciar();
    assert.equal((await ask('sigamos con el viaje')).guia.paso,3);
    assert.equal((await ask('sigamos con el viaje','b')).guia.paso,2);
    assert.match((await ask('cancelar')).answer,/Cancelé/);
    assert.ok(!(await ask('sigamos con el viaje')).guia);
    avanzar(1800000);
    assert.ok(!(await ask('sigamos con el viaje','b')).guia);
});
test('El enrutador admite respuestas de una cifra durante la guía',async t=>{
    const {store}=casa(t);
    const assistant=createOllamaAssistant({store});
    const router=createAiRouter({store,assistant});
    const ask=question=>store.asProfile('a',()=>router.ask({profile:'a',question}));
    await ask(inicio);
    await ask('marzo');
    assert.equal((await ask('5')).guia.paso,4);
    assert.equal((await ask('2')).guia.paso,5);
});


test('Los viajes hipotéticos y las respuestas parciales conservan la guía por perfil',async t=>{
    const {ask,reiniciar}=casa(t);
    for (const frase of viajes) {
        const r=await ask(frase);
        assert.equal(r.guia?.plantilla,'viaje',frase);
        assert.ok(r.guia.resumen.some(x=>x.campo==='Destino'),frase);
        await ask('cancelar');
    }
    for (const frase of fechas) {
        const {guia}=await ask(viajes[0]);
        const r=await ask(frase);
        assert.equal(r.guia?.id,guia.id,frase);
        assert.ok(!r.action);
        await ask('cancelar');
    }
    await ask(viajes[0]);
    const r=await ask(fechas[0]);
    assert.match(r.answer,/personas/);
    assert.deepEqual(r.guia.resumen.map(x=>x.valor),['Nueva York','Nueva York','3','2027-02']);
    reiniciar();
    assert.equal((await ask('hola','b')).intencion,'saludo');
    assert.match((await ask('el 18')).guia.resumen[1].valor,/2027-02-18 al 2027-02-20/);
    await ask('cancelar');
    await ask(viajes[0]);
    await ask('del 18 al 21');
    assert.match((await ask('en febrero del 2028')).guia.resumen[1].valor,/2028-02-18 al 2028-02-21/);
    await ask('cancelar');
    await ask(viajes[0]);
    assert.match((await ask('del 18 al 21 de enero de 2025')).answer,/pasó/);
    await ask('una semana en febrero del 2028');
    assert.match((await ask('el 26')).guia.resumen[1].valor,/2028-02-26 al 2028-03-03/);
});

test('Ruido y frases desconocidas se aclaran sin modelo, con una línea anónima por turno',async t=>{
    const {store}=casa(t);
    const logs=[];
    const router=createAiRouter({store,assistant:createOllamaAssistant({store}),registroLento:{log:l=>logs.push(l)}});
    for (const question of [...ruidos,...confusas]) {
        const r=await store.asProfile('a',()=>router.ask({profile:'a',question}));
        assert.equal(r.answer,ruidos.includes(question)?'No te escuché bien, ¿me lo repites?':'No te entendí, ¿me lo dices de otra forma?',question);
        assert.equal(logs.length,1);
        assert.match(logs.pop(),/^Asistente · ruta=motor · \d+ ms$/);
    }
});

test('La guía local recibe fechas compuestas y permite una orden explícita sin perder el viaje',async t=>{
    const {ask}=casa(t);
    const {guia}=await ask(inicio);
    assert.match((await ask(fechas[0])).answer,/personas/);
    assert.equal((await ask('apaga la TV de la sala')).intencion,'equipo_accion');
    assert.equal((await ask('hola')).intencion,'saludo');
    assert.equal((await ask('18')).guia.resumen[1].valor,'2027-02-18 al 2027-02-20 · 2 noches');
});

test('Un reintento de respaldo produce una sola línea y el clasificador tiene ruta propia',async t=>{
    const {store}=casa(t);
    const logs=[];
    const assistant={local:async({registro,question})=>{
        if (question==='ejemplo clasificado') {
            registro.clasificador=true;
            return {answer:'Entendido',model:'Casita'};
        }
    }};
    const router=createAiRouter({store,assistant,registroLento:{log:l=>logs.push(l)},providers:{cli:[
        {id:'claude',ask:async()=>{throw Error('Sin servicio');}},
        {id:'codex',ask:async()=>({answer:'Un cuento breve.'})}
    ]}});
    await router.ask({profile:'owner',question:'ejemplo clasificado'});
    await router.ask({profile:'owner',question:'Cuéntame un cuento'});
    assert.equal(logs.length,2);
    assert.match(logs[0],/^Asistente · ruta=clasificador · \d+ ms$/);
    assert.match(logs[1],/^Asistente · ruta=respaldo gpt-6-luna · \d+ ms$/);
});

test('La pregunta por la meta de una tarea pendiente es privada y requiere confirmación',async t=>{
    const {ask}=casa(t);
    await ask('crea una tarea pintar en el proyecto terraza');
    assert.match((await ask('todavía no lo sé')).answer,/monto/);
    assert.equal((await ask('hola','b')).intencion,'saludo');
    assert.equal((await ask('50')).action.type,'tarea_crear');
});
