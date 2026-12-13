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
import { createApp } from './api.mjs';
import { createOllamaAssistant } from './ollama-assistant.mjs';
import { createThinQ } from './thinq.mjs';
import { createAiProviders } from './ai-providers.mjs';
import { createMediaServices } from './media-services.mjs';
import { createMediaGate } from './media-gate.mjs';
import { createMediaGuard } from './media-guard.mjs';
import { createSpotify } from './spotify.mjs';
import { createAiTeam } from './ai-team.mjs';
import { createNotifier } from './notify.mjs';
import { createReminders } from './reminders.mjs';
import { createBriefing } from './briefing.mjs';
import { createMonitors } from './monitors.mjs';
import { createSistema } from './sistema.mjs';
import { createRedMonitor } from './red-monitor.mjs';
import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const DATA = resolve(env.DATA_DIR || join(ROOT, 'data'));
mkdirSync(DATA, { recursive: true });
const store = openStore(join(DATA, 'finanzas.db'));
const backups = createBackups({ dbFile: join(DATA, 'finanzas.db'), secret: env.APP_SECRET, mirror: () => store.getSetting('backups:mirror', null) });
const ai = aiProvider(env);
const devices = createThinQ({ store, secret: env.APP_SECRET });
async function autoTick(){
    try { await devices.autoLaunchTick(); } catch { /* retry on the next observation */ }
    setTimeout(autoTick,devices.waitingForTv()?350:1500).unref();
}
setTimeout(autoTick,1500).unref();

const media = createMediaServices({ env });
const spotify = createSpotify({ store, secret: env.APP_SECRET, env });
const alexa = createAlexa({ store, secret: env.APP_SECRET, env });
const assistant = createOllamaAssistant({ store, env, devices, spotify, alexa, media });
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
    ollama: async () => ({ ok: !!(await assistant.status()).ok }), fast: async () => aiProviders.keys.status() } });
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
const sistema = createSistema({ monitors, onPower: red.power });
const clean = name => String(name || '').replace(/[._]+/g, ' ').replace(/\s(19|20)\d\d\b.*$/, '').trim().slice(0, 80);
const gate = createMediaGate({ media, guard, store, spaceOk: monitors.spaceOk, onEvent: e => {
    if (e.state === 'importado') void notifier.notify('descargas', { title: 'Lista para ver', body: clean(e.title) + ' ya está en la biblioteca.', tag: 'importado-' + e.title, url: '/#entretenimiento' });
    else void notifier.notify('seguridad', { title: 'Descarga rechazada', body: clean(e.title) + ': ' + String(e.reason || '').slice(0, 120), tag: 'rechazado-' + e.title, urgent: true, url: '/#administrador' });
} });
const briefing = createBriefing({ store, reminders, alexa, gate, media });
const gatedMedia = { ...media, gate, qbittorrent: { ...media.qbittorrent, resume: gate.resume } };
// Reiniciar desde el teléfono (Estado › Servidor): el código del servidor solo se aplica al reiniciar el programa.
const startedAt = Date.now();
const reinicio = {
    // hay cambios sin aplicar si algún archivo del servidor es más nuevo que este arranque
    pendiente() {
        const files = [...readdirSync(join(ROOT, 'server')).filter(f => f.endsWith('.mjs')).map(f => join(ROOT, 'server', f)), join(ROOT, 'package.json')];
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
const app = createApp({ store, ai, assistant, aiProviders, aiTeam, devices, media: gatedMedia,
    guard: guard && { ...guard, sweep: gate.sweep, status: gate.status }, spotify, backups, alexa, gmail, pdfText, env, staticDir,
    notifier, reminders, briefing, monitors, sistema, red, reinicio });

function runAutomaticCharges() {
    try {
        const { count } = store.chargeDueAutomatically();
        if (count) { console.log(`Cobro automático: ${count} ${count === 1 ? 'pago' : 'pagos'}`); }
    } catch {
        console.error('Falló el cobro automático. Se reintentará en una hora.');
    }
}

const port = Number(env.PORT || 4300), host = env.HOST || '127.0.0.1';
createServer((req, res) => { app.handle(req, res).catch(e => { console.error(e); try { res.writeHead(500); res.end(); } catch { /* sent */ } }); })
    .listen(port, host, () => {
        gate.start();
        monitors.start();
        sistema.start();
        red.start();
        briefing.start();
        backups.start();
        alexa.boot();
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
