import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';

function casa(t,fuentes={}) {
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    let tiempo=1000;
    const motor=crearMotor({store,fuentes,now:()=>tiempo});
    return {store, avanzar:ms=>tiempo+=ms, decir:(pregunta,perfil='owner')=>motor.responder({pregunta,perfil})};
}

test('Opciones por perfil durante diez minutos, con Echo y cola',async t=>{
    const ordenes=[];
    const tracks=['Mar','Luna','Sol','Brisa','Noche','Luz azul','Río'].map(title=>({title,artists:['Kylie Cantrall'],uri:title}));
    const preparar=()=>casa(t,{spotify:{
        searchArtists:async()=>[{name:'Kylie Cantrall'}],search:async()=>({tracks}),
        devices:async()=>[{name:'Echo Sala',id:'a'},{name:'Echo Cocina',id:'b'}],
        playPlaylist:async(...args)=>ordenes.push(args),
        queue:async(...args)=>{ordenes.push(args);return {queued:1};}
    }});
    const pedir=decir=>decir('Pon una canción de Kyle Cantrat en la Echo Cocina y luego pon Río');
    for (const [frase,titulo] of [['la 1','Mar'],['la pista 2','Luna'],['elijo la primera','Mar'],['la segunda','Luna'],['esa','Mar'],['la última','Sol'],['Luna','Luna']]) {
        const {decir,avanzar}=preparar();
        assert.equal((await pedir(decir)).choices.length,3);
        assert.ok(!(await decir('la pista 2','member')).hecho);
        avanzar(599000);
        assert.ok((await decir(frase)).hecho,frase);
        assert.deepEqual(ordenes.splice(0),[['owner',titulo,'b'],['owner',['Río'],'b']]);
    }
    for (const frase of ['Ninguna','no me gusta ninguna','otras']) {
        const {decir}=preparar();
        await pedir(decir);
        assert.match((await decir(frase)).choices[0].label,/Brisa/);
        await decir('azul');
        assert.deepEqual(ordenes.splice(0),[['owner','Luz azul','b'],['owner',['Río'],'b']]);
    }
    const {decir,avanzar}=preparar();
    await pedir(decir);
    avanzar(600001);
    assert.ok(!(await decir('Elijo la pista 1')).hecho);
    assert.deepEqual(ordenes,[]);
});

test('Aviso dirigido solo al otro perfil, con canales independientes',async t=>{
    const avisos=[],ecos=[];
    const fuentes={notifier:{notify:async(_,m)=>{avisos.push(m);return 1;}},
        alexa:{status:()=>({connected:true}),say:async(...args)=>ecos.push(args)}};
    const {decir,store}=casa(t,fuentes);
    store.setSetting('profile:member',{callMe:'Estefi'});
    store.setSetting('briefing:member',{echo:'cuarto'});
    for (const frase of ['Jamal e casa','llama a Gabriel','avísale a Estefi mañana','llamal e nadie']) await decir(frase);
    assert.deepEqual(avisos,[]);
    assert.deepEqual(ecos,[]);
    for (const frase of ['Jamal e Stefani','llamal e Estefi','yamá a Stephany','avísale a Estefi']) {
        assert.match((await decir(frase)).answer,/teléfono y en su Echo/);
        assert.deepEqual(avisos.pop().profiles,['member']);
        assert.deepEqual(ecos.pop(),['cuarto','Gabriel te está buscando',true]);
    }
    fuentes.notifier.notify=async()=>0;
    assert.doesNotMatch((await decir('llama a Estefi')).answer,/teléfono/);
    fuentes.alexa.status=()=>({connected:false});
    assert.ok(!(await decir('llama a Estefi')).hecho);
});

test('Charla breve y viajes con duración, sin enviar el salario',async t=>{
    const {decir}=casa(t);
    for (const frase of ['¿Cómo estás?','¿Qué tal?','Estoy muy bien, gracias.','Bien, ¿y tú?','Gracias','De nada','Buenos días','Buenas tardes','Buenas noches','Te quiero','Jaja']) {
        const r=await decir(frase,'member');
        assert.match(r.answer,/Stephany/,frase);
        assert.ok(r.answer.length<80);
    }
    for (const q of ['Cuánto cuesta un viaje a Bogotá','Presupuesto para ir a Bogotá','Cuánto necesito para 7 días en Bogotá','Estima un presupuesto de una semana en Bogotá para dos personas']) {
        const r=await decir(q);
        assert.equal(r.guia.plantilla,'viaje',q);
        assert.match(JSON.stringify(r.guia.resumen),/Bogotá/);
    }
    const r=await decir('Cuánto me sale un viaje de una semana a Bogotá con mi pareja con el salario que ya tenemos registrado');
    assert.doesNotMatch(JSON.stringify(r.guia),/salario/);
    const fechas=await decir(r.choices[0].text);
    assert.match(JSON.stringify(fechas.guia.resumen),/6 noches/);
    assert.match(JSON.stringify(fechas.guia.resumen),/Viajeros","valor":"2/);
});
