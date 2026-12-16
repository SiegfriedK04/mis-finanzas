import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createAiRouter } from '../server/ai-router.mjs';
import { hechosGenerales } from '../server/hechos.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { crearPronostico } from '../server/asistente/clima.mjs';

function preparar(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const llamadas = [];
    const registrar = tipo => async (...args) => { llamadas.push([tipo,...args]); return { queued:1 }; };
    const spotify = {
        devices:async () => [{ id:'a', name:'Echo', active:true }, { id:'b', name:'Echo 2 de Stephany' }],
        search:async () => ({ tracks:[{ title:'yayA', popularity:99 }, { title:'Crushed', artists:['Freya Skye'], uri:'uno' },
            { title:'Closet', artists:['Kylie Cantrall'], uri:'dos' }] }),
        playPlaylist:registrar('poner'), queue:registrar('cola'), pause:registrar('pausa'),
        nowPlaying:async () => ({ playing:true, title:'Crushed', device:{ name:'Echo' } }),
    };
    const alexa = { devices:async () => [{ serial:'a', name:'Echo' }, { serial:'b', name:'Echo 2 de Stephany' }],
        volume:registrar('volumen'), nowPlaying:async () => ({ volume:30 }) };
    const devices = { act:registrar('equipo'), apps:async () => [{ id:'n', name:'Netflix' }],
        entities:async () => [{ id:'t', name:'Tele', type:'DEVICE_TV', inputs:[{ id:'HDMI_1' },{ id:'HDMI_2' }] },
            { id:'ac', name:'Aire', type:'DEVICE_AIR_CONDITIONER', state:'Encendido', actions:[
                { id:'temperature', value:23, min:16, max:30 }, { id:'fan', value:'MID', options:['LOW','MID','HIGH'] }] }] };
    const assistant = createOllamaAssistant({ store, spotify, alexa, devices, fetchImpl:assert.fail });
    assistant.usar({ pronostico:async () => 'Hoy hay 28 °C.', redEquipos:{ list:()=>[], snapshot:async () => ({
        equipos:[{ name:'Sala', presente:true }, { name:'Ausente', presente:false }] }) } });
    assistant.conversar = assert.fail;
    const externo = { name:'Externo', ask:assert.fail };
    const router = createAiRouter({ store, assistant, providers:{ cli:[externo], fast:[externo] } });
    const pedir = (question, mode='auto') => store.asProfile('owner', () => router.ask({ question, profile:'owner', mode }));
    return { pedir, llamadas, router };
}

test('Dictado con erratas, exclusión, destino ambiguo, cola y controles persistentes', async t => {
    const { pedir, llamadas, router } = preparar(t);
    const r = await pedir('Ok, reproduce Crush de Freya Sky en Echo, no en el dispositivo Echo 2 de Stephanie');
    assert.deepEqual(llamadas.pop(), ['poner','owner','uno','a']);
    assert.deepEqual(r.controles.map(c => c.tipo), ['pausa','siguiente','anterior']);
    assert.deepEqual(router.history('owner').at(-1).controles, r.controles);
    assert.equal((await pedir(r.controles[0].text)).controles[0].tipo, 'seguir');
    llamadas.pop();
    const elegir = await pedir('Casita reproduce Crush de Freya Sky en Alexa');
    assert.equal(elegir.choices.length, 2);
    assert.equal(llamadas.length, 0);
    await pedir(elegir.choices[1].text);
    assert.deepEqual(llamadas.pop(), ['poner','owner','uno','b']);
    for (const enlace of ['y luego','después','y después']) {
        const destinos = await pedir('Reproduce Crushed de Freya Skye ' + enlace + ' Closet de Kylie Cantral');
        assert.equal(llamadas.length,0);
        const elegida = await pedir(destinos.choices.find(c => c.label === 'Echo').text);
        assert.equal(elegida.cancion.serial,'a');
        assert.deepEqual(router.history('owner').at(-1).cancion,elegida.cancion);
        assert.deepEqual(llamadas.splice(0), [['poner','owner','uno','a'],['cola','owner',['dos'],'a']]);
    }
    for (const frase of ['Qué está reproduciendo ahorita en el dispositivo eco','Dime qué estoy escuchando'])
        assert.match((await pedir(frase)).answer, /Crushed/);
    for (const [orden,n] of [['Baja el volumen de Alexa a 2',20],['Sube la Echo',40]]) {
        const opciones = await pedir(orden);
        await pedir(opciones.choices[1].text);
        assert.deepEqual(llamadas.pop(), ['volumen','b',n]);
    }
});

