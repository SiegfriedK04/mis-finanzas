// Mis Finanzas: arranca el servidor. Las variables van en .env (npm run setup lo crea; ver .env.example):
//   APP_SECRET=…            cifra la contraseña de aplicación de Gmail guardada
//   AI_PROVIDER=codex|none  (ver server/ai.mjs)
//   PORT=4300  HOST=127.0.0.1 (solo esta PC)  DATA_DIR=./data
//   SYNC_MINUTES=30         cada cuánto revisa Gmail (0 = solo a mano)
//   COOKIE_SECURE=1, ALLOWED_ORIGINS=https://…   solo si algún día se abre por https detrás de un proxy
import { createServer } from 'node:http';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './db.mjs';
import { aiProvider } from './ai.mjs';
import * as gmail from './gmail.mjs';
import { createApp } from './api.mjs';
import { createOllamaAssistant } from './ollama-assistant.mjs';
import { createThinQ } from './thinq.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const DATA = resolve(env.DATA_DIR || join(ROOT, 'data'));
mkdirSync(DATA, { recursive: true });
const store = openStore(join(DATA, 'finanzas.db'));
const ai = aiProvider(env);
const devices = createThinQ({ store, secret: env.APP_SECRET });
async function autoTick(){
    try { await devices.autoLaunchTick(); } catch { /* retry on the next observation */ }
    setTimeout(autoTick,devices.waitingForTv()?350:1500).unref();
}
setTimeout(autoTick,1500).unref();

const assistant = createOllamaAssistant({ store, env, devices });
async function pdfText(bytes) {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
}
const staticDir = existsSync(join(ROOT, 'dist', 'index.html')) ? join(ROOT, 'dist') : null;
if (!staticDir) { console.warn('No está la página compilada: corre "npm run build" primero.'); }
const app = createApp({ store, ai, assistant, devices, gmail, pdfText, env, staticDir });

const port = Number(env.PORT || 4300), host = env.HOST || '127.0.0.1';
createServer((req, res) => { app.handle(req, res).catch(e => { console.error(e); try { res.writeHead(500); res.end(); } catch { /* sent */ } }); })
    .listen(port, host, () => console.log(`Casita Hub en http://${host}:${port} · IA: ${ai.name} · datos en ${DATA}`));

// Gmail every SYNC_MINUTES (first run a minute after start)
const every = Number(env.SYNC_MINUTES ?? 30);
if (every > 0) {
    const tick = () => { if (app.gmailConfigured()) { app.syncGmail().then(r => console.log(`gmail: ${r.read} leídos, ${r.added} nuevos`)).catch(e => console.error(`gmail: ${e.message}`)); } };
    setTimeout(tick, 60e3);
    setInterval(tick, every * 60e3);
}
