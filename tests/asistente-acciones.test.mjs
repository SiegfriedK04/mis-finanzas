import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { crearAcciones } from '../server/asistente/acciones.mjs';
import { partes } from '../server/asistente/hogar.mjs';

// Una casa con un aire llamado «Ultron» y una TV. act() simula a LG ThinQ y a webOS.
function casa({ tvDespertable = true } = {}) {
    const store = openStore(':memory:');
    const aire = { id: 'ac1', name: 'Ultron', type: 'DEVICE_AIR_CONDITIONER', state: 'Apagado', readings: [{ label: 'Temperatura', value: '28 °C' }],
        actions: [{ id: 'power', value: 'POWER_ON' }, { id: 'temperature', value: 24, min: 16, max: 30 },
            { id: 'mode', value: 'AUTO', options: ['COOL', 'AIR_DRY', 'FAN', 'AUTO'] }, { id: 'fan', value: 'LOW', options: ['LOW', 'MID', 'HIGH', 'AUTO'] }] };
    const tv = { id: 'tv1', name: 'TV de la sala', type: 'DEVICE_TV', state: 'Apagado', wake_available: tvDespertable,
        actions: [{ id: 'power_off' }, { id: 'volume_up' }, { id: 'volume_down' }, { id: 'mute' }] };
    const enviados = [];
    const copia = d => JSON.parse(JSON.stringify(d));   // como la red: cada consulta trae objetos nuevos
    const devices = {
        entities: async () => [copia(aire), copia(tv)],
        act: async a => {
            if (a.confirmed !== true) throw new Error('sin confirmar');
            if (a.action === 'mode' && a.value === 'FAN' && aire.falla) throw new Error('LG ThinQ no respondió');
            enviados.push([a.entity_id, a.action, a.value]);
            if (a.action === 'power') aire.state = a.value === 'POWER_ON' ? 'Encendido' : 'Apagado';
            if (a.action === 'power_on') tv.state = 'En línea';
            if (a.action === 'power_off') tv.state = 'Apagado';
            for (const c of aire.actions) if (c.id === a.action && a.value != null) c.value = a.value;
            return { ok: true };
        },
    };
    const fuentes = { devices };
    return { store, aire, tv, enviados, motor: crearMotor({ store, fuentes }), acciones: crearAcciones({ store, fuentes }) };
}
const decir = (motor, pregunta) => motor.responder({ pregunta, perfil: 'owner', nombre: 'Gabriel', hoy: '2026-12-14', horaPanama: 10 });

test('una orden compuesta se divide y se ejecuta en orden, con «Deshacer» al estado anterior', async () => {
    const c = casa();
    const r = await decir(c.motor, 'Enciende a Ultron y ponlo en modo frío');
    assert.equal(r.answer, 'Listo: encendí Ultron y lo puse en modo frío.');
    assert.deepEqual(c.enviados, [['ac1', 'power', 'POWER_ON'], ['ac1', 'mode', 'COOL']]);
    assert.equal(r.action.type, 'devices_undo');
    assert.equal(r.action.done, true);
    c.enviados.length = 0;
    await c.acciones.ejecutar(r.action, { perfil: 'owner' });
    assert.deepEqual(c.enviados, [['ac1', 'mode', 'AUTO'], ['ac1', 'power', 'POWER_OFF']]);
});

test('ventilador, temperatura y modo se entienden con palabras o números', async () => {
    const c = casa();
    assert.match((await decir(c.motor, 'Coloca el ventilador en 2 o medio')).answer, /Ultron con el ventilador en nivel 3/);
    assert.match((await decir(c.motor, 'velocidad alta')).answer, /en nivel 5/);
    assert.match((await decir(c.motor, 'Pon Ultron a 22')).answer, /puse Ultron a 22 °C/);
    assert.match((await decir(c.motor, 'Pon el aire a 35')).answer, /entre 16 y 30/);
    assert.match((await decir(c.motor, 'Pon a Ultron en modo calor')).answer, /no tiene modo calor\. Tiene frío, seco, ventilador y automático/);
    assert.deepEqual(c.enviados.map(e => e[1]), ['fan', 'fan', 'temperature']);
});

test('la TV se enciende si Casita conoce su dirección; si no, lo explica', async () => {
    const c = casa();
    assert.equal((await decir(c.motor, 'Enciende la tele')).answer, 'Mandé la señal para encender la TV de la sala.');
    assert.deepEqual(c.enviados, [['tv1', 'power_on', null]]);
    const sin = casa({ tvDespertable: false });
    assert.match((await decir(sin.motor, 'Prende la tele')).answer, /no se puede encender desde Casita/);
    assert.equal(sin.enviados.length, 0);
});