test('Confirmar HDMI, cambiar entrada, abrir aplicación y ajustar el ventilador', async t => {
    const { pedir, llamadas } = preparar(t);
    for (const frase of ['Casita, pon HMI2','Pon HDMl 2']) {
        const r = await pedir(frase);
        assert.match(r.answer, /Quisiste decir HDMI 2/);
        assert.equal(llamadas.length, 0);
        const tv = await pedir(r.choices[0].text);
        assert.equal(llamadas.pop()[1].value,'HDMI_2');
        assert.deepEqual(tv.controles.map(c => c.label), ['HDMI 1']);
    }
    assert.equal((await pedir('Abre Netflix en la tele')).controles.length,2);
    const aire = await pedir('Pon el aire a 22');
    assert.equal(aire.controles.length,4);
    await pedir(aire.controles.find(c => c.label === 'Sube el ventilador').text);
    assert.equal(llamadas.pop()[1].value,'HIGH');
});

test('Órdenes sin interpretar, red, reporte, clima y charla se quedan en Casita', async t => {
    const { pedir } = preparar(t);
    for (const modo of ['auto','fast','deep']) {
        const r = await pedir('Oye, ¿podrías cambiar algo raro en Alexa?',modo);
        assert.match(r.answer,/No entendí bien la orden/);
        assert.ok(r.choices.length);
        assert.equal(r.route,'local');
    }
    const red = await pedir('¿Qué dispositivos están conectados a la red?');
    assert.match(red.answer,/Sala/);
    assert.doesNotMatch(red.answer,/Ausente/);
    const reporte = await pedir('Quisiera un reporte de Casita');
    assert.equal(reporte.intencion,'reporte_casa');
    // Bajo el orbe y en voz: dos frases, no el reporte entero
    assert.match(reporte.resumenVoz,/^Todo en orden\. Este mes van /);
    assert.ok(reporte.resumenVoz.length < 200);
    assert.doesNotMatch(reporte.answer,/Presupuesto \$0\.00/);
    assert.match((await pedir('Casita, komast al klima')).answer,/28 °C/);
    for (const frase of ['Adiós, Casita','No gracias','Gracias','Cómo estás','Buenas noches'])
        assert.equal((await pedir(frase)).intencion,'charla');
});

test('Preguntas personales sin datos y distinción de ingresos', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    store.setSetting('ollama:activo', true);
    store.addIncome({ date:'2026-12-01', amount:123, name:'Prueba' });
    const resumen = store.summary;
    store.summary = mes => ({ ...resumen(mes), incomesExpected:456 });
    const datos = hechosGenerales(store,'2026-12');
    assert.equal(datos.ingresos_recibidos_hasta_hoy,123);
    assert.equal(datos.ingresos_previstos_del_mes,store.summary('2026-12').incomesExpected);
    assert.notEqual(datos.ingresos_previstos_del_mes,123);
    const vistos = [];
    const assistant = createOllamaAssistant({ store, fetchImpl:async (url,opts) => {
        if (url.endsWith('/api/tags')) return Response.json({ models:[{ name:'qwen3.5:9b' }] });
        vistos.push(JSON.parse(opts.body).messages);
        return Response.json({ message:{ content:'Prueba con música suave.' } });
    } });
    for (const question of ['Stephany sigue durmiendo, ¿cómo la levanto?', 'Dame una rutina de ejercicio']) {
        await assistant.conversar({ question });
        assert.doesNotMatch(JSON.stringify(vistos.pop()), /<datos>|ingresos_previstos/);
    }
    await assistant.conversar({ question:'Explica mis ingresos', month:'2026-12' });
    assert.match(vistos.pop().at(-1).content,/ingresos_recibidos_hasta_hoy":123/);
});

test('Open-Meteo recibe solo coordenadas y parámetros fijos, con caché de 15 minutos', async () => {
    let tiempo = 0;
    const urls = [];
    const clima = crearPronostico({ now:() => tiempo, fetchImpl:async url => {
        urls.push(url);
        return Response.json({ current:{ temperature_2m:28, apparent_temperature:31, rain:1 },
            daily:{ temperature_2m_min:[20,21], temperature_2m_max:[30,32], precipitation_sum:[3,4] } });
    } });
    const casa = { lat:8, lon:-80, nombre:'Privado' };
    assert.match(await clima(casa),/28.*31.*1 mm.*20.*30.*3 mm.*21.*32.*4 mm/);
    assert.equal(urls[0].searchParams.get('latitude'),'8');
    assert.doesNotMatch(urls[0].href,/Privado/);
    tiempo = 899999;
    await clima(casa);
    assert.equal(urls.length,1);
    tiempo++;
    await clima(casa);
    assert.equal(urls.length,2);
    assert.match(await clima(),/Ciudad de Panamá/);
});
