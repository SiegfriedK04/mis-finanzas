import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { crearIndice, corpus } from '../server/asistente/clasificador.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';

function casa(t) {
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    return store;
}

test('Índice local, umbrales y tiempo medio en mil frases',()=>{
    const inicio=performance.now(), memoria=process.memoryUsage().heapUsed;
    const clasificar=crearIndice(corpus);
    const ms=performance.now()-inicio, mb=(process.memoryUsage().heapUsed-memoria)/1048576;
    assert.equal(clasificar('total gastado').nivel,'alta');
    assert.equal(clasificar('brisa').nivel,'media');
    assert.equal(clasificar('zzz xxx').nivel,'baja');
    const desde=performance.now();
    for (let i=0;i<1000;i++) {
        const f=corpus[Math.floor(i*corpus.length/1000)];
        assert.equal(clasificar(f.texto).intencion,f.intencion,f.texto);
    }
    const media=(performance.now()-desde)/1000;
    console.log('Índice local',Math.round(ms),'ms, memoria adicional',mb.toFixed(1),'MiB, media',media.toFixed(3),'ms');
    assert.ok(ms<6000 && media<45 && mb<100);
});

test('Controles breves solo durante diez minutos y en el perfil que escuchó música',async t=>{
    let reloj=1e9;
    const llamadas=[];
    const spotify={nowPlaying:async()=>({playing:true,title:'Sol Lunar',device:{volume:50}}),
        ...Object.fromEntries(['next','previous','volume'].map(k=>[k,async(...args)=>llamadas.push([k,...args])]))};
    const motor=crearMotor({store:casa(t),fuentes:{spotify},now:()=>reloj});
    const decir=(pregunta,perfil='owner')=>motor.responder({pregunta,perfil});
    for (const p of ['otra','pasa','la de antes','la siguiente','más bajo']) assert.match((await decir(p)).answer,/Te refieres/);
    await decir('qué suena');
    reloj+=599999;
    await decir('otra','member');
    for (const p of ['otra','pasa','la de antes','la siguiente','más bajo']) await decir(p);
    reloj+=600000;
    assert.match((await decir('pasa')).answer,/Te refieres/);
    assert.deepEqual(llamadas,[['next','owner'],['next','owner'],['previous','owner'],['next','owner'],['volume','owner',40]]);
});

test('Las propuestas se descartan y las elecciones quedan en el perfil', t=>{
    const store=casa(t);
    const motor=crearMotor({store});
    const frase='consulta turquesa';
    motor.aprendizaje.elegir('owner',{frase,intent:'pagos'});
    const v=motor.vocabulario;
    v.proponer('owner',frase,'codex','agenda');
    assert.equal(v.listar().total,0);
    assert.equal(v.clasificar('owner',frase).intencion,'pagos');
    assert.notEqual(v.clasificar('member',frase).intencion,'pagos');
    store.db.exec("INSERT INTO ai_vocab_propuesta(profile,texto,intencion,origen,confianza,creada) VALUES('member','prueba','agenda','codex',1,1)");
    crearMotor({store});
    assert.equal(store.db.prepare('SELECT estado FROM ai_vocab_propuesta').get().estado,'descartada');
});

test('Clasificación, aclaración y origen de las propuestas sin modelos externos',async t=>{
    const store=casa(t), assistant=createOllamaAssistant({store});
    const router=createAiRouter({store,assistant});
    const ask=question=>store.asProfile('owner',()=>router.ask({profile:'owner',question}));
    const r=await ask('total gastado');
    assert.equal(r.intencion,'gastos');
    router.feedback('owner',{messageId:r.messageId,valor:'mal',esperaba:'otro período'});
    const v=assistant.motor.vocabulario;
    assert.equal(v.listar().total,0);
    assert.equal((await ask('xyzzy Spotify qqqq')).route,'local');
    const sugerida=await ask('tírame un reggae');
    assert.ok(sugerida.quisiste && sugerida.choices.length>=2 && !sugerida.hecho);
    assert.equal(store.db.prepare("SELECT cantidad FROM ai_vocab_uso WHERE via='clasificador'").get().cantidad,2);
});