test('lo que ya está así no se envía, y «apaga todo» apaga solo lo encendido', async () => {
    const c = casa();
    assert.match((await decir(c.motor, 'Apaga a Ultron')).answer, /Ultron ya estaba apagado/);
    assert.equal(c.enviados.length, 0);
    await decir(c.motor, 'Enciende a Ultron');
    await decir(c.motor, 'Enciende la tele');
    c.enviados.length = 0;
    assert.equal((await decir(c.motor, 'Apaga todo')).answer, 'Listo: apagué Ultron y la TV de la sala.');
    assert.equal(c.enviados.length, 2);
});

test('si una parte falla, dice qué sí hizo y qué no', async () => {
    const c = casa(); c.aire.falla = true;
    const r = await decir(c.motor, 'Enciende a Ultron y ponlo en modo ventilador');
    assert.match(r.answer, /^Listo: encendí Ultron\. Pero no pude poner el modo ventilador en Ultron: LG ThinQ no respondió\.$/);
    assert.deepEqual(r.action.steps.map(s => s.device_action), ['power']);
});

test('estado por nombre propio y deshacer solo acepta órdenes de equipos conocidas', async () => {
    const c = casa();
    await decir(c.motor, 'Enciende a Ultron');
    assert.match((await decir(c.motor, '¿Cómo está Ultron?')).answer, /^Ultron está encendido, puesto a 24 °C, en modo automático/);
    await assert.rejects(c.acciones.ejecutar({ type: 'devices_undo', steps: [{ entity_id: 'ac1', device_action: 'factory_reset' }] }), /no se puede deshacer/);
    assert.equal(await c.acciones.ejecutar({ type: 'desconocido' }), null);
});

test('las órdenes se dividen por «y», comas y «luego»', () => {
    assert.deepEqual(partes('enciende a ultron y ponlo en modo frio'), ['enciende a ultron', 'ponlo en modo frio']);
    assert.deepEqual(partes('apaga la tele, luego enciende el aire'), ['apaga la tele', 'enciende el aire']);
});

import { pedidoMusical } from '../server/asistente/musica.mjs';

function conMusica() {
    const log = [];
    const spotify = {
        search: async (p, q) => { log.push(['search', q]); return { tracks: [{ title: 'Crushed', uri: 'spotify:track:otro', artists: ['Otro'] }, { title: 'Crushed', uri: 'spotify:track:abc', artists: ['Freya Skye'] }] }; },
        devices: async () => [{ id: 'd1', name: 'iPhone de Gabriel', type: 'Smartphone', active: true }, { id: 'd2', name: 'TV de la sala', type: 'TV' }],
        nowPlaying: async () => ({ playing:true, uri:'spotify:track:abc', device:{ id:'d2' } }),
        playPlaylist: async (p, uri, id) => log.push(['play', p, uri, id]),
    };
    const alexa = { status: () => ({ connected: true }), devices: async () => [{ serial: 'E1', name: 'Echo Dot', online: true }], playMusic: async (s, f) => log.push(['alexa', s, f]) };
    return { log, motor: crearMotor({ store: openStore(':memory:'), fuentes: { spotify, alexa } }) };
}

test('una sola Echo disponible tiene prioridad aunque haya teléfono y TV', async () => {
    const { log, motor } = conMusica();
    const r = await decir(motor, 'Reproduce la canción Crushed de Freya Skye');
    assert.match(r.answer,/Mandé «Crushed» de Freya Skye a la Echo/);
    assert.deepEqual(log.at(-1), ['alexa', 'E1', 'Crushed de Freya Skye']);
});

test('con el aparato en la frase suena directo, y elige la versión del artista pedido', async () => {
    const { log, motor } = conMusica();
    assert.match((await decir(motor, 'Pon Crushed de Freya Skye en la tele')).answer, /suena «Crushed» de Freya Skye en TV de la sala/);
    assert.deepEqual(log.at(-1), ['play', 'owner', 'spotify:track:abc', 'd2']);
    assert.match((await decir(motor, 'Ponla en la Echo')).answer, /No tengo ninguna canción esperando/);
});

