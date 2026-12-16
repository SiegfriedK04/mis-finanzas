import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluarCorpus } from '../scripts/corpus-asistente.mjs';
import { normalizar } from '../server/asistente/normalizar.mjs';
import { pedidoMusical, controlMusical } from '../server/asistente/musica.mjs';
import { buscarEquipo } from '../server/asistente/hogar.mjs';
import { buscarCategoria, entender } from '../server/asistente/entender.mjs';
import { aproximar, perfiles, recordarPistas, catalogo, promptVoz } from '../server/asistente/entidades.mjs';

test('Cortesía, objeto y números del dictado',()=>{
    const casos = [
        ['¿Me pones el aire en veintidós, porfa?', 'pon el aire en 22'],
        ['oye casita, mete café a la lista', 'agrega café a la lista'],
        ['mete la rola El Eco de Ecuador en la eco','pon la canción El Eco de Ecuador en la echo'],
        ['quita la tele','apaga la tele'],['pon la tele','enciende la tele'],
        ['qué xopá','hola'],['chequea mi presupuesto','revisa mi presupuesto'],
        ['recuérdame llamar mañana temprano','recuerdame llamar manana a las 7'],
        ['activa el split','enciende el aire'],
    ];
    for(const [entrada,salida] of casos) {
        const r=normalizar(entrada);
        assert.equal(r.texto,salida);
        assert.ok(r.cambios.length);
    }
    for(const s of ['para mañana','otra cosa','espera un momento','y en restaurantes','dime un cuento',
        'el clima en Ecuador','el ecosistema','quiero apagar la tele','pon «Ecuador y luego el eco»','quita el gasto'])
        assert.deepEqual(normalizar(s),{texto:s,cambios:[]});
    for(const s of ['otra','para','espera','para mañana']) assert.equal(controlMusical(s),undefined);
    assert.equal(entender('¿Me pones el aire en veintidós, porfa?',{hoy:'2026-12-15'}).intencion,'equipo_accion');
});

test('Los títulos citados son literales y el catálogo distingue todos los cortes',()=>{
    const pistas=[{title:'Hijos de la Luna',artists:['Viento de Mayo']}];
    const p=pedidoMusical('pon Hijos de la Luna por Biento de Mayo en la eco',pistas);
    assert.equal(p.cancion,pistas[0].title);
    assert.equal(p.artista,pistas[0].artists[0]);
    assert.equal(pedidoMusical('pon Hijos de la Luna',pistas).artista,null);
    const literal=pedidoMusical('pon «Eco de Ecuador y luego en la Echo» por Brisa en la eco');
    assert.equal(literal.cancion,'Eco de Ecuador y luego en la Echo');
    assert.equal(literal.artista,'Brisa');
    assert.equal(pedidoMusical('pon Brisa en la Hestivi',[],['Estivi']).destino,'Estivi');
});

test('Fonética, alias, números distintos y empates',()=>{
    const d={name:'Nebulosa',alias:['Bellota']};
    assert.equal(buscarEquipo('enciende Veyota',[d]).equipo,d);
    assert.equal(buscarEquipo('apaga Nebulsa',[d]).equipo,d);
    assert.equal(aproximar('Echo 2',[{name:'Echo 1'}]),null);
    assert.equal(aproximar('Beyota',[d,{name:'Vellota'}]),null);
    const c={name:'Servicios'};
    assert.equal(buscarCategoria('cerbizios',[c]).categoria,c);
    assert.equal(buscarCategoria('interne',[c]).cercana,c);
    const gente=perfiles(k=>k==='profile:member'?{callMe:'Azucena'}:{});
    assert.equal(aproximar('Asusena',gente).id,'member');
});

test('Caché local acotada y prompt por perfil con artistas frecuentes',()=>{
    const datos=new Map([['vocabulario:echo',['Echo Coral']],['equipos:alias',{a:['Nebulosa']}]]);
    const getSetting=(k,d)=>datos.get(k)??d;
    const store={getSetting,setSetting:(k,v)=>datos.set(k,v)};
    recordarPistas(store,'owner',Array.from({length:510},(_,i)=>({title:'Sol '+i,artists:['Grupo '+i]})));
    for(const title of ['Uno','Dos','Tres']) recordarPistas(store,'owner',[{title,artists:['Mar Azul']}],true);
    assert.equal(catalogo(getSetting,'owner').length,500);
    assert.equal(catalogo(getSetting,'member').length,0);
    const texto=promptVoz(getSetting,'owner');
    assert.ok(texto.length<=300);
    for (const nombre of ['Echo Coral','Nebulosa','Mar Azul']) assert.ok(texto.includes(nombre));
    assert.doesNotMatch(promptVoz(getSetting,'member'),/Mar Azul/);
});

test('Muestra fija de mil variantes sin modelos ni equipos reales', async()=>{
    const r=await evaluarCorpus(1000);
    assert.equal(r.inventadas,0);
    assert.ok(r.aciertos>=980,JSON.stringify(r.grupos));
});
