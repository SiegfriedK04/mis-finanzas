import test from 'node:test';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../server/api.mjs';
import { openStore } from '../server/db.mjs';
import { createVoz, paraHablar } from '../server/voz.mjs';
import { deviceCookies, withDevice } from './fixtures/equipos.mjs';

function preparar(t) {
    const dir = mkdtempSync(join(tmpdir(), 'prueba-voz-'));
    const store = openStore(':memory:');
    t.after(() => { store.db.close(); rmSync(dir, { recursive: true, force: true }); });
    const pasos = [], carpetas = new Set();
    let tiempo = 0;
    const avisos = [];
    const hijos = [], consultas = [];
    function iniciar(exe, args) {
        const hijo = Object.assign(new EventEmitter(), { exe, args, stdin: new PassThrough(), stdout: new PassThrough(),
            kill() { this.muerto = true; this.emit('exit'); this.stdout.end(); } });
        hijos.push(hijo);
        hijo.stdin.on('data', linea => {
            const { texto, wav, rate } = JSON.parse(linea);
            pasos.push({ exe, args, input: Buffer.from(texto, 'base64').toString(), rate });
            carpetas.add(dirname(wav));
            if (pasos.colgar) return pasos.colgar();
            if (pasos.falla) return hijo.kill();
            writeFileSync(wav, 'audio');
            setImmediate(() => hijo.stdout.write('OK\r\n'));
        });
        if (pasos.noArranca) queueMicrotask(() => hijo.emit('error', Error()));
        return hijo;
    }
    async function pedir(url, opciones) {
        if (url.endsWith('/health')) return new Response();
        consultas.push({ url, ...opciones });
        tiempo += pasos.demoraHttp ?? 0;
        if (pasos.espera) return new Promise((_, reject) => {
            opciones.signal.addEventListener('abort', () => reject(Error()), { once: true });
            pasos.espera.resolve();
        });
        return pasos.errorHttp ? new Response(null, { status: 500 }) : Response.json({ text: ' Hola [ruido] Dalia ' });
    }
    const voz = createVoz({ dir, store, iniciar, pedir, puerto: async () => 52001,
        sistema: { gpuOcupada: async () => ({ ocupada: pasos.juego }) },
        avisar: mensaje => avisos.push(mensaje), now: () => tiempo, async run(exe, args, opciones) {
        pasos.push({ exe, args, ...opciones });
        if (exe === 'powershell.exe') return pasos.sinDalia ? '' : 'OK\r\n';
        const ruta = args.includes('-f') ? args[args.indexOf('-f') + 1] : args.at(-1);
        carpetas.add(dirname(ruta));
        if (exe.endsWith('whisper-cli.exe')) {
            if (pasos.errorCpu && args.includes('-ng')) throw Object.assign(Error('privado'), { code: 1 });
            if (pasos.atasco && !args.includes('-ng')) {
                tiempo += opciones.timeout;
                throw Object.assign(Error(), { killed: true });
            }
            await new Promise(resolve => setImmediate(resolve));
            return pasos.silencio ? '[Silencio]' : ' Hola\n Casita ';
        }
        writeFileSync(ruta, pasos.segundos ? Buffer.alloc(32000 * pasos.segundos) : 'audio');
        if (pasos.falla) throw Error('detalle privado');
    } });
    function instalar() {
        for (const ruta of ['ffmpeg/ffmpeg.exe', 'whisper/Release/whisper-cli.exe', 'modelos/ggml-large-v3-turbo-q5_0.bin']) {
            mkdirSync(dirname(join(dir, ruta)), { recursive: true });
            writeFileSync(join(dir, ruta), '');
        }
    }
    t.after(voz.cerrar);
    return { voz, store, instalar, pasos, avisos, hijos, consultas,
        servidor() { instalar(); writeFileSync(join(dir, 'whisper/Release/whisper-server.exe'), ''); },
        avanzar: ms => tiempo += ms,
        limpio: () => { for (const carpeta of carpetas) assert.equal(existsSync(carpeta), false); } };
}

