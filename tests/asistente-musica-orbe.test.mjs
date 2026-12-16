import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { pedidoMusical } from '../server/asistente/musica.mjs';

function preparar(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const ecos = [{name:'Echo Dot',serial:'a'}, {name:'Echo Dot de Stephany',serial:'b'}];
    const ordenes = [], consultas = [], logs = [];
    let reloj = 0;
    const pista = {title:'Pokémon',artists:['Uno','Dos'],image:'portada',uri:'uno'};
    const spotify = {
        devices:async () => [{name:'TV',id:'tv',active:true}],
        search:async (_,q) => { consultas.push(q); return {tracks:[pista]}; },
    };
    const alexa = { devices:async () => ecos, playMusic:async serial => ordenes.push(serial) };
    const prohibido = () => assert.fail('Intentó consultar un modelo');
    const assistant = createOllamaAssistant({store,spotify,alexa,fetchImpl:prohibido});
    assistant.conversar = prohibido;
    const externo = [{available:()=>true,ask:prohibido}];
    const router = createAiRouter({store,assistant,providers:{fast:externo,cli:externo},
        now:()=>reloj,registroLento:{log:linea=>logs.push(linea)}});
    const decir = async (question,mode='auto',profile='owner') => {
        const r = await store.asProfile(profile,()=>router.ask({question,profile,mode}));
        assert.equal(r.intencion,'musica_poner',question);
        assert.equal(r.route,'local');
        return r;
    };
    return {decir,ecos,spotify,alexa,ordenes,consultas,pista,logs,avanzar:()=>reloj+=4500};
}

test('El dictado de Pokémon se queda en el motor y distingue el destino del país',async t=>{
    const {decir,ordenes,consultas,ecos} = preparar(t);
    ecos.pop();
    for (const sufijo of ['Ecuador','eco','el eco','la echo','Echo Dot']) {
        const r = await decir('Pongo una canción de Pokémon en '+sufijo,'fast');
        assert.equal(consultas.pop(),'Pokémon');
        assert.equal(ordenes.pop(),'a');
        assert.deepEqual(r.cancion,{title:'Pokémon',artist:'Uno, Dos',image:'portada',serial:'a',device:'Echo Dot'});
    }
    assert.equal(pedidoMusical('¿Qué hora es en Ecuador?'),null);
    assert.equal(pedidoMusical('Reproduce Ecuador').cancion,'Ecuador');
});

test('Al elegir la pista pregunta por la Echo, conserva el título y recuerda por perfil',async t=>{
    const {decir,ordenes,pista} = preparar(t);
    pista.title = 'Versión extendida '.repeat(6);
    const pistas = await decir('Reproduce una canción de Pokémon','deep');
    assert.match(pistas.choices[0].label,/^.{1,59}…$/);
    const r = await decir('la pista 1');
    assert.equal(r.answer,'¿En cuál Echo?');
    assert.match(r.resumenVoz,/Di «en la Echo Dot» o «en la Echo Dot de Stephany»/);
    assert.deepEqual(ordenes,[]);
    assert.equal((await decir('en la Echo de Stephany')).cancion.title,pista.title);
    assert.deepEqual(ordenes,['b']);
    pista.title = 'Pokémon';
    const otra = await decir('Reproduce una canción de Pokémon');
    assert.deepEqual(otra.choices[0],{label:'Echo Dot de Stephany',text:'Ponla en Echo Dot de Stephany',primary:true});
    assert.equal((await decir('Reproduce Pokémon','auto','member')).choices[0].label,'Echo Dot');
    assert.equal((await decir(otra.choices[1].text)).cancion.serial,'a');
});

test('El plazo corta Spotify y Alexa sin enviar otra orden y el log omite el pedido',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const {decir,spotify,alexa,ordenes,logs,avanzar} = preparar(t);
    for (const [fuente,metodo,nombre] of [[spotify,'search','Spotify'],[alexa,'devices','Alexa']]) {
        const original = fuente[metodo];
        fuente[metodo] = () => new Promise(()=>{});
        const pendiente = decir('Reproduce Pokémon');
        await new Promise(resolve=>setImmediate(resolve));
        avanzar();
        t.mock.timers.tick(6000);
        assert.match((await pendiente).answer,new RegExp(nombre+' no respondió en 6 segundos'));
        assert.equal(logs.pop(),'Asistente · ruta=motor · 4500 ms');
        fuente[metodo] = original;
    }
    assert.deepEqual(ordenes,[]);
});

test('El Sonidito se busca sin modelo, incluso al continuar con solo el título', async t => {
    const {decir,consultas,pista} = preparar(t);
    pista.title = 'El Sonidito';
    for (const frase of ['la canción el Sonidito','el sonidito','canción El Sonidito','El Sonidito en la Echo','pon el sonidito','Reproduce la canción El Sonidito']) {
        await decir(frase);
        assert.equal(consultas.pop().toLowerCase(),'el sonidito');
    }
    assert.equal(pedidoMusical('¿Qué suena en la Echo?'),null);
});

test('El respaldo no puede inventar acciones ni guardarlas en el historial', async t => {
    const store = openStore(':memory:');
    t.after(()=>store.db.close());
    let answer;
    const router = createAiRouter({store,assistant:{},providers:{cli:[{id:'claude',ask:async()=>({answer,resumenVoz:answer})}]}});
    const pedir = () => router.ask({profile:'owner',question:'Cuéntame un cuento'});
    for (answer of ['Subí','Bajé','Pausé','Anoté','Creé','Envié','Agendé','Te recordaré','Voy a poner','Lo pongo','He seleccionado la canción','Puse la pista','Reproduje música','Encendí la tele','Apagué la luz','Para que suene en tu dispositivo']) {
        const r = await pedir();
        assert.match(r.answer,/^No (pude|ejecuté)/);
        assert.equal(r.resumenVoz,undefined);
        assert.equal(router.history('owner').at(-1).answer,r.answer);
    }
    answer = 'No puse música.';
    assert.equal((await pedir()).answer,answer);
});

test('Si falla Spotify reintenta en la misma Echo por Alexa sin afirmar que suena',async t=>{
    const {decir,spotify,ordenes}=preparar(t);
    spotify.devices=async()=>[{id:'otra',name:'Echo Dot de Stephany'}];
    spotify.playPlaylist=async()=>{ordenes.push('falló');throw Error('sin red');};
    const r=await decir('Reproduce Pokémon en Echo Dot de Stephany');
    assert.deepEqual(ordenes,['falló','b']);
    assert.doesNotMatch(r.answer,/Listo: suena/);
});

test('Si Spotify no confirma, comprueba la Echo por Alexa sin repetir la orden',async t=>{
    const {decir,spotify,alexa,ordenes}=preparar(t);
    spotify.devices=async()=>[{id:'otra',name:'Echo Dot de Stephany'}];
    spotify.playPlaylist=async()=>ordenes.push('spotify');
    spotify.nowPlaying=async()=>{throw Error('error de red');};
    alexa.nowPlaying=async serial=>serial==='b'?{state:'PLAYING',title:'Pokémon',artist:'Uno'}:null;
    const r=await decir('Reproduce Pokémon en Echo Dot de Stephany');
    assert.deepEqual(ordenes,['spotify']);
    assert.match(r.answer,/Listo: suena/);
});
