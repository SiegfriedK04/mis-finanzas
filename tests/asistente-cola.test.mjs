import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';

function casa(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const llamadas = [];
    const anotar = accion => async (...args) => { llamadas.push([accion,...args]); return { ok:true }; };
    const tracks = Array.from({ length:10 }, (_, i) => ({ title:i ? 'Tema ' + i : 'Golden', uri:'spotify:track:' + i }));
    const spotify = {
        search:async () => ({ tracks }), devices:async () => [{ id:'tv', name:'Sala' }],
        nowPlaying:async () => ({ ...tracks[0], playing:true, device:{ id:'tv', type:'TV', name:'Sala' } }),
        queue:async (...args) => { llamadas.push(['cola',...args]); return { queued:args[1].length }; },
        playPlaylist:anotar('poner')
    };
    const alexa = { devices:async () => [{ serial:'1', name:'Cuarto' }, { serial:'2', name:'Cocina' }],
        textCommand:anotar('dj'), nowPlaying:async () => ({ state:'PLAYING', title:'Luz' }) };
    const devices = { entities:async () => [
        { id:'tv', name:'Sala', type:'DEVICE_TV', state:'En línea', alias:['Estivi'] },
        { id:'ac', name:'Aire', type:'DEVICE_AIR_CONDITIONER', state:'Encendido', actions:[{ id:'temperature', value:22 },
            { id:'fan', options:['LOW','LOW_MID','AUTO','MID','MID_HIGH','HIGH'] }] }
    ], apps:async () => [{ id:'net', name:'Netflix' }, { id:'dis', name:'Disney+' }], act:anotar('equipo') };
    store.setSetting('equipos:alias', { tv:['Estivi'] });
    const a = createOllamaAssistant({ store, devices, alexa, spotify });
    return { llamadas, spotify, decir:(question, profile = 'owner') => store.asProfile(profile, () => a.local({ question, profile })) };
}

test('cola activa, referencia por perfil, cantidad y títulos', async t => {
    const { decir, llamadas } = casa(t);
    assert.match((await decir('agrega Golden a la cola')).answer, /1 canción.*Golden/);
    assert.deepEqual(llamadas.pop(), ['cola','owner',['spotify:track:0'],'tv']);
    assert.match((await decir('ponla en cola','member')).answer, /Qué canción/);
    assert.match((await decir('ponla en cola')).answer, /Golden/);
    assert.match((await decir('pon 10 canciones de Freya Skye')).answer, /10 canciones.*Golden.*Tema 9/);
});

test('cola sin reproducción pide aparato y separa la primera canción', async t => {
    const { decir, llamadas, spotify } = casa(t);
    spotify.nowPlaying = async () => null;
    const r = await decir('crea una cola con canciones de KPop Demon Hunters');
    assert.equal(llamadas.length, 0);
    assert.match((await decir(r.choices[0].text)).answer, /Golden.*9 canciones/);
    assert.deepEqual(llamadas[0], ['poner','owner','spotify:track:0','tv']);
    assert.equal(llamadas[1][2].length, 9);
    assert.equal(llamadas[1][2][0], 'spotify:track:1');
});

test('el DJ se explica sin mandar nada a la Echo, y estado musical según el aparato', async t => {
    const { decir, llamadas } = casa(t);
    for (const frase of ['pon el DJ en la Echo', 'pon el DJ de Spotify', 'Reproduce a DJ Fabi en Spotify']) {
        const r = await decir(frase);
        assert.match(r.answer, /DJ de Spotify solo se abre desde la app/);
        assert.equal(r.choices, undefined);
    }
    assert.equal(llamadas.filter(l => l[0] === 'dj').length, 0);
    assert.match((await decir('¿Qué canción suena en la Echo?')).answer, /Luz/);
    assert.match((await decir('¿Qué canción está sonando en la tele?')).answer, /Golden/);
});

test('estado, apodos, HDMI, aplicaciones y ventilador desde el chat', async t => {
    const { decir, llamadas } = casa(t);
    for (const pregunta of ['¿Cómo está Estivi?', '¿Está encendida la tele?', '¿Qué hay prendido?', '¿Cuál es el estado del aire?', '¿A cuánto está el aire?'])
        assert.equal((await decir(pregunta))?.intencion, 'equipo_estado', pregunta);
    assert.equal(llamadas.length, 0);
    for (const [frase, action, value] of [
        ['cambia a HDMI 2 en Estivi','switch_input','HDMI_2'], ['pon la entrada HDMI 1','switch_input','HDMI_1'],
        ['pon Netflix en la tele','launch','net'], ['abre Disney+ en Estivi','launch','dis'],
        ['pon el ventilador del aire en 2','fan','LOW_MID'], ['pon el ventilador del aire en 5','fan','HIGH'],
        ['pon el ventilador del aire en automático','fan','AUTO']
    ]) {
        const r = await decir(frase);
        assert.equal(r?.hecho, true, frase + ' → ' + r?.answer);
        assert.deepEqual(llamadas.pop()[1], { action, value, entity_id:action === 'fan' ? 'ac' : 'tv', confirmed:true });
    }
});