test('Dalia ausente, aviso único y detección compartida cada diez minutos', async t => {
    const { voz, instalar, pasos, avisos, avanzar } = preparar(t);
    instalar();
    pasos.sinDalia = true;
    const [estado, lista] = await Promise.all([voz.estado(), voz.voces()]);
    assert.deepEqual(estado, { transcribir: true, voz: false, nombreVoz: null });
    assert.equal(lista.modelo, 'navegador');
    avanzar(599999);
    await assert.rejects(voz.decir('Hola'), { status: 503 });
    assert.equal(pasos.length, 1);
    avanzar(1);
    await voz.estado();
    assert.equal(pasos.length, 2);
    assert.equal(avisos.length, 1);
    pasos.sinDalia = false;
    avanzar(600000);
    assert.equal((await voz.estado()).voz, true);
    await voz.ajustar({ modelo: 'navegador', velocidad: 1 });
    assert.equal((await voz.estado()).voz, false);
});

test('Voz local, disponibilidad, limpieza de temporales y cola incluso tras un error', async t => {
    const { voz, instalar, pasos, limpio, store } = preparar(t);
    assert.deepEqual(await voz.estado(), { transcribir: false, voz: false, nombreVoz: null });
    instalar();
    assert.deepEqual(await voz.estado(), { transcribir: true, voz: true, nombreVoz: 'Dalia · México' });
    store.setSetting('equipos:alias', { tv: ['pantallita'] });
    const audio = Buffer.from('prueba');
    pasos.falla = true;
    await assert.rejects(voz.transcribir(audio), { status: 422 });
    await assert.rejects(voz.decir('Hola'), { status: 422 });
    limpio();
    pasos.falla = false;
    pasos.length = 0;
    assert.deepEqual(await Promise.all([voz.transcribir(audio), voz.transcribir(audio)]), Array(2).fill({ texto: 'Hola Casita' }));
    assert.deepEqual(pasos.map(p => p.exe.endsWith('ffmpeg.exe')), [true, false, true, false]);
    assert.match(pasos[1].args.join(' '), /--prompt .*pantallita/);
    pasos.atasco = pasos.silencio = true;
    assert.deepEqual(await voz.transcribir(audio), { texto: '' });
    assert.equal(pasos.at(-1).timeout, 30000);
    assert.ok(pasos.at(-1).args.includes('-ng'));
    limpio();
});

test('Pronunciación, longitud, caché de 30 frases y velocidad', async t => {
    const { voz, instalar, pasos, limpio, store } = preparar(t);
    instalar();
    store.setSetting('voz:modelo', 'modelo-retirado');
    assert.equal((await voz.voces()).modelo, 'dalia');
    pasos.length = 0;
    assert.equal(paraHablar('**$1,234.50** 🎉 24 °C 50% B/. [ver](https://ejemplo.org) https://otro.org'),
        '1234 dólares con 50 24 grados 50 por ciento balboas ver');
    await assert.rejects(voz.decir('x'.repeat(1501)), { status: 400 });
    await voz.decir('**Hola**');
    await voz.decir('Hola');
    assert.equal(pasos.length, 2);
    assert.equal(pasos[0].input, 'Hola');
    assert.equal(pasos[0].rate, 0);
    await voz.ajustar({ modelo: 'dalia', velocidad: 1.2 });
    await voz.decir('Hola');
    assert.equal(pasos[2].rate, 2);
    assert.equal(pasos.length, 4);
    for (let i = 0; i < 30; i++) await voz.decir(String(i));
    await voz.decir('Hola');
    assert.equal(pasos.length, 66);
    const frase = "¡Qué día! ' $(ejemplo)";
    for (const [velocidad, rate] of [[0.5, '-5'], [1.16, '2'], [2, '10']]) {
        await voz.ajustar({ modelo: 'dalia', velocidad });
        await voz.decir(frase);
        const ps = pasos.at(-2);
        assert.equal(ps.input, frase);
        assert.ok(!ps.args.join(' ').includes('ejemplo'));
        assert.equal(ps.rate, Number(rate));
        assert.ok(pasos.at(-1).args.includes('64k'));
    }
    for (const velocidad of [0.49, 2.01, NaN])
        assert.throws(() => voz.ajustar({ modelo: 'dalia', velocidad }), { status: 400 });
    limpio();
});

