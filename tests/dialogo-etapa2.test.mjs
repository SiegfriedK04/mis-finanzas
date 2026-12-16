import test from 'node:test';
import assert from 'node:assert/strict';
import {crearMotor} from '../server/asistente/motor.mjs';
import {crearDialogo} from '../server/asistente/dialogo.mjs';
import {openStore} from '../server/db.mjs';
import {paraHablar} from '../server/voz.mjs';
import {casa} from './revision-2105.mjs';

function entorno(t) {
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    const {fuentes,enviados}=casa();
    const motor=crearMotor({store,fuentes});
    return {fuentes,enviados,motor,store,decir:(pregunta,perfil='owner')=>motor.responder({pregunta,perfil,hoy:'2026-12-16'})};
}

test('cada perfil conserva seis turnos, las preguntas caducan y olvidar borra todo',()=>{
    let ahora=0;
    const d=crearDialogo(()=>ahora);
    for(let i=1;i<=7;i++) d.anotar('a',{turno:i,tema:'equipo'});
    d.preguntar('a',{dato:'nivel',hasta:30});
    assert.deepEqual(d.leer('a').turnos,[2,3,4,5,6,7]);
    assert.equal(d.leer('b').pendiente,null);
    ahora=30;
    assert.equal(d.resolver('a'),null);
    ahora=600000;
    assert.equal(d.leer('a').tema,'otro');
    d.anotar('a',{ultima:'algo'});
    d.olvidar('a');
    assert.equal(d.leer('a').ultima,undefined);
});

test('el lector completa el nivel, distingue modo, temperatura y velocidad y conserva Deshacer',async t=>{
    const {decir,enviados,motor}=entorno(t);
    assert.match((await decir('Pon el ventilador de Ultron')).answer,/nivel/);
    assert.equal(motor.dialogo.leer('owner').pendiente.atributo,'fan');
    await decir('el 4','member');
    assert.equal(enviados.length,0);
    assert.ok((await decir('el 4')).action.done);
    await decir('súbele');
    await decir('Ponlo en modo frío');
    await decir('Ponlo en veinticuatro');
    await decir('Ponlo en velocidad automática');
    assert.deepEqual(enviados.map(a=>a.slice(1)),[['fan','MID_HIGH'],['fan','MID'],['mode','COOL'],['temperature',24],['fan','NATURE']]);
    assert.equal(motor.dialogo.leer('owner').turnos.length,6);
});

test('un cambio de tema descarta la pregunta y sí confirma una única opción',async t=>{
    const {decir,motor,enviados}=entorno(t);
    await decir('pon música');
    await decir('¿Qué hora es?');
    assert.equal(motor.dialogo.leer('owner').pendiente,null);
    await decir('Justin Bieber');
    assert.equal(enviados.length,0);
    await decir('pon HMI2');
    await decir('sí');
    assert.deepEqual(enviados,[['webos:tv','switch_input','HDMI_2']]);
});

test('reintenta la primera lectura de estado y reutiliza la foto',async t=>{
    const {decir,fuentes}=entorno(t);
    let veces=0;
    const original=fuentes.devices.entities;
    fuentes.devices.entities=async()=>{if(!veces++) throw Error('sin respuesta');return original();};
    assert.match((await decir('Casita, dime el estado de la televisión')).answer,/encendida/);
    assert.match((await decir('¿la televisión está en sentido?')).answer,/encendida/);
    assert.equal(veces,2);
});

test('la respuesta breve respeta la Echo elegida y la cola activa',async t=>{
    const {decir,fuentes,enviados,motor}=entorno(t);
    fuentes.spotify.devices=async()=>[{name:'Echo sala',id:'sala'},{name:'Echo Dot de Stephany',id:'eco'}];
    await decir('Casita, pon música en Echo Dot de Stephany');
    await decir('Justin Bieber');
    assert.equal(motor.dialogo.leer('owner').musica.aparato.id,'eco');
    await decir('Luego de esa canción, una de Justin Bieber');
    assert.deepEqual(enviados,[['spotify','play','u:baby'],['spotify','cola','u:baby']]);
});

test('si Spotify está en silencio consulta también las Echo',async t=>{
    const {decir,fuentes}=entorno(t);
    fuentes.alexa.nowPlaying=async()=>({state:'PLAYING',title:'Ejemplo'});
    assert.match((await decir('¿Tengo alguna canción reproduciendo?')).answer,/Ejemplo/);
});

test('solo la voz pronuncia el punto decimal y conserva hora, fecha y dinero',()=>{
    assert.equal(paraHablar('25.5 °C, 24,5 °C a las 3:30 del 16.12.2026 por $12.50'),
        '25 punto 5 grados, 24 punto 5 grados a las 3:30 del 16.12.2026 por 12 dólares con 50');
});

test('una canción, un apodo y el volumen de una Echo se resuelven sin cruzar destinos',async t=>{
    const {decir,store,enviados,fuentes}=entorno(t);
    store.setSetting('equipos:alias',{ac1:['Nube','Montaña']});
    fuentes.spotify.searchArtists=async()=>[];
    await decir('pon música');
    await decir('Golden de K-Pop Demon Hunters');
    await decir('Pon Montaña en velocidad baja');
    await decir('Pon el volumen de Echo Dot de Stephany al 30 %');
    assert.deepEqual(enviados,[['spotify','play','u:golden'],['ac1','fan','LOW'],['volumen','E1',30]]);
});

test('el presupuesto y la visa se agregan al mismo viaje sin perder las fechas',async t=>{
    const {decir}=entorno(t);
    await decir('Si quisiera hacer un viaje a Nueva York, ayúdame a hacer un plan.');
    await decir('Serían tres días para febrero de 2027.');
    const visa=await decir('No tenemos la visa');
    const limite=await decir('Preferiríamos no gastar más de 1800 dólares');
    assert.match(visa.answer,/visa/i);
    assert.equal(limite.guia.id,visa.guia.id);
    assert.ok(limite.guia.resumen.some(d=>d.campo==='Presupuesto' && /1,?800/.test(d.valor)));
    assert.ok(limite.guia.resumen.some(d=>d.campo==='Días' && d.valor==='3'));
});