test('las frases de música no se confunden con equipos ni con listas', () => {
    assert.deepEqual(pedidoMusical('Reproduce la canción Crushed de Freya Skye'), { cancion: 'Crushed', artista: 'Freya Skye', destino: null,
        cortes:[{cancion:'Crushed de Freya Skye',artista:null},{cancion:'Crushed',artista:'Freya Skye'}] });
    assert.deepEqual(pedidoMusical('Ponme la canción Crushed en mi teléfono'), { cancion: 'Crushed', artista: null, destino: 'mi teléfono' });
    for (const no of ['Pon el aire a 22', 'pon la tele', 'pon la música', 'Ponlo en modo frío']) assert.equal(pedidoMusical(no), null, no);
});

// Agenda, recordatorios y gastos: una casa en memoria con el reloj fijo el lunes 14 de diciembre de 2026, 10 a. m.
function oficina() {
    const store = openStore(':memory:');
    const avisos = [];
    let ahora = Date.parse('2026-12-14T10:00:00-05:00');
    const fuentes = { ahora: () => ahora, notifier: { notify: async (c, m) => avisos.push([c, m.title, m.body, m.profiles]) },
        alexa: { status: () => ({ connected: true }), devices: async () => [{ serial: 'E1', online: true }], say: async (s, t) => avisos.push(['echo', t]) } };
    const motor = crearMotor({ store, fuentes });
    const acciones = crearAcciones({ store, fuentes: Object.assign(fuentes, { agenda: () => motor.agenda }) });
    const decirComo = (q, perfil = 'owner') => store.asProfile(perfil, () => motor.responder({ pregunta: q, perfil, nombre: 'Gabriel', hoy: '2026-12-14', horaPanama: 10 }));
    const confirmar = (accion, perfil = 'owner') => store.asProfile(perfil, () => acciones.ejecutar(accion, { perfil }));
    const eventos = () => store.asProfile('owner', () => store.agenda({}).filter(e => e.type === 'event').map(e => [e.title, e.date, e.time]));
    return { store, motor, avisos, decirComo, confirmar, eventos, pasar: ms => { ahora += ms; } };
}

test('un evento se crea directo con fecha y hora relativas, y «Deshacer» lo quita', async () => {
    const o = oficina();
    const r = await o.decirComo('Agrega en el calendario la salida del domingo a las 7 a.m');
    assert.equal(r.answer, 'Listo: agregué «Salida» el domingo a las 7 a. m.');
    assert.deepEqual(o.eventos(), [['Salida', '2026-12-20', '07:00']]);
    await o.confirmar(r.action);
    assert.deepEqual(o.eventos(), []);
    assert.match((await o.decirComo('Agrega al calendario la cena con mis papás el sábado a las 8')).answer, /sábado a las 8 p\. m\./);
    assert.match((await o.decirComo('Agrega una cita en el calendario')).answer, /¿Qué evento agrego\?/);
});

test('mover o quitar un evento siempre pide confirmar', async () => {
    const o = oficina();
    await o.decirComo('Agrega al calendario la cena con mis papás el sábado a las 8');
    const mover = await o.decirComo('Cambia la cena al viernes');
    assert.match(mover.answer, /^¿Muevo «Cena con mis papás» del sábado a las 8 p\. m\. al viernes a las 8 p\. m\.\?$/);
    assert.deepEqual(o.eventos(), [['Cena con mis papás', '2026-12-19', '20:00']]);   // todavía no
    await o.confirmar(mover.action);
    assert.deepEqual(o.eventos(), [['Cena con mis papás', '2026-12-18', '20:00']]);
    const quitar = await o.decirComo('Borra la cena del viernes');
    assert.equal(quitar.action.done, undefined);
    await o.confirmar(quitar.action);
    assert.deepEqual(o.eventos(), []);
});

test('recordatorios a una hora y alarmas llegan una sola vez; la alarma también la dice la Echo', async () => {
    const o = oficina();
    assert.equal((await o.decirComo('Recuérdame mañana a las 8 llamar al banco')).answer, 'Listo: te recuerdo «Llamar al banco» mañana a las 8 a. m.');
    assert.equal((await o.decirComo('Pon una alarma a las 6')).answer, 'Listo: puse la alarma mañana a las 6 a. m.');
    assert.match((await o.decirComo('Recuérdame en 20 minutos sacar la ropa')).answer, /hoy a las 10:20 a\. m\./);
    o.pasar(21 * 60000); await o.motor.agenda.revisar();
    assert.deepEqual(o.avisos.splice(0), [['asistente', 'Recordatorio', 'Sacar la ropa', ['owner']]]);
    o.pasar(20 * 3600000); await o.motor.agenda.revisar(); await o.motor.agenda.revisar();
    assert.deepEqual(o.avisos.map(a => a[0] === 'echo' ? 'echo' : a[2]), ['Alarma', 'echo']);
    o.pasar(2 * 3600000); await o.motor.agenda.revisar();
    assert.equal(o.avisos.at(-1)[2], 'Llamar al banco');
});

