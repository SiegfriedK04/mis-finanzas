import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createAlexa } from '../server/alexa.mjs';

// Alexa simulada con la misma forma de callbacks que alexa-remote2
function fakeRemote(log, { loginFirst = false } = {}) {
    const listeners = {}, devices = [
        { serialNumber: 'ECHO1', accountName: 'Echo de la sala', deviceFamily: 'ECHO', online: true },
        { serialNumber: 'TV1', accountName: 'Fire TV', deviceFamily: 'FIRE_TV', online: true },
        { serialNumber: 'APP1', accountName: 'App Alexa de Gabriel', deviceFamily: 'VOX', online: true },
    ];
    const remote = {
        cookieData: { refreshToken: 'secreto-de-prueba', macDms: { x: 1 } },
        on(event, fn) { listeners[event] = fn; },
        init(options, callback) {
            log.push(['init', !!options.formerRegistrationData, options.proxyListenBind, 'logger' in options]);
            if (loginFirst) {
                callback(new Error('Please open http://127.0.0.1:4302/ with your browser and login to Amazon.'));
                remote.finishLogin = () => { listeners.cookie?.(); callback(); };
            } else { listeners.cookie?.(); callback(); }
        },
        find: serial => devices.find(d => d.serialNumber === serial),
        getDevices: cb => cb(null, { devices }),
        getPlayerInfo: (serial, cb) => cb(null, { playerInfo: { state: 'PLAYING', infoText: { title: 'Canción', subText1: 'Artista' }, provider: { providerName: 'Spotify' }, volume: { volume: 35 }, mainArt: { url: 'javascript:alert(1)' } } }),
        sendCommand: (serial, action, value, cb) => { log.push(['command', serial, action]); cb(null, {}); },
        sendSequenceCommand: (serial, command, value, cb) => { log.push(['sequence', serial, command, value]); cb(null, {}); },
        getAutomationRoutines: (limit, cb) => cb(null, [{ automationId: 'r1', name: 'Buenas noches', status: 'ENABLED' }, { automationId: 'r2', name: 'Apagada', status: 'DISABLED' }]),
        executeAutomationRoutine: (serial, routine, cb) => { log.push(['routine', serial, routine.automationId]); cb(null, {}); },
        stop() { log.push(['stop']); },
    };
    return remote;
}

function setup(t, options) {
    const store = openStore(':memory:'), log = [];
    t.after(() => store.db.close());
    let remote;
    const alexa = createAlexa({ store, secret: 'clave-de-prueba', env: {}, createRemote: () => (remote = fakeRemote(log, options)) });
    return { store, alexa, log, remote: () => remote };
}

test('entrar abre la página intermedia solo en esta PC y guarda la sesión cifrada al terminar', async t => {
    const { store, alexa, log, remote } = setup(t, { loginFirst: true });
    const waiting = await alexa.login();
    assert.equal(waiting.state, 'login');
    assert.equal(waiting.loginUrl, 'http://127.0.0.1:4302/');
    assert.deepEqual(log[0], ['init', false, '127.0.0.1', false]);   // sin logger: la librería escribiría la sesión en el registro
    remote().finishLogin();
    assert.equal(alexa.status().connected, true);
    const box = store.getSetting('alexa:session', null);
    assert.ok(box?.data && box.iv);
    assert.doesNotMatch(JSON.stringify(box), /secreto-de-prueba/);
});

test('con sesión guardada se reconecta sola al arrancar', async t => {
    const { store, alexa } = setup(t);
    await alexa.login();
    const again = createAlexa({ store, secret: 'clave-de-prueba', env: {}, createRemote: () => fakeRemote([]) });
    again.boot();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(again.status().connected, true);
});

test('solo bocinas, sin Fire TV; volumen, controles, mensajes y rutinas validan lo que llega', async t => {
    const { alexa, log } = setup(t);
    await alexa.login();
    assert.deepEqual((await alexa.devices()).map(d => d.serial), ['ECHO1']);
    const playing = await alexa.nowPlaying('ECHO1');
    assert.equal(playing.title, 'Canción'); assert.equal(playing.volume, 35); assert.equal(playing.image, null);
    await alexa.volume('ECHO1', 40);
    await alexa.command('ECHO1', 'pause');
    await alexa.say('ECHO1', 'La cena está lista', true);
    assert.deepEqual((await alexa.routines()).map(r => r.name), ['Buenas noches']);
    await alexa.runRoutine('ECHO1', 'r1');
    assert.deepEqual(log.slice(1), [['sequence', 'ECHO1', 'volume', 40], ['command', 'ECHO1', 'pause'], ['sequence', 'ECHO1', 'announcement', 'La cena está lista'], ['routine', 'ECHO1', 'r1']]);
    await assert.rejects(alexa.volume('ECHO1', 140), /Volumen inválido/);
    await assert.rejects(alexa.command('ECHO1', 'shutdown'), /Acción no válida/);
    await assert.rejects(alexa.say('APP1', 'hola'), /no existe/);
    await assert.rejects(alexa.say('ECHO1', 'x'.repeat(300)), /250/);
    await assert.rejects(alexa.runRoutine('ECHO1', 'r9'), /ya no existe/);
});