test('Voz por HTTP, permisos, origen, formatos, tamaño y cuota por perfil', async t => {
    const { voz, instalar, store, avanzar } = preparar(t);
    instalar();
    const env = { APP_SECRET: 'testing', TAILSCALE_USER: 'owner@example.org', TAILSCALE_MEMBER: 'member@example.org',
        HOME_EMAIL: 'home@example.org', TAILSCALE_HOST: 'test.ts.net' };
    const srv = createServer(createApp({ store, env, voz }).handle);
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    t.after(() => srv.close());
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    const json = 'application/json';
    const init = await fetch(base + 'auth/setup', { method: 'POST', headers: { 'content-type': json },
        body: JSON.stringify({ user: 'local', password: 'testing-only-123' }) });
    const cookie = init.headers.get('set-cookie').split(';')[0], device = deviceCookies(store);
    const pedir = (ruta, perfil = 'member', body, tipo = json, origin = 'https://test.ts.net') =>
        fetch(base + 'voz/' + ruta, { method: ruta === 'ajustes' ? 'PUT' : body ? 'POST' : 'GET',
            headers: { cookie: withDevice(cookie, device(perfil)), 'tailscale-user-login': perfil + '@example.org',
                'x-forwarded-host': 'test.ts.net', 'x-forwarded-for': perfil === 'owner' ? '100.65.0.1' : '100.65.0.2',
                'content-type': tipo, origin }, body });
    const ajustes = JSON.stringify({ modelo: 'dalia', velocidad: 1 });
    for (let i = 0; i < 11; i++) {
        const respuesta = await pedir('preparar', 'member', '{}');
        assert.equal(respuesta.status, 204);
        assert.equal(await respuesta.text(), '');
    }
    assert.equal((await pedir('ajustes', 'member', ajustes)).status, 403);
    assert.equal((await pedir('voces')).status, 403);
    assert.equal((await pedir('ajustes', 'owner', ajustes)).status, 200);
    assert.deepEqual(await (await pedir('voces', 'owner')).json(), {
        voces: [{ modelo: 'dalia', nombre: 'Dalia · México' }, { modelo: 'navegador', nombre: 'Voz del aparato' }],
        modelo: 'dalia', velocidad: 1,
    });
    assert.equal((await (await pedir('estado')).json()).nombreVoz, 'Dalia · México');
    assert.equal((await pedir('transcribir', 'member', 'a', 'audio/mp4', 'https://otro.test')).status, 403);
    assert.equal((await pedir('transcribir', 'member', 'a', json)).status, 403);
    assert.equal((await pedir('decir', 'member', 'a', 'audio/mp4')).status, 403);
    assert.equal((await pedir('transcribir', 'member', Buffer.alloc(5242881), 'audio/mp4')).status, 413);
    assert.deepEqual(await (await pedir('transcribir', 'member', 'a', 'audio/mp4; codecs=aac')).json(), { texto: 'Hola Casita' });
    const mp3 = await pedir('decir', 'member', JSON.stringify({ texto: 'Hola' }));
    assert.equal(mp3.headers.get('content-type'), 'audio/mpeg');
    assert.equal(await mp3.text(), 'audio');
    avanzar(60000);
    for (let i = 0; i < 60; i++) assert.equal((await pedir('estado')).status, 200);
    assert.equal((await pedir('estado')).status, 429);
    assert.equal((await pedir('estado', 'owner')).status, 200);
    avanzar(60000);
    assert.equal((await pedir('estado')).status, 200);
    // Cuotas separadas por tipo y por perfil: dictar 20/min, leer en voz alta 60/min.
    avanzar(60000);
    for (let i = 0; i < 20; i++) assert.equal((await pedir('transcribir', 'member', 'a', 'audio/mp4')).status, 200);
    const lleno = await pedir('transcribir', 'member', 'a', 'audio/mp4');
    assert.equal(lleno.status, 429);
    assert.match((await lleno.json()).error, /dictar/);
    assert.equal((await pedir('transcribir', 'owner', 'a', 'audio/mp4')).status, 200);
    for (let i = 0; i < 60; i++) assert.equal((await pedir('decir', 'member', JSON.stringify({ texto: 'Hola' }))).status, 200);
    assert.equal((await pedir('estado')).status, 200);
    assert.equal((await pedir('decir', 'member', JSON.stringify({ texto: 'Hola' }))).status, 429);
});