test('«cuando lleguemos a casa» espera al Atajo de llegada del mismo perfil', async () => {
    const o = oficina();
    assert.equal((await o.decirComo('Recuérdame conectar la otra Alexa cuando lleguemos a casa')).answer, 'Listo: cuando llegues a casa te recuerdo «Conectar la otra Alexa».');
    await o.motor.agenda.revisar();
    assert.equal(await o.motor.agenda.llegada('member'), 0);
    assert.equal(await o.motor.agenda.llegada('owner'), 1);
    assert.deepEqual(o.avisos, [['asistente', 'Ya en casa', 'Conectar la otra Alexa', ['owner']]]);
    assert.equal(await o.motor.agenda.llegada('owner'), 0);
    assert.match((await o.decirComo('¿Qué recordatorios tengo?')).answer, /No tienes recordatorios/);
});

test('corregir y quitar gastos muestra antes y después y espera confirmación', async () => {
    const o = oficina();
    const cat = n => o.store.categories().find(c => c.name.startsWith(n)).id;
    o.store.addExpense({ date: '2026-12-13', amount: 38.2, vendor: 'Super 99', category_id: cat('Supermercado') });
    o.store.addExpense({ date: '2026-12-14', amount: 9.5, vendor: 'Uber', category_id: cat('Transporte') });
    o.store.addExpense({ date: '2026-12-14', amount: 12, vendor: 'Uber', category_id: cat('Transporte') });
    const editar = await o.decirComo('El gasto del súper de ayer era 45.50');
    assert.equal(editar.answer, '¿Cambio Super 99 de ayer de $38.20 a $45.50?');
    assert.ok(o.store.expenses({}).some(e => e.amount === 38.2));   // todavía no cambia
    await o.confirmar(editar.action);
    assert.ok(o.store.expenses({}).some(e => e.amount === 45.5));
    const varios = await o.decirComo('Borra el gasto de Uber de hoy');
    assert.equal(varios.choices.length, 2);
    const uno = await o.decirComo(varios.choices.find(c => /\$12$/.test(c.label)).text);
    assert.match(uno.answer, /^¿Quito Uber · hoy · \$12\?$/);
    await o.confirmar(uno.action);
    assert.deepEqual(o.store.expenses({}).map(e => e.amount).sort((a, b) => a - b), [9.5, 45.5]);
    await assert.rejects(o.confirmar({ type: 'expense_update', id: 1, amount: -3 }), /no es válido/);
});

test('«abre la agenda» da un botón que lleva a la sección', async () => {
    const o = oficina();
    assert.deepEqual((await o.decirComo('Abre la agenda')).choices, [{ label: 'Abrir Agenda', href: '#agenda', primary: true }]);
    assert.equal((await o.decirComo('Llévame a finanzas')).choices[0].href, '#gastos');
});

test('escenas: «ya llegué» enciende aire y TV, «a dormir» apaga solo la TV, «me voy» apaga todo', async () => {
    const c = casa();
    assert.equal((await decir(c.motor, 'Ya llegué')).answer, 'Bienvenido a casa. Listo: encendí Ultron y mandé la señal para encender la TV de la sala.');
    c.enviados.length = 0;
    const dormir = await decir(c.motor, 'Me voy a dormir');
    assert.equal(dormir.answer, 'Que descanses. Listo: apagué la TV de la sala. Ultron se queda encendido.');
    assert.deepEqual(c.enviados, [['tv1', 'power_off', null]]);
    c.enviados.length = 0;
    assert.equal((await decir(c.motor, 'Me voy')).answer, 'Listo: apagué Ultron.');
    assert.equal((await decir(c.motor, 'Salí de casa')).answer, 'No había nada encendido.');
});

test('Música distingue el título completo y el artista aunque ambos contengan de o por', async () => {
    const { ordenarPistas } = await import('../server/asistente/musica.mjs');
    const correcta = {title:'Hijos de la Luna',artists:['Mar de Abril']};
    const tracks = [{title:'Hijos',artists:['Otro'],popularity:100},correcta];
    for (const texto of ['Hijos de la Luna','Hijos de la Luna de Mar de Abril','Hijos de la Luna por Mar de Abril']) {
        const [r] = ordenarPistas(tracks,pedidoMusical('Pon '+texto+' en la Alexa'));
        assert.equal(r.pista,correcta);
        assert.ok(r.segura);
    }
});
