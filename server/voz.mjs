import { promptVoz } from './asistente/entidades.mjs';
import { execFile } from 'node:child_process';
import { procesosVoz } from './voz-procesos.mjs';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const catalogo = [
    { modelo: 'dalia', nombre: 'Dalia · México' },
    { modelo: 'navegador', nombre: 'Voz del aparato' },
];
const opcionesPS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];
const iniciar = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
`;
const comprobar = `${iniciar}
    try {
        if ($s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Name -eq 'Microsoft Dalia' }) { 'OK' }
    } finally { $s.Dispose() }
`;
const hablar = `& {
    ${iniciar}
    try {
        $s.SelectVoice('Microsoft Dalia')
        $lector = [IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
        while ($null -ne ($linea = $lector.ReadLine())) {
            $pedido = ConvertFrom-Json -InputObject $linea
            $s.Rate = [int]$pedido.rate
            $s.SetOutputToWaveFile([string]$pedido.wav)
            try { $s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($pedido.texto))) }
            finally { $s.SetOutputToNull() }
            [Console]::WriteLine('OK')
        }
    } finally { $s.Dispose() }
}`;
const maxAudio = 5 * 1024 * 1024;
export class ErrorVoz extends Error {
    constructor(status, mensaje) { super(mensaje); this.status = status; }
}

export async function leerAudio(req) {
    const grande = () => new ErrorVoz(413, 'El audio supera los 5 MB.');
    if (Number(req.headers['content-length']) > maxAudio) throw grande();
    const partes = [];
    let total = 0;
    for await (const parte of req.iterator({ destroyOnReturn: false })) {
        total += parte.length;
        if (total > maxAudio) { req.resume(); throw grande(); }
        partes.push(parte);
    }
    return Buffer.concat(partes);
}

export function paraHablar(texto) {
    return texto.replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
        .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ')
        .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D\u20E3]/gu, '')
        .replace(/^\s*(?:[-+>]|\d+\.)\s+/gm, '')
        .replace(/[*_~#<>\x60[\]]/g, '')
        .replace(/\$\s*([\d,]+)(?:\.(\d{1,2}))?/g, (_, n, c) =>
            n.replaceAll(',', '') + ' dólares' + (Number(c) ? ' con ' + c.padEnd(2, '0') : ''))
        .replace(/(?<![\d.,:/-])\b(\d+)[.,](\d{1,2})\b(?![.,:/-]\d)/g, "$1 punto $2")
        .replace(/\s*°\s*C\b/gi, ' grados').replace(/%/g, ' por ciento ')
        .replace(/B\/\./gi, ' balboas ').replace(/\s+/g, ' ').trim();
}

function ejecutar(exe, args, { input, timeout }) {
    return new Promise((resolve, reject) => {
        const child = execFile(exe, args, { timeout, windowsHide: true }, (error, stdout) =>
            error ? reject(error) : resolve(stdout));
        child.stdin?.on('error', () => {}).end(input);
    });
}

export function createVoz({ dir = resolve(import.meta.dirname, '../herramientas/voz'), run = ejecutar, now = Date.now,
    store, sistema, iniciar, pedir, puerto, avisar = console.warn } = {}) {
    const ffmpeg = resolve(dir, 'ffmpeg/ffmpeg.exe');
    const whisper = resolve(dir, 'whisper/Release/whisper-cli.exe');
    const modeloWhisper = resolve(dir, 'modelos/ggml-large-v3-turbo-q5_0.bin');
    const servidor = resolve(dir, 'whisper/Release/whisper-server.exe');
    const motores = procesosVoz({ iniciar, pedir, puerto, now, opcionesPS, hablar, servidor, modelo: modeloWhisper });
    const obtener = (clave, defecto) => store?.getSetting(clave, defecto) ?? defecto;
    const transcripcionLista = () => [ffmpeg, whisper, modeloWhisper].every(existsSync);
    let consulta, vence = 0, avisado = false;
    async function detectar() {
        try {
            const salida = await run('powershell.exe', [...opcionesPS, comprobar], { timeout: 5000 });
            if (salida.trim() === 'OK') return true;
        } catch { /* SAPI también puede fallar si se pierde el registro del adaptador. */ }
        if (!avisado) avisar('Microsoft Dalia no está disponible. Se usará la voz del aparato.');
        avisado = true;
        return false;
    }
    async function voces() {
        if (!consulta || now() >= vence) {
            vence = now() + 600000;
            consulta = detectar();
        }
        const disponible = await consulta && existsSync(ffmpeg);
        const modelo = disponible && obtener('voz:modelo') !== 'navegador' ? 'dalia' : 'navegador';
        const v = obtener('voz:velocidad', 1);
        return { voces: catalogo, modelo, velocidad: Number.isFinite(v) && v >= 0.5 && v <= 2 ? v : 1 };
    }
    async function estado() {
        const voz = (await voces()).modelo === 'dalia';
        return { transcribir: transcripcionLista(), voz, nombreVoz: voz ? catalogo[0].nombre : null };
    }
    function ajustar({ modelo, velocidad } = {}) {
        if (!catalogo.some(v => v.modelo === modelo) || !Number.isFinite(velocidad) || velocidad < 0.5 || velocidad > 2)
            throw new ErrorVoz(400, 'Elige una voz instalada y una velocidad entre 0.5 y 2.');
        store.setSetting('voz:modelo', modelo);
        store.setSetting('voz:velocidad', velocidad);
        return voces();
    }

    // Cuotas por minuto y por perfil, separadas: transcribir pesa más que leer en voz alta.
    const limites = { transcribir: 20, decir: 60, estado: 60 };
    const peticiones = { transcribir: new Map(), decir: new Map(), estado: new Map() };
    const preparaciones = new Map(), cache = new Map();
    function permitir(perfil, tipo = 'transcribir') {
        return cuota(perfil, peticiones[tipo] ?? peticiones.transcribir, limites[tipo] ?? limites.transcribir);
    }
    function cuota(perfil, registro, limite) {
        const t = now(), recientes = (registro.get(perfil) || []).filter(x => t - x < 60000);
        if (recientes.length >= limite) return false;
        registro.set(perfil, [...recientes, t]);
        return true;
    }

    async function procesar(fin, tarea) {
        let carpeta;
        const lanzar = async (exe, args, input, limite = 30000) => {
            const timeout = Math.min(limite, fin - now());
            if (timeout <= 0) throw new ErrorVoz(504, 'Se agotó el tiempo para procesar la voz.');
            return run(exe, args, { input, timeout });
        };
        try {
            carpeta = await mkdtemp(join(tmpdir(), 'casita-voz-'));
            return await tarea(carpeta, lanzar);
        } catch (e) {
            if (e instanceof ErrorVoz) throw e;
            if (e.killed || now() >= fin) throw new ErrorVoz(504, 'Se agotó el tiempo para procesar la voz.');
            throw new ErrorVoz(422, 'No se pudo procesar el audio en esta PC.');
        } finally {
            if (carpeta) await rm(carpeta, { recursive: true, force: true, maxRetries: 3 });
        }
    }

    let cola = Promise.resolve(), preparando;
    async function ocupada() {
        return (await sistema?.gpuOcupada?.())?.ocupada || obtener('asistente:modoJuego', 'auto') === 'on';
    }
    let arranque;
    function prepararAlArrancar() {
        arranque ??= setTimeout(() => {
            preparar('sistema');
            void decir('Hola.').catch(() => avisar('Voz · Dalia no pudo prepararse.'));
        }, 20000);
        arranque.unref();
    }
    function preparar(perfil) {
        if (perfil !== 'sistema' && !cuota(perfil, preparaciones, 10)) return;
        if (preparando || motores.activo()) return preparando;
        preparando = cola.then(async () => {
            if (!motores.activo() && existsSync(servidor) && transcripcionLista() && !await ocupada()) {
                const inicio = now();
                await motores.preparar();
                avisar(`Voz · calentar · ${now() - inicio} ms`);
            }
        }).catch(() => motores.liberar()).finally(() => { preparando = null; });
        cola = preparando;
        return preparando;
    }
    async function paso(nombre, tarea) {
        const inicio = now();
        try { return await tarea(); }
        catch (e) {
            const motivo = e.killed || e.status === 504 ? 'tiempo'
                : e.arranque || e.code === 'ENOENT' ? 'arranque'
                : Number.isInteger(e.code) || e.signal ? 'salida' : 'error';
            avisar(`Voz · ${nombre} · ${now() - inicio} ms · ${motivo}`);
            throw e;
        }
    }
    async function transcribir(audio, perfil) {
        if (audio.length > maxAudio) throw new ErrorVoz(413, 'El audio supera los 5 MB.');
        if (!audio.length) return { texto: '' };
        if (!transcripcionLista()) throw new ErrorVoz(503, 'Falta instalar la transcripción local.');
        const fin = now() + 45000;
        const turno = cola.then(() => procesar(fin, async (carpeta, lanzar) => {
            const entrada = join(carpeta, 'entrada'), wav = join(carpeta, 'voz.wav');
            await writeFile(entrada, audio);
            // Solo grabaciones locales, sin listas de reproducción ni protocolos de red.
            const bytes = await paso('ffmpeg', async () => {
                await lanzar(ffmpeg, ['-loglevel', 'error', '-protocol_whitelist', 'file', '-format_whitelist',
                    'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,wav,mp3,aac,flac', '-i', entrada,
                    '-t', '61', '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav]);
                return (await stat(wav)).size;
            });
            if (bytes > 60 * 32000 + 1024) throw new ErrorVoz(413, 'El audio supera los 60 segundos.');
            const prompt = promptVoz(obtener, perfil);
            const args = ['-m', modeloWhisper, '-l', 'es', '-nt', '-np', '--prompt', prompt, '-f', wav];
            const corto = bytes <= 12 * 32000;
            const inicio = now();
            const juego = await paso('servidor', ocupada);
            let salida;
            if (juego) {
                motores.liberar();
                avisar(`Voz · ${existsSync(servidor) ? 'servidor' : 'cli-gpu'} · ${now() - inicio} ms · gpu-ocupada`);
            } else if (existsSync(servidor)) {
                try {
                    salida = await paso('servidor', async () => {
                        const audioWav = await readFile(wav);
                        const restante = fin - now();
                        const limite = motores.caliente() ? Math.min(corto ? 7000 : 15000, restante) : restante - 1500;
                        return motores.inferir(audioWav, prompt, limite);
                    });
                } catch { motores.liberar(); }
            }
            if (!juego && salida === undefined && fin - now() >= 8000) {
                try {
                    salida = await paso('cli-gpu', () => lanzar(whisper, args, undefined, corto ? 7000 : 30000));
                } catch { /* Intentar por CPU solo si queda tiempo. */ }
            }
            if (salida === undefined) {
                // PCM mono de 16 kHz y 16 bits. La CPU tarda unos 4 s por segundo de audio.
                if (fin - now() < 3000 + bytes / 32000 * 4000)
                    throw new ErrorVoz(503, juego
                        ? 'La tarjeta gráfica está ocupada (¿un juego abierto?). Intenta de nuevo o escribe.'
                        : 'La PC está ocupada y no pude entenderte a tiempo. Intenta de nuevo.');
                const contexto = Math.max(600, Math.ceil(bytes / 640) + 100);
                salida = await paso('cli-cpu', () => lanzar(whisper, [...args, '-ng', '-t', '6', '-ac', String(contexto)]));
            }
            return { texto: salida.replace(/\[[^\]]*\]|\((?:silencio|música|inaudible)\)/gi, ' ').replace(/\s+/g, ' ').trim() };
        }));
        cola = turno.catch(() => {});
        return turno;
    }

    let colaDalia = Promise.resolve();
    async function decir(texto) {
        if (typeof texto !== 'string' || texto.length > 1500 || !(texto = paraHablar(texto)))
            throw new ErrorVoz(400, 'Escribe una frase de hasta 1500 caracteres.');
        const fin = now() + 20000;
        texto=texto.replace(/\bEcho\b/gi,'Eco');
        const { modelo, velocidad } = await voces();
        if (modelo !== 'dalia') throw new ErrorVoz(503, 'La voz local no está disponible.');
        const clave = createHash('sha256').update(JSON.stringify([modelo, velocidad, texto])).digest('hex');
        let audio = cache.get(clave);
        if (!audio) {
            const turno = colaDalia.then(() => procesar(fin, async (carpeta, lanzar) => {
                const wav = join(carpeta, 'voz.wav'), mp3 = join(carpeta, 'voz.mp3');
                const rate = Math.max(-10, Math.min(10, Math.round(velocidad * 10 - 10)));
                if (!/^casita-voz-[a-zA-Z0-9]{6}[\\/]voz\.wav$/.test(relative(tmpdir(), wav)))
                    throw new ErrorVoz(422, 'Ruta temporal no válida.');
                await motores.sintetizar(texto, wav, rate, fin - now());
                await lanzar(ffmpeg, ['-loglevel', 'error', '-i', wav, '-b:a', '64k', mp3]);
                return readFile(mp3);
            }));
            colaDalia = turno.catch(() => {});
            audio = await turno;
        }
        cache.delete(clave);
        cache.set(clave, audio);
        if (cache.size > 30) cache.delete(cache.keys().next().value);
        return audio;
    }
    return { estado, voces, ajustar, permitir, preparar, prepararAlArrancar, transcribir, decir,
        pids: () => motores.pids?.(),
        cerrar() { clearTimeout(arranque); motores.cerrar(); } };
}