test('Dalia en cola, caída, plazo por frase e inactividad', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { instalar, voz, pasos, hijos, limpio } = preparar(t);
    instalar();
    await Promise.all([voz.decir('uno'), voz.decir('dos')]);
    assert.equal(hijos.length, 1);
    assert.deepEqual(pasos.slice(1).map(p => p.input), ['uno', undefined, 'dos', undefined]);
    hijos[0].kill();
    await voz.decir('tres');
    assert.equal(hijos.length, 2);
    t.mock.timers.tick(899999);
    assert.ok(!hijos[1].muerto);
    t.mock.timers.tick(1);
    assert.ok(hijos[1].muerto);
    const iniciado = Promise.withResolvers();
    pasos.colgar = iniciado.resolve;
    const espera = assert.rejects(voz.decir('cuatro'), { status: 504 });
    await iniciado.promise;
    t.mock.timers.tick(20000);
    await espera;
    assert.ok(hijos[2].muerto);
    pasos.colgar = null;
    await voz.decir('cinco');
    voz.cerrar();
    assert.ok(hijos[3].muerto);
    limpio();
});

test('Whisper local reutiliza el modelo, respeta el juego y recurre a la CLI ante errores', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { servidor, voz, pasos, hijos, consultas, limpio } = preparar(t);
    servidor();
    const dictar = async () => (await voz.transcribir(Buffer.from('audio'))).texto;
    pasos.juego = true;
    assert.equal(await dictar(), 'Hola Casita');
    assert.equal(hijos.length, 0);
    pasos.juego = false;
    assert.equal(await dictar(), 'Hola Dalia');
    assert.equal(await dictar(), 'Hola Dalia');
    assert.equal(hijos.length, 1);
    assert.deepEqual(hijos[0].args.slice(-6), ['-l', 'es', '--host', '127.0.0.1', '--port', '52001']);
    assert.equal(consultas.length, 2);
    const { url, body, redirect } = consultas[0];
    assert.equal(url, 'http://127.0.0.1:52001/inference');
    assert.equal(redirect, 'error');
    assert.equal(await body.get('file').text(), 'audio');
    assert.equal(body.get('response_format'), 'json');
    assert.match(body.get('prompt'), /Casita/);
    t.mock.timers.tick(599999);
    assert.ok(!hijos[0].muerto);
    t.mock.timers.tick(1);
    assert.ok(hijos[0].muerto);
    pasos.errorHttp = true;
    assert.equal(await dictar(), 'Hola Casita');
    assert.ok(hijos[1].muerto);
    pasos.errorHttp = false;
    pasos.noArranca = true;
    assert.equal(await dictar(), 'Hola Casita');
    pasos.noArranca = false;
    assert.equal(await dictar(), 'Hola Dalia');
    pasos.juego = true;
    assert.equal(await dictar(), 'Hola Casita');
    assert.ok(hijos.at(-1).muerto);
    limpio();
});

test('Preparar comparte una inferencia de silencio, respeta la GPU, el reposo y la cuota por perfil', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { servidor, voz, pasos, hijos, consultas, avanzar, store, avisos } = preparar(t);
    servidor();
    pasos.juego = true;
    await voz.preparar('a');
    pasos.juego = false;
    store.setSetting('asistente:modoJuego', 'on');
    await voz.preparar('a');
    assert.equal(hijos.length, 0);
    store.setSetting('asistente:modoJuego', 'auto');
    await Promise.all([voz.preparar('a'), voz.preparar('a')]);
    for (let i = 0; i < 6; i++) await voz.preparar('a');
    assert.equal(hijos.length, 1);
    assert.equal(consultas.length, 1);
    const wav = Buffer.from(await consultas[0].body.get('file').arrayBuffer());
    assert.equal(wav.subarray(0, 44).toString('hex'),
        '52494646247d000057415645666d74201000000001000100803e0000007d00000200100064617461007d0000');
    assert.deepEqual(wav.subarray(44), Buffer.alloc(32000));
    assert.deepEqual(avisos, ['Voz · calentar · 0 ms']);
    t.mock.timers.tick(600000);
    assert.ok(hijos[0].muerto);
    await voz.preparar('a');
    assert.equal(hijos.length, 1);
    await voz.preparar('b');
    assert.equal(hijos.length, 2);
    hijos[1].kill();
    avanzar(60000);
    await voz.preparar('a');
    assert.equal(hijos.length, 3);
});

