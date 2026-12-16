import test from 'node:test';
import assert from 'node:assert/strict';
import { probarCasa, aprendidas } from '../server/asistente/probar.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { openStore } from '../server/db.mjs';
import { casa } from './revision-2105.mjs';
import { promptVoz } from '../server/asistente/entidades.mjs';
import { TiempoMusica } from '../server/plazo-musica.mjs';
import { createAiRouter } from '../server/ai-router.mjs';

for (const modo of ['comprobar','equipos']) test('Probar Casita · '+modo,async()=>{
    const {fuentes:f}=casa();
    const lista=await f.devices.entities(), ordenes=[];
    const falla=n=>{ordenes.push(n);throw Error('fallo simulado');};
    f.devices.overview=async()=>({devices:lista});
    f.devices.act=async a=>falla(a.value);
    f.devices.volumenTV=async(_,n)=>n===undefined?33:falla(n);
    f.alexa.volume=async(_,n)=>falla(n);
    f.spotify.nowPlaying=async()=>({playing:true});
    f.spotify.pause=async()=>falla('pausa');
    f.spotify.play=async()=>ordenes.push('sigue');
    f.voz={estado:async()=>({voz:true,transcribir:true})};
    lista[0].alias=['192.0.2.3','$88','aa:bb:cc:dd:ee:ff','Aire'];
    let foto;
    const r=await probarCasa(f,'owner',modo,x=>{foto=x;});
    assert.equal(r.foto,true);
    assert.deepEqual(ordenes,modo==='equipos'?['MID_HIGH','LOW_MID',34,33,39,40,'pausa','sigue']:[]);
    assert.equal(foto.ordenes.length,ordenes.length);
    assert.deepEqual(foto.equipos[0].apodos,['Aire']);
    assert.equal(Object.keys(foto.busquedas).length,6);
    assert.doesNotMatch(JSON.stringify(foto),/serial|uri|ac1|webos:tv/);
    if (modo==='equipos') {
        f.devices.overview=async()=>({devices:lista,stale:true});
        lista[2].state='Apagado';
        f.spotify.nowPlaying=async()=>null;
        f.alexa.nowPlaying=async()=>({volume:0});
        ordenes.length=0;
        await probarCasa(f,'owner',modo,async()=>{});
        assert.deepEqual(ordenes,[]);
    }
});

function entorno(t) {
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    const {fuentes,enviados}=casa();
    const motor=crearMotor({store,fuentes});
    return {store,fuentes,enviados,motor,decir:(pregunta,perfil='owner')=>motor.responder({pregunta,perfil})};
}

test('La elección musical se recuerda y se olvida solo para quien la hizo',async t=>{
    const {store,fuentes,decir,enviados}=entorno(t);
    let consultas=0;
    fuentes.spotify.search=async()=>{consultas++;return {tracks:['Otra','Kylie Cantrall'].map((a,i)=>({
        title:'Wicked Wonderland',artists:[a],uri:'tema'+i}))}};
    assert.equal((await decir('Pon Wicked Wonderland')).choices.length,2);
    await decir('Elijo la pista 2');
    await decir('Pon Wicked Wonderland');
    assert.deepEqual(enviados.map(e=>e[2]),['tema1','tema1']);
    assert.equal(consultas,1);
    assert.match(promptVoz((k,d)=>store.getSetting(k,d),'owner'),/Kylie Cantrall/);
    assert.equal((await decir('Pon Wicked Wonderland','member')).choices.length,2);
    const [tema]=aprendidas(store,'owner');
    aprendidas(store,'owner',tema.id);
    assert.equal((await decir('Pon Wicked Wonderland')).choices.length,2);
});

test('Volumen de la Echo propia y repetición sin enviar otra orden',async t=>{
    const {fuentes,decir,enviados}=entorno(t);
    fuentes.alexa.devices=async()=>['Stephany','Gabriel'].map(name=>({name:'Echo Dot de '+name,serial:name}));
    fuentes.spotify.nowPlaying=async()=>{throw Error('sin Spotify')};
    const r=await decir('Baja el volumen de Echo Dot');
    for (const q of ['*repeat*','repite','repítelo','¿qué dijiste?']) assert.equal((await decir(q)).answer,r.answer);
    assert.notEqual((await decir('repite','member')).answer,r.answer);
    assert.deepEqual(enviados,[['volumen','Gabriel',30]]);
});

test('Una orden demorada se sigue comprobando',async t=>{
    const {fuentes,motor,decir}=entorno(t);
    fuentes.spotify.playPlaylist=async()=>{throw new TiempoMusica()};
    fuentes.spotify.nowPlaying=async()=>({playing:true,uri:'u:golden',device:{id:'eco'}});
    const avisos=[];
    motor.alConfirmar((_,texto)=>avisos.push(texto));
    t.mock.timers.enable({apis:['setTimeout']});
    assert.match((await decir('Reproduce Golden de K-Pop')).answer,/Te aviso/);
    t.mock.timers.tick(3000);
    await new Promise(r=>setImmediate(r));
    assert.match(avisos[0],/Ya suena/);
});

test('El respaldo recibe conversación local sin montos, red ni otros perfiles',async t=>{
    const {store}=entorno(t);
    let historia;
    const assistant={local:async({question})=>question.startsWith('local')?{answer:'Respuesta '+question,model:'Casita'}:null};
    const cli=[{id:'claude',ask:async o=>{historia=o.history;return {answer:'Respuesta externa'}}}];
    const router=createAiRouter({store,assistant,providers:{cli}});
    for(const question of ['local saludo','local $30','local wifi','local otra'])
        await router.ask({profile:'owner',question});
    await router.ask({profile:'member',question:'local ajena'});
    await router.ask({profile:'owner',question:'Explica el origen de las estrellas',mode:'deep'});
    assert.deepEqual(historia.map(m=>m.content),['local saludo','Respuesta local saludo','local otra','Respuesta local otra']);
});

test('Los niveles de ThinQ y el equipo reciente ganan a la selección pendiente',async t=>{
    const {decir,enviados,fuentes}=entorno(t);
    fuentes.spotify.search=async()=>({tracks:[{title:'Ultron',artists:['Grupo'],uri:'u:otra'}]});
    await decir('Reproduce un tema raro');
    await decir('¿Cuál es el estado de Ultrón?');
    for(const [q,valor] of [
        ['Ponlo en velocidad bajo','LOW'],['Pon Ultron nivel 4','MID_HIGH'],
        ['Pon el ventilador de Ultrón en el 4','MID_HIGH'],['Pon el ventilador de Ultrón a máxima','HIGH'],
        ['Pon el ventilador de Ultrón en automático','NATURE'],
    ]) {
        enviados.length=0;
        await decir(q);
        assert.deepEqual(enviados,[['ac1','fan',valor]],q);
    }
});

test('Una elección de artista admite el nombre corto y la cola admite dictado aproximado',async t=>{
    const {decir,store,enviados,fuentes}=entorno(t);
    store.setSetting('vocabulario:musica:owner',[{title:'Closet',artists:['Kylie Cantrall'],uri:'k',elegida:true},
        {title:'Crushed',artists:['Freya Skye'],veces:5}]);
    await decir('Pon Closet de Kylie');
    await decir('Reproduce luego la canción Crushed de Frey Sky');
    assert.deepEqual(enviados,[['spotify','play','k'],['spotify','cola','u:crush']]);
});
