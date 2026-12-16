import { crearHogar } from '../server/asistente/hogar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { createAiRouter } from '../server/ai-router.mjs';

function preparar(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const devices = {
        overview:async () => ({ devices:[
            { name:'Aire', state:'Encendido', readings:[{label:'Modo',value:'COOL'},{label:'Temperatura objetivo',value:23}] },
            { name:'TV', remote:true, online:true }, { name:'Otro', online:false, detail:'desconectado de LG ThinQ' },
        ] }), nowPlaying:async () => ({ name:'HDMI 2' }),
    };
    const alexa = { devices:async () => [{ name:'Echo',serial:'a' }], nowPlaying:async () => ({ state:'PLAYING', title:'Golden' }) };
    const assistant = createOllamaAssistant({ store, devices, alexa, fetchImpl:assert.fail });
    assistant.usar({
        sistema:{ ultima:() => ({ system:{app:300,uptime:600}, cpu:{usage:15}, memory:{used:1,total:2}, battery:{percent:82}, disks:[{free:50e9}] }) },
        reinicios:() => 2, red:{ snapshot:() => ({ internet:{mean:22}, events:[{kind:'internet_vuelve'}], speeds:[{down:80,up:10},{down:10,up:2}] }) },
        dns:() => ({ protection:false, limits:{used:100,limit:100} }), redEquipos:{ list:() => [{name:'Nuevo',nuevo:true}] },
        monitors:{ status:() => ({disk:{low:true}}) },
        reminders:{ due:(perfil,hoy) => [{title:'Aviso de ' + perfil,next_due:hoy}] },
    });
    return { store, assistant };
}

test('Ollama elimina el ajuste de modelo ausente',async t => {
    const { store } = preparar(t);
    store.setSetting('ollama:model','modelo-ausente');
    store.setSetting('ollama:activo', true);
    for (let i=0; i<2; i++) {
        const assistant = createOllamaAssistant({store,fetchImpl:async () => Response.json({models:[{name:'otro'}]})});
        assert.equal((await assistant.status()).ok,true);
    }
    assert.equal(store.getSetting('ollama:model'),null);
});

