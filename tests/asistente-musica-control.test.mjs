import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';

const pista = (title, artista, popularity=30) => ({title,artists:[artista],uri:title + artista,popularity});
function preparar(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const llamadas = [];
    const anotar = k => async (...args) => { llamadas.push([k,...args]); return {queued:1}; };
    const spotify = {
        devices:async () => [{id:'e',name:'Echo'}],
        nowPlaying:async () => ({playing:true,device:{name:'Echo',id:'e',volume:40}}),
        search:async () => ({tracks:[pista('Otra','Saja Boys',99),pista('Golden','Otro'),pista('Golden','HUNTR/X',88),
            pista('Your Idol','Saja Boys'),pista('Soda Pop','Grupo'),pista('Takedown','Grupo')]}),
    };
    for (const k of ['play','pause','next','previous','shuffle','repeat','volume','playPlaylist','queue']) spotify[k] = anotar(k);
    const alexa = { devices:async () => [{serial:'a',name:'Echo'}], command:anotar('alexa') };
    const motor = crearMotor({ store, fuentes:{spotify,alexa} });
    const decir = pregunta => motor.responder({pregunta,perfil:'owner'});
    return { llamadas, decir, spotify, alexa };
}

test('Controles naturales y volumen desde el motor',async t => {
    const { llamadas, decir } = preparar(t);
    for (const [accion,frases] of Object.entries({
        pause:['pausa','pausala','pon pausa','para la música','detén la canción','pausa la Echo'],
        play:['continúa','sigue','reanuda','dale play'],next:['siguiente','salta esta','pasa la canción'],previous:['la anterior'],
        repeat:['repite esta canción'],shuffle:['pon aleatorio'],
    })) for (const frase of frases) {
        await decir(frase);
        assert.equal(llamadas.pop()?.[0],accion,frase);
    }
    for (const [frase,n] of [['sube el volumen',50],['baja el volumen',30],['volumen al 30',30]]) {
        await decir(frase);
        assert.deepEqual(llamadas.pop(),['volume','owner',n]);
    }
});

test('Respaldo de Alexa y motivo si falla',async t => {
    const { llamadas, decir, spotify, alexa } = preparar(t);
    spotify.pause = async () => { throw Error('rechazo'); };
    await decir('pausala');
    assert.deepEqual(llamadas.pop(),['alexa','a','pause']);
    alexa.devices = async () => [];
    assert.match((await decir('pausa')).answer,/Spotify rechazó.*Echo.*sin conexión/);
});

test('Título, artista, popularidad y opciones sin reproducir una pista dudosa',async t => {
    const { llamadas, decir } = preparar(t);
    for (const [frase,uri] of [['pon Golden','GoldenHUNTR/X'],['pon Golden de HUNTR/X en la Echo','GoldenHUNTR/X'],
        ['reproduce Your Idol de Saja Boys','Your IdolSaja Boys'],['quiero escuchar Soda Pop','Soda PopGrupo'],['pon la canción Takedown por favor','TakedownGrupo']]) {
        await decir(frase);
        assert.deepEqual(llamadas.pop(),['playPlaylist','owner',uri,'e'],frase);
    }
    const r = await decir('pon Golden de Desconocido');
    assert.equal(llamadas.length,0);
    assert.equal(r.choices[0].label,'Golden · HUNTR/X');
    await decir(r.choices[0].text);
    assert.equal(llamadas.pop()[2],'GoldenHUNTR/X');
});

test('Escuchar después conserva la reproducción',async t => {
    const { llamadas, decir } = preparar(t);
    for (const frase of ['pon Golden después','agrega Golden a la cola','después de esta pon Soda Pop']) {
        await decir(frase);
        assert.deepEqual(llamadas.splice(0),[['queue','owner',[frase.includes('Golden') ? 'GoldenHUNTR/X' : 'Soda PopGrupo'],'e']]);
    }
});
