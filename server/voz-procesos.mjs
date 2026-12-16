import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { setTimeout as esperar } from 'node:timers/promises';

const host = '127.0.0.1';
async function puertoLibre() {
    const reserva = createServer();
    reserva.listen(0, host);
    await once(reserva, 'listening');
    const { port } = reserva.address();
    await new Promise(resolve => reserva.close(resolve));
    if (port < 1024 || port === 4300) throw Error();
    return port;
}

function segundoDeSilencio() {
    const wav = Buffer.alloc(44 + 32000);
    wav.write('RIFF');
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); // PCM
    wav.writeUInt16LE(1, 22); // Mono
    wav.writeUInt32LE(16000, 24);
    wav.writeUInt32LE(32000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(32000, 40);
    return wav;
}

// Cada motor recibe un solo turno a la vez desde su cola en voz.mjs.
function persistente(iniciar, reposo) {
    let actual, reloj;
    function cerrar() {
        clearTimeout(reloj);
        const anterior = actual;
        actual = null;
        if (!anterior) return;
        anterior.control.abort();
        anterior.hijo.kill();
    }
    async function usar(ms, tarea) {
        clearTimeout(reloj);
        if (ms <= 0) { cerrar(); throw Object.assign(Error(), { killed: true }); }
        if (!actual) {
            const motor = iniciar();
            actual = motor;
            motor.control = new AbortController();
            const caida = () => { if (actual === motor) cerrar(); };
            motor.hijo.once('exit', caida);
            motor.hijo.on('error', caida);
            motor.hijo.stdin?.on('error', caida);
            motor.hijo.stdout?.on('error', caida);
            motor.lineas?.on('close', caida);
        }
        const motor = actual;
        let agotado = false;
        const plazo = setTimeout(() => { agotado = true; cerrar(); }, ms);
        try {
            const resultado = await tarea(motor, motor.control.signal);
            motor.control.signal.throwIfAborted();
            reloj = setTimeout(cerrar, reposo);
            reloj.unref();
            return resultado;
        } catch (e) {
            cerrar();
            if (agotado) throw Object.assign(Error(), { killed: true });
            throw e;
        } finally { clearTimeout(plazo); }
    }
    return { usar, cerrar, pid: () => actual?.hijo.pid, activo: () => !!actual, caliente: () => !!actual?.caliente };
}

export function procesosVoz({ iniciar = spawn, pedir = fetch, puerto = puertoLibre, now = Date.now, opcionesPS, hablar, servidor, modelo }) {
    const dalia = persistente(() => {
        const hijo = iniciar('powershell.exe', [...opcionesPS, hablar],
            { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
        return { hijo, lineas: createInterface({ input: hijo.stdout }) };
    }, 900000);
    async function sintetizar(texto, wav, rate, ms) {
        await dalia.usar(ms, async ({ hijo, lineas }, signal) => {
            const respuesta = once(lineas, 'line', { signal });
            hijo.stdin.write(JSON.stringify({ texto: Buffer.from(texto).toString('base64'), wav, rate }) + '\n');
            const [linea] = await respuesta;
            if (linea !== 'OK') throw Error();
        });
    }

    let numero;
    const whisper = persistente(() => ({
        hijo: iniciar(servidor, ['-m', modelo, '-l', 'es', '--host', host, '--port', String(numero)],
            { windowsHide: true, stdio: 'ignore' }),
        base: 'http://' + host + ':' + numero,
    }), 600000);
    async function usarWhisper(ms, tarea) {
        const fin = now() + ms;
        let listo = false;
        try {
            if (!whisper.activo() && ms > 0) numero = await puerto();
            return await whisper.usar(fin - now(), async (motor, signal) => {
                const opciones = { signal, redirect: 'error' };
                // Durante la carga del modelo aún no hay escucha. No repetir el POST.
                while (!motor.listo) {
                    const r = await pedir(motor.base + '/health', opciones).catch(() => null);
                    await r?.body?.cancel();
                    signal.throwIfAborted();
                    if (r?.ok || r?.status === 404) motor.listo = true;
                    else await esperar(75, undefined, { signal });
                }
                listo = true;
                return tarea(motor, opciones);
            });
        } catch (e) {
            if (!listo && !e.killed) throw Object.assign(Error(), { arranque: true });
            throw e;
        }
    }
    function inferir(audio, prompt, ms) {
        return usarWhisper(ms, async (motor, opciones) => {
            const body = new FormData();
            body.set('file', new Blob([audio], { type: 'audio/wav' }), 'voz.wav');
            body.set('response_format', 'json');
            body.set('prompt', prompt);
            const r = await pedir(motor.base + '/inference', { ...opciones, method: 'POST', body });
            if (!r.ok) { await r.body?.cancel(); throw Error(); }
            const { text } = await r.json();
            if (typeof text !== 'string') throw Error();
            motor.caliente = true;
            return text;
        });
    }
    return { sintetizar, inferir, activo: whisper.activo, caliente: whisper.caliente,
        pids: () => ({ whisper: whisper.pid(), dalia: dalia.pid() }),
        preparar: () => inferir(segundoDeSilencio(), '', 40000),
        liberar: whisper.cerrar, cerrar() { dalia.cerrar(); whisper.cerrar(); } };
}