test('El arranque espera 20 s y omite el calentamiento en modo juego', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    for (const modo of ['on', 'auto']) {
        const { servidor, voz, store, consultas } = preparar(t);
        servidor();
        store.setSetting('asistente:modoJuego', modo);
        voz.prepararAlArrancar();
        t.mock.timers.tick(19999);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(consultas.length, 0);
        t.mock.timers.tick(1);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(consultas.length, modo === 'on' ? 0 : 1);
        voz.cerrar();
    }
});

test('La espera de 40 s en cola deja 3,5 s al servidor frío y descarta la CLI con GPU', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { servidor, voz, pasos, avanzar, hijos } = preparar(t);
    servidor();
    pasos.espera = Promise.withResolvers();
    const carga = voz.preparar('sistema');
    await pasos.espera.promise;
    const turno = voz.transcribir(Buffer.from('prueba'));
    pasos.espera = Promise.withResolvers();
    avanzar(40000);
    t.mock.timers.tick(40000);
    await carga;
    await pasos.espera.promise;
    assert.equal(hijos.length, 2);
    avanzar(3500);
    t.mock.timers.tick(3499);
    assert.ok(!hijos[1].muerto);
    t.mock.timers.tick(1);
    await assert.rejects(turno, { status: 503 });
    assert.equal(pasos.length, 1);
});

test('Whisper concede 43,5 s en frío y 7 s en caliente sin repetir el registro', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { servidor, voz, pasos, hijos, avisos, avanzar } = preparar(t);
    servidor();
    for (const ms of [43500, 7000]) {
        pasos.espera = null;
        if (ms === 7000) await voz.preparar('a');
        pasos.espera = Promise.withResolvers();
        const turno = voz.transcribir(Buffer.from('prueba'));
        await pasos.espera.promise;
        avanzar(ms);
        t.mock.timers.tick(ms - 1);
        assert.ok(!hijos.at(-1).muerto);
        t.mock.timers.tick(1);
        if (ms === 7000) assert.equal((await turno).texto, 'Hola Casita');
        else await assert.rejects(turno, { status: 503 });
        assert.ok(hijos.at(-1).muerto);
    }
    assert.deepEqual(avisos, ['Voz · servidor · 43500 ms · tiempo', 'Voz · calentar · 0 ms', 'Voz · servidor · 7000 ms · tiempo']);
});

test('La CLI con GPU requiere al menos 8 s disponibles tras fallar el servidor', async t => {
    const { servidor, voz, pasos } = preparar(t);
    servidor();
    pasos.errorHttp = true;
    for (const restante of [7999, 8000]) {
        pasos.demoraHttp = 45000 - restante;
        await voz.transcribir(Buffer.from('audio'));
        assert.equal(pasos.at(-1).args.includes('-ng'), restante < 8000);
    }
});

test('La voz omite respaldos inviables y registra cada fallo sin detalles privados', async t => {
    const { servidor, voz, pasos, avisos } = preparar(t);
    servidor();
    const dictar = () => voz.transcribir(Buffer.from('privado'));
    pasos.falla = true;
    await assert.rejects(dictar(), { status: 422 });
    pasos.falla = false;
    pasos.noArranca = pasos.atasco = true;
    pasos.segundos = 9;
    await assert.rejects(dictar(), { status: 503, message: 'La PC está ocupada y no pude entenderte a tiempo. Intenta de nuevo.' });
    pasos.juego = true;
    pasos.segundos = 11;
    await assert.rejects(dictar(), { status: 503, message: 'La tarjeta gráfica está ocupada (¿un juego abierto?). Intenta de nuevo o escribe.' });
    assert.equal(pasos.filter(p => p.exe.endsWith('whisper-cli.exe')).length, 1);
    assert.ok(!pasos.some(p => p.args.includes('-ng')));
    pasos.segundos = 2;
    pasos.errorCpu = true;
    await assert.rejects(dictar(), { status: 422 });
    assert.deepEqual(avisos, [
        'Voz · ffmpeg · 0 ms · error', 'Voz · servidor · 0 ms · arranque',
        'Voz · cli-gpu · 7000 ms · tiempo', 'Voz · servidor · 0 ms · gpu-ocupada',
        'Voz · servidor · 0 ms · gpu-ocupada', 'Voz · cli-cpu · 0 ms · salida',
    ]);
});
