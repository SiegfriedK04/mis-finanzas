// Mis Finanzas: arranca el servidor. Las variables van en .env (npm run setup lo crea; ver .env.example):
//   APP_SECRET=…            cifra la contraseña de aplicación de Gmail guardada
//   AI_PROVIDER=codex|none  (ver server/ai.mjs)
//   PORT=4300  HOST=127.0.0.1 (solo esta PC)  DATA_DIR=./data
//   SYNC_MINUTES=30         cada cuánto revisa Gmail (0 = solo a mano)
//   COOKIE_SECURE=1, ALLOWED_ORIGINS=https://…   solo si algún día se abre por https detrás de un proxy
import { createServer } from 'node:http';
import { mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './db.mjs';
import { createBackups } from './backups.mjs';
import { createAlexa } from './alexa.mjs';
import { aiProvider } from './ai.mjs';
import * as gmail from './gmail.mjs';
import { createVoz } from './voz.mjs';
import { createApp } from './api.mjs';
import { describirRechazo } from './errores.mjs';
import { createOllamaAssistant } from './ollama-assistant.mjs';
import { createThinQ } from './thinq.mjs';
import { createAiProviders } from './ai-providers.mjs';
import { createMediaServices } from './media-services.mjs';
import { createMediaGate } from './media-gate.mjs';
import { createMediaGuard } from './media-guard.mjs';
import { createSpotify } from './spotify.mjs';
import { createAiTeam } from './ai-team.mjs';
import { avisoSemanal } from './asistente/semanal.mjs';
import { createNotifier } from './notify.mjs';
import { createReminders } from './reminders.mjs';
import { createBriefing } from './briefing.mjs';
import { createMonitors } from './monitors.mjs';
import { createSistema } from './sistema.mjs';
import { createRedMonitor } from './red-monitor.mjs';
import { createRedEquipos } from './red-equipos.mjs';
import { createLlegadas } from './llegadas.mjs';
import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.on('unhandledRejection', motivo => console.error(describirRechazo(motivo)));
process.on('uncaughtException', error => {
    try { console.error('Error fatal · ' + describirRechazo(error)); }
    finally { process.exit(1); }
});

const env = process.env;
const DATA = resolve(env.DATA_DIR || join(ROOT, 'data'));
mkdirSync(DATA, { recursive: true });
const store = openStore(join(DATA, 'finanzas.db'));
const backups = createBackups({ dbFile: join(DATA, 'finanzas.db'), secret: env.APP_SECRET, mirror: () => store.getSetting('backups:mirror', null) });
const ai = aiProvider(env);
const devices = createThinQ({ store, secret: env.APP_SECRET });
// El lanzador de la TV ya no sondea solo: thinq.mjs consulta con espera escalonada después de una orden de encendido.

const media = createMediaServices({ env });
const spotify = createSpotify({ store, secret: env.APP_SECRET, env });
const alexa = createAlexa({ store, secret: env.APP_SECRET, env });
// Detectar la instalación sin arrancar el servicio ni consultarlo cuando está apagado.
const instaladoLocal = () => [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'Ollama'),
    ...(env.PATH || env.Path || '').split(';')].some(dir => dir && existsSync(join(dir, 'ollama.exe')));
const assistant = createOllamaAssistant({ store, env, devices, spotify, alexa, media, instaladoLocal });
const aiProviders = createAiProviders({ store, secret: env.APP_SECRET, env });
// Equipo AI: uso de Claude desde su barra de estado (scripts/claude-statusline.mjs), sin credenciales;
// procesos activos solo para saber si Claude o Codex están trabajando.
const claudeUsage = async () => {
    const saved = JSON.parse(await readFile(join(homedir(), '.claude', 'casita-uso.json'), 'utf8'));
    const windows = [['five_hour', '5h', '5 h', 300], ['seven_day', 'semana', 'Semanal', 10080]]
        .filter(([key]) => Number.isFinite(saved[key]?.used_percentage) && Number.isFinite(saved[key]?.resets_at))
        .map(([key, id, label, windowMinutes]) => ({ id, label, usedPercent: saved[key].used_percentage, resetsAt: saved[key].resets_at * 1000, windowMinutes }));
    return windows.length ? { windows, observedAt: saved.observedAt } : null;
};
const listProcesses = () => new Promise(resolve => {
    const script = "Get-CimInstance Win32_Process -Filter \"Name LIKE 'codex%' OR Name LIKE 'claude%' OR Name='node.exe'\" | Select-Object Name,CommandLine | ConvertTo-Json -Compress";
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 8000, maxBuffer: 4e6 }, (error, out) => {
        if (error) return resolve([]);
        try { const rows = JSON.parse(out || '[]'); resolve((Array.isArray(rows) ? rows : [rows]).map(r => ({ name: r.Name || '', commandLine: r.CommandLine || '' }))); }
        catch { resolve([]); }
    });
});
const aiTeam = createAiTeam({ store, root: ROOT, listProcesses, readers: { claude: claudeUsage,
    ollama: async () => ({ ok: assistant.activo() && !!(await assistant.status()).ok }), fast: async () => aiProviders.keys.status() } });
