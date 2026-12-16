import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { crearInvestigador } from '../server/asistente/investigar.mjs';
import { casa } from './revision-1833.mjs';

function preparar(t) {
    const store=openStore(':memory:');
    t.after(()=>store.db.close());
    const {fuentes,enviados}=casa();
    const motor=crearMotor({store,fuentes});
    const pedir=(pregunta,perfil='owner')=>motor.responder({perfil,pregunta,hoy:'2026-12-15'});
    return {motor,fuentes,enviados,pedir,store};
}

test('La lectura webOS y el apodo tienen prioridad sobre la foto anterior',async t=>{
    const {fuentes,store,pedir,enviados}=preparar(t);
    store.setSetting('equipos:alias',{'webos:tv':['Estivi']});
    store.setSetting('tv:entrada:webos:tv','HDMI_3');
    await pedir('abre HDMI en Estiví');
    assert.deepEqual(enviados,[['webos:tv','switch_input','HDMI_3']]);
    fuentes.devices.tvStatus=async()=>({online:false,state:'Apagado'});
    assert.match((await pedir('estado de la tele')).answer,/Estivi está apagada/);
    fuentes.devices.tvStatus=async()=>({online:false,state:'Apagado',encendidoReciente:true});
    assert.match((await pedir('detectas a la TV')).answer,/Estivi está encendida/);
});

test('Una confirmación tardía se dirige al perfil que pidió la canción',async t=>{
    const {motor,fuentes,pedir}=preparar(t);
    t.mock.timers.enable({apis:['setTimeout']});
    const mensajes=[];
    motor.alConfirmar((...args)=>mensajes.push(args));
    fuentes.spotify.nowPlaying=async()=>null;
    const r=await pedir('Reproduce Golden de K-Pop Demon Hunters','member');
    assert.match(r.answer,/Mandé.*HUNTR.*álbum.*Te aviso/);
    fuentes.spotify.nowPlaying=async()=>({playing:true,uri:'u:golden',device:{id:'eco'}});
    t.mock.timers.tick(3000);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(mensajes.length,1);
    assert.equal(mensajes[0][0],'member');
    assert.match(mensajes[0][1],/Ya suena.*Golden/);
});

test('Solo el mismo perfil puede confirmar el nombre recién dictado',async t=>{
    const {fuentes,pedir,enviados}=preparar(t);
    fuentes.spotify.searchArtists=async()=>[];
    const q='Literalmente se escribe como lo escribiste';
    assert.match((await pedir('Reproduce una canción de Nube Azul')).answer,/Cómo se escribe/);
    fuentes.spotify.searchArtists=async()=>[{name:'Nube Azul'}];
    fuentes.spotify.search=async()=>({tracks:[{title:'Mar',artists:['Nube Azul'],uri:'u:mar'}]});
    await pedir(q,'member');
    assert.equal(enviados.length,0);
    await pedir(q);
    assert.deepEqual(enviados,[['spotify','play','u:mar']]);
});

test('La tarifa de la visa se investiga sin datos del perfil y actualiza los costos',async t=>{
    const {motor,store,pedir}=preparar(t);
    motor.conversacion.conectar(crearInvestigador({store,consultar:async ficha=>{
        assert.doesNotMatch(JSON.stringify(ficha),/Gabriel|Stephany|owner|viajeros/);
        return {datos:[{clave:'requisitos',nombre:'Visa B1/B2',detalle:'',zona:'',horario:'',
            precio:190,fuente:'https://travel.state.gov/',consultado:'2026-01-01'}]};
    }}));
    for (const q of ['Si quisiera ir a Nueva York','tres días en febrero de 2027','somos dos']) await pedir(q);
    const r=await pedir('No tenemos visa, ¿cuánto costaría eso en Panamá?');
    assert.equal(r.plan.costos.partes.find(p=>p.nombre==='Visa B1/B2').monto,380);
    assert.match(r.answer,/Para 2 personas, 3 días en Nueva York en febrero/);
});