test('desconectar borra la sesión guardada', async t => {
    const { store, alexa } = setup(t);
    await alexa.login();
    alexa.disconnect();
    assert.equal(store.getSetting('alexa:session', null), null);
    assert.equal(alexa.status().connected, false);
    await assert.rejects(alexa.devices(), /no está conectada/);
});

test('detalle de una Echo: modelo legible, no molestar y solo sus alarmas activas', async () => {
    const { createAlexa } = await import('../server/alexa.mjs');
    const calls = [];
    const echo = { serialNumber: 'E1', accountName: 'Echo de la sala', deviceFamily: 'ECHO', online: true, softwareVersion: '123' };
    const remote = {
        init(_, cb) { this.cookieData = { c: 1 }; cb(null); },
        find: s => s === 'E1' ? echo : null,
        getDevices: cb => cb(null, { devices: [echo, { serialNumber: 'X', deviceFamily: 'VOX' }] }),
        getDoNotDisturb: cb => cb(null, { doNotDisturbDeviceStatusList: [{ deviceSerialNumber: 'E1', enabled: true }] }),
        getNotifications: (_, cb) => cb(null, { notifications: [
            { deviceSerialNumber: 'E1', type: 'Alarm', status: 'ON', originalDate: '2026-12-13', originalTime: '06:30:00.000' },
            { deviceSerialNumber: 'E1', type: 'Timer', status: 'ON', remainingTime: 300000, timerLabel: 'arroz' },
            { deviceSerialNumber: 'E1', type: 'Alarm', status: 'OFF' },
            { deviceSerialNumber: 'OTRA', type: 'Alarm', status: 'ON' },
        ] }),
        setDoNotDisturb: (serial, on, cb) => { calls.push([serial, on]); cb(null, {}); },
    };
    const settings = new Map([['alexa:session', null]]);
    const store = { getSetting: (k, d) => settings.has(k) ? settings.get(k) : d, setSetting: (k, v) => settings.set(k, v) };
    const alexa = createAlexa({ store, secret: 'clave', env: {}, createRemote: async () => remote });
    await alexa.login();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(alexa.status().connected, true);
    const [d] = await alexa.devices();
    assert.equal(d.model, 'Echo');
    const info = await alexa.info('E1');
    assert.equal(info.dnd, true);
    assert.deepEqual(info.alarms.map(a => [a.kind, a.label, a.time, a.remainingMs]), [['Alarma', null, '06:30', null], ['Temporizador', 'arroz', '', 300000]].map(x => [x[0], x[1], x[2] || null, x[3]]));
    await alexa.setDnd('E1', false);
    assert.deepEqual(calls, [['E1', false]]);
    await assert.rejects(alexa.info('OTRA'), /no existe/);
});

test('si Amazon cierra la sesión (401), deja de decir «conectada» y pide volver a entrar', async t => {
    const { alexa, remote } = setup(t);
    await alexa.login();
    assert.equal(alexa.status().connected, true);
    remote().getPlayerInfo = (serial, cb) => cb(new Error('401 Unauthorized'));
    await assert.rejects(alexa.nowPlaying('ECHO1'), /401/);
    assert.equal(alexa.status().connected, false);
    assert.equal(alexa.status().state, 'error');
    assert.match(alexa.status().problem, /Vuelve a entrar/);
    await assert.rejects(alexa.devices(), /no está conectada/);
});

test('Alexa reintenta el arranque por red, reconecta al pedir equipos y respeta el 401', async t => {
    const {store,alexa} = setup(t);
    await alexa.login();
    const pendientes = [];
    let error = 'red';
    const crear = () => createAlexa({store, secret:'clave-de-prueba', env:{},
        programar:(fn,ms)=>{ pendientes.push({fn,ms}); },
        createRemote:()=>error ? {init:(_,cb)=>cb(new Error(error))} : fakeRemote([])});
    const otra = crear();
    await otra.boot();
    for (const espera of [15000,60000,300000]) {
        assert.match(otra.status().problem,/red/);
        const {fn,ms} = pendientes.shift();
        assert.equal(ms,espera);
        await fn();
    }
    error = null;
    assert.ok((await otra.devices()).length);
    error = '401';
    const vencida = crear();
    await vencida.boot();
    assert.match(vencida.status().problem,/sesión/);
    assert.equal(pendientes.length,0);
});