async function pdfText(bytes) {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
}
const staticDir = existsSync(join(ROOT, 'dist', 'index.html')) ? join(ROOT, 'dist') : null;
if (!staticDir) { console.warn('No está la página compilada: corre "npm run build" primero.'); }
// Entretenimiento: los servicios se configuran con npm run secreto; sin configurar, la pantalla explica qué falta.
const guard = env.MEDIA_DOWNLOADS && env.MEDIA_LIBRARY && env.MEDIA_QUARANTINE
    ? createMediaGuard({ downloadsDir: env.MEDIA_DOWNLOADS, libraryDir: env.MEDIA_LIBRARY, quarantineDir: env.MEDIA_QUARANTINE }) : null;
// Avisos por perfil (cada quien elige si los recibe y de qué temas) y vigilancia cada 5 minutos.
const notifier = createNotifier({ store, secret: env.APP_SECRET });
const reminders = createReminders({ db: store.db });
const monitors = createMonitors({ store, notifier, reminders, media, backups, aiTeam });
const red = createRedMonitor({ store, notifier });
const redEquipos = createRedEquipos({ store, notifier });
// Llegada a casa por el Wi-Fi (sin Atajos): envía los recordatorios «cuando llegue a casa» del perfil.
const llegadas = createLlegadas({ store, onLlegada: perfil => assistant.recordatorios?.llegada(perfil) });
const sistema = createSistema({ monitors, onPower: red.power, store });
assistant.usar({ red, sistema, notifier, redEquipos, monitors, reminders });
// Recordatorios y alarmas pedidos en el chat: se revisan cada 30 s (server/asistente/agenda.mjs).
const revisarSemana = avisoSemanal({store,notifier,aprendizaje:assistant.motor.aprendizaje});
setInterval(() => {
    void assistant.recordatorios?.revisar().catch(() => console.error('No se pudieron revisar los recordatorios del chat.'));
    void revisarSemana().catch(() => console.error('No se pudo enviar el reporte semanal.'));
}, 30e3).unref();
const clean = name => String(name || '').replace(/[._]+/g, ' ').replace(/\s(19|20)\d\d\b.*$/, '').trim().slice(0, 80);
const gate = createMediaGate({ media, guard, store, spaceOk: monitors.spaceOk, onEvent: e => {
    if (e.state === 'importado') void notifier.notify('descargas', { title: 'Lista para ver', body: clean(e.title) + ' ya está en la biblioteca.', tag: 'importado-' + e.title, url: '/#entretenimiento' }).catch(() => console.error('No se pudo enviar el aviso de descarga.'));
    else void notifier.notify('seguridad', { title: 'Descarga rechazada', body: clean(e.title) + ': ' + String(e.reason || '').slice(0, 120), tag: 'rechazado-' + e.title, urgent: true, url: '/#administrador' }).catch(() => console.error('No se pudo enviar el aviso de descarga.'));
} });
const briefing = createBriefing({ store, reminders, alexa, gate, media });
const gatedMedia = { ...media, gate, qbittorrent: { ...media.qbittorrent, resume: gate.resume } };
// Reiniciar desde el teléfono (Estado › Servidor): el código del servidor solo se aplica al reiniciar el programa.
const startedAt = Date.now();
// «Casita - Vigilante» (tarea cada 5 min) la levanta si se cayó; arrancar-oculto.vbs avisa con CASITA_ARRANQUE.
const recuperado = env.CASITA_ARRANQUE === 'vigilante' ? startedAt : null;
const reinicio = {
    recuperado: () => recuperado,
    // hay cambios sin aplicar si algún archivo del servidor es más nuevo que este arranque
    pendiente() {
        const files = [...['server', 'server/asistente'].flatMap(d => readdirSync(join(ROOT, d)).filter(f => f.endsWith('.mjs')).map(f => join(ROOT, d, f))), join(ROOT, 'package.json')];
        return files.some(f => { try { return statSync(f).mtimeMs > startedAt; } catch { return false; } });
    },
    // Un proceso aparte espera unos segundos a que se libere el puerto y abre la app oculta, como al encender la PC.
    // `ping` hace de pausa: `timeout` no funciona sin consola.
    reiniciar() {
        console.log('Reinicio pedido desde la app');
        // ruta relativa y sin comillas: Node escapa las comillas internas con \" y cmd no lo entiende
        spawn('cmd.exe', ['/d', '/c', 'ping -n 5 127.0.0.1 >nul & wscript.exe scripts\\arrancar-oculto.vbs'],
            { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
        setTimeout(() => process.exit(0), 500);
    },
};
const voz = createVoz({ store, sistema, dir: env.VOZ_DIR });
const app = createApp({ voz, store, ai, assistant, aiProviders, aiTeam, devices, media: gatedMedia,
    guard: guard && { ...guard, sweep: gate.sweep, status: gate.status }, spotify, backups, alexa, gmail, pdfText, env, staticDir,
    notifier, reminders, briefing, monitors, sistema, red, redEquipos, llegadas, reinicio });
process.once('exit', app.cerrarVoz);
for (const señal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(señal, () => process.exit(0));

function runAutomaticCharges() {
    try { store.syncDueIncomes(); }
    catch { console.error('Falló el registro de ingresos. Se reintentará en una hora.'); }
    try {
        const { count } = store.chargeDueAutomatically();
        if (count) { console.log(`Cobro automático: ${count} ${count === 1 ? 'pago' : 'pagos'}`); }
    } catch {
        console.error('Falló el cobro automático. Se reintentará en una hora.');
    }
}

const port = Number(env.PORT || 4300), host = env.HOST || '127.0.0.1';
createServer((req, res) => {
    app.handle(req, res).catch(e => {
        console.error(describirRechazo(e));
        if (res.headersSent) return res.destroy();
        res.writeHead(500, { 'Content-Type':'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error:'No se pudo completar la solicitud.' }));
    });
})
    .once('close', app.cerrarVoz)
    // si el vigilante y el arranque de Windows coinciden, la segunda copia se cierra sin ruido
    .on('error', e => {
        if (e.code !== 'EADDRINUSE') throw e;
        console.log(`Ya hay una Casita en el puerto ${port}; esta copia se cierra.`);
        process.exit(0);
    })
    .listen(port, host, () => {
        if (recuperado) console.log('Casita se había apagado y el vigilante la volvió a abrir.');
        try { app.interrumpirInvestigaciones(); } catch { console.error('No se pudieron cerrar las investigaciones pendientes.'); }
        gate.start();
        monitors.start();
        sistema.start();
        voz.prepararAlArrancar();
        void app.prepararEquipos();
        red.start();
        redEquipos.start();
        llegadas.start();
        briefing.start();
        backups.start();
        void alexa.boot();
        console.log(`Casita Hub en http://${host}:${port} · IA: ${ai.name} · datos en ${DATA}`);
        runAutomaticCharges();
        setInterval(runAutomaticCharges, 60 * 60e3).unref();
        // el texto completo de los correos que no se pudieron leer se borra a los 60 días (y al confirmar el gasto)
        const purgeRaw = () => { try { store.purgeReceiptRaw({ olderThanDays: 60 }); } catch { console.error('No se pudo limpiar el texto de correos viejos.'); } };
        purgeRaw();
        setInterval(purgeRaw, 24 * 60 * 60e3).unref();
    });

// Gmail every SYNC_MINUTES (first run a minute after start)
const every = Number(env.SYNC_MINUTES ?? 30);
if (every > 0) {
    const tick = () => { if (app.gmailConfigured()) { app.syncGmail().then(r => console.log(`gmail: ${r.read} leídos, ${r.added} nuevos`)).catch(e => console.error(`gmail: ${e.message}`)); } };
    setTimeout(tick, 60e3);
    setInterval(tick, every * 60e3);
}