test('Reporte completo con fuentes locales y finanzas aparte',async t => {
    const { assistant } = preparar(t);
    for (const pregunta of ['dame el reporte','el reporte','reporte de la casa','cómo está todo','resumen general','qué pasó hoy']) {
        const r = await assistant.motor.responder({ pregunta, perfil:'owner' });
        for (const dato of ['## Finanzas','## Equipos','frío','23 °C','HDMI 2','Golden','desconectado','## Servidor','CPU está al 15','memoria está al 50','batería está al 82','50 GB','## Red','80 Mbps','22 ms','## Seguridad','Nuevo','límite','poco espacio','## Pendientes','Aviso de owner'])
            assert.ok(r.answer.includes(dato),dato + ' en ' + r.answer);
        assert.match(r.answer, /^## Para revisar/);
        assert.match(r.resumenVoz, /cosas para revisar.*Otro está desconectado de LG ThinQ/);
        assert.match(r.resumenVoz,/nuevo o desconocido.*AdGuard.*límite.*poco espacio/);
        assert.equal(r.choices.length,2);
    }
    const miembro = await assistant.motor.responder({pregunta:'el reporte',perfil:'member'});
    assert.match(miembro.answer,/Aviso de member/);
    assert.doesNotMatch(miembro.answer,/Aviso de owner|Servidor|Nuevo|Mbps|poco espacio/);
    for (const pregunta of ['reporte de finanzas','resumen de gastos'])
        assert.equal((await assistant.motor.responder({pregunta})).intencion,'gastos');
});

test('Una caída se aísla y el reporte queda fuera de proveedores e historial externo',async t => {
    const { store, assistant } = preparar(t);
    assistant.usar({ red:{ snapshot(){ throw Error('privado'); } } });
    store.setSetting('asistente:motor',false);
    const llamadas = [];
    const externo = { name:'Simulado',available:()=>true, ask:async x => { llamadas.push(x); return {answer:'ok'}; } };
    const router = createAiRouter({store,assistant,providers:{fast:[externo],cli:[externo]}});
    const ask = (question,mode) => store.asProfile('owner',()=>router.ask({profile:'owner',question,mode}));
    for (const mode of ['deep','fast','auto']) {
        const r = await ask('Dame el reporte',mode);
        assert.equal(r.route,'local');
        assert.match(r.answer,/No pude consultar la red/);
        assert.match(r.answer,/Aviso de owner/);
        assert.doesNotMatch(r.answer,/privado/);
    }
    assert.equal(llamadas.length,0);
    await ask('Explica la gravedad','deep');
    assert.equal(llamadas.length,1);
    assert.doesNotMatch(JSON.stringify(llamadas[0].history),/Golden|Aviso de owner/);
});

test('Un estado lento usa la última lectura y termina de actualizar en segundo plano', async t => {
    let llamadas = 0;
    let reloj = Date.now();
    t.mock.method(Date, 'now', () => reloj);
    const devices = { async entities() {
        llamadas++;
        if (llamadas === 1) return [{ name:'Sala', state:'Encendido' }];
        if (llamadas > 2) throw Error('Sin conexión');
        await new Promise(resolve => setTimeout(resolve, 3200));
        return [{ name:'Cocina', state:'Encendido' }];
    } };
    const hogar = crearHogar({ fuentes:{ devices } });
    const consultar = () => hogar.equipo_estado({ texto:'que equipos estan encendidos en la casa' });
    await consultar();
    reloj += 180000;
    const inicio = performance.now();
    const r = await consultar();
    const ms = performance.now() - inicio;
    t.diagnostic('Estado con fuente de 3200 ms en ' + Math.round(ms) + ' ms');
    assert.ok(ms >= 2400 && ms < 3200);
    assert.match(r.answer, /Según lo último que vi hace 3 min.*Sala/);
    await new Promise(resolve => setTimeout(resolve, 800));
    reloj += 120000;
    assert.match((await consultar()).answer, /Cocina/);
    assert.equal(llamadas, 3);
});

test('La red usa solo el historial del administrador y distingue detección y primera conexión', async t => {
    const { assistant } = preparar(t);
    let consultas = 0;
    const inicio = Date.parse('2026-12-15T10:00:00-05:00');
    assistant.usar({ redEquipos:{ list() {
        consultas++;
        return [
            { name:'Sala', presente:true, primeraVez:inicio, ultimaVez:inicio+120000 },
            { name:'Visita', presente:false, primeraVez:inicio+60000, ultimaVez:inicio+60000 },
        ];
    }, snapshot:assert.fail } });
    const pregunta = 'Hazme un reporte de cómo están los dispositivos en Internet, y cuándo fue la última vez que un dispositivo se conectó a la Red de la casa';
    const pedir = perfil => assistant.motor.responder({ pregunta, perfil });
    assert.match((await pedir('member')).answer, /Solo el administrador/);
    assert.equal(consultas, 0);
    const r = await pedir('owner');
    assert.equal(r.intencion, 'reporte_red');
    assert.match(r.answer, /Última conexión.*Visita.*10:01/);
    assert.match(r.answer, /Última detección.*Sala.*10:02/);
    assert.match(r.answer, /## Presentes\n- Sala.*10:02/);
    assert.match(r.answer, /## Ausentes\n- Visita.*10:01/);
    assert.equal(consultas, 1);
});

test('La orden de encendido usa una lectura nueva aunque el estado agotó los 2,5 segundos', async t => {
    let reloj = Date.now();
    t.mock.method(Date, 'now', () => reloj);
    const tv = { id:'webos:sala', name:'TV sala', type:'DEVICE_TV', state:'Apagado', actions:[] };
    const lenta = Promise.withResolvers();
    const lecturas = [[tv], lenta.promise, [{ ...tv, wake_available:true }]];
    const ordenes = [];
    const devices = { entities:async () => lecturas.shift(), act:async o => ordenes.push(o) };
    const hogar = crearHogar({ fuentes:{ devices } });
    const consultar = () => hogar.equipo_estado({ texto:'esta la tele encendida' });
    await consultar();
    try {
        reloj += 120000;
        assert.match((await consultar()).answer, /Según lo último/);
        await hogar.equipo_accion({ texto:'enciende la tele', pregunta:'Enciende la tele' });
        assert.deepEqual(ordenes.map(o => o.action), ['power_on']);
    } finally { lenta.resolve([tv]); }
});

test('Las órdenes y «qué está encendido» usan la foto de menos de 60 s y una orden lenta no pasa de 8 s', async t => {
    let reloj = Date.now();
    t.mock.method(Date, 'now', () => reloj);
    const tv = { id:'a', name:'Ultron', type:'DEVICE_AIR_CONDITIONER', state:'Apagado', actions:[{ id:'power', value:'POWER_ON' }] };
    let lecturas = 0, colgada = false;
    const devices = { entities:async () => { lecturas++; return [tv]; },
        act:async () => colgada ? new Promise(() => {}) : { ok:true } };
    const hogar = crearHogar({ fuentes:{ devices }, plazoOrdenMs:30 });
    await hogar.equipo_estado({ texto:'que esta encendido' });
    await hogar.equipo_estado({ texto:'que esta encendido' });
    reloj += 30000;
    const r = await hogar.equipo_accion({ texto:'prende ultron', pregunta:'Prende Ultron' });
    assert.equal(lecturas, 1);
    assert.match(r.answer, /Listo/);
    reloj += 120000;
    colgada = true;
    const inicio = performance.now();
    const lenta = await hogar.equipo_accion({ texto:'prende ultron', pregunta:'Prende Ultron' });
    assert.ok(performance.now() - inicio < 1000);
    assert.equal(lecturas, 2);
    assert.match(lenta.answer, /Le mandé la orden a LG; aún no confirma\./);
    assert.doesNotMatch(lenta.answer, /Listo/);
});
