// npm run check: revisa paso por paso que Mis Finanzas esté bien instalada en esta PC y dice cómo arreglar lo que falte.
// Solo lee: no cambia nada. Sale con código 1 si falta algo necesario.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexStatus } from '../server/codex.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
let bad = 0;
const ok = (msg) => console.log(`  OK     ${msg}`);
const fail = (msg, fix) => { bad++; console.log(`  FALTA  ${msg}\n         → ${fix}`); };
const warn = (msg, fix) => console.log(`  AVISO  ${msg}\n         → ${fix}`);

console.log('Mis Finanzas: revisión de la instalación\n');

const [maj, min] = process.versions.node.split('.').map(Number);
if (maj > 22 || (maj === 22 && min >= 13)) { ok(`Node.js ${process.versions.node}`); }
else { fail(`Node.js ${process.versions.node} es muy viejo`, 'instala la versión LTS de https://nodejs.org y abre una terminal nueva'); }

if (existsSync(join(ROOT, 'node_modules')) && existsSync(join(ROOT, 'dist', 'index.html'))) { ok('Dependencias instaladas y página compilada'); }
else { fail('Falta instalar o compilar', 'npm run setup'); }

if (!existsSync(join(ROOT, '.env'))) { fail('No hay archivo .env', 'npm run setup'); }
else if (!env.APP_SECRET || env.APP_SECRET.length < 20) { fail('APP_SECRET vacía o muy corta en .env', 'npm run setup (la completa sola)'); }
else { ok('.env con APP_SECRET'); }

const provider = String(env.AI_PROVIDER || 'codex').toLowerCase();
if (provider === 'none') { warn('Sin IA (AI_PROVIDER=none)', 'los recibos que las reglas no reconocen llegan como borrador para completar a mano'); }
else if (provider !== 'codex') { fail(`AI_PROVIDER=${provider} no existe`, 'en .env pon AI_PROVIDER=codex (o none)'); }
else {
    const s = await codexStatus();
    if (!s.installed) { fail('Codex no está instalado', 'npm i -g @openai/codex  y después  codex login'); }
    else if (!s.signedIn) { fail('Codex no tiene sesión iniciada', 'codex login  (con tu cuenta de ChatGPT)'); }
    else { ok(`Codex con sesión: ${s.detail}`); }
}

const port = Number(env.PORT || 4300), host = env.HOST || '127.0.0.1';
if (host !== '127.0.0.1' && host !== 'localhost') { warn(`HOST=${host}: otras máquinas de tu red pueden ver la página de entrada`, 'en .env deja HOST=127.0.0.1 salvo que sepas por qué lo cambias'); }
let up = false;
try { up = (await fetch(`http://127.0.0.1:${port}/api/auth/state`, { signal: AbortSignal.timeout(4000) })).ok; } catch { /* off */ }
if (up) { ok(`La app está corriendo: http://127.0.0.1:${port}`); }
else { warn('La app no está corriendo ahora', 'doble clic en iniciar.cmd, o npm start'); }

const db = join(resolve(env.DATA_DIR || join(ROOT, 'data')), 'finanzas.db');
if (!existsSync(db)) { warn('Todavía no hay datos', `arráncala y abre http://127.0.0.1:${port} para crear tu usuario`); }
else {
    try {
        const { DatabaseSync } = await import('node:sqlite');
        const d = new DatabaseSync(db, { readOnly: true });
        const get = (k) => { const r = d.prepare('SELECT value FROM setting WHERE key = ?').get(k); return r ? JSON.parse(r.value) : null; };
        if (get('account')) { ok('Usuario creado'); } else { warn('Falta crear tu usuario', `abre http://127.0.0.1:${port}`); }
        const g = get('gmail');
        if (g?.user && g.password) { ok(`Gmail conectado (${g.user})`); }
        else { warn('Gmail no está conectado', 'en la app: Ajustes › Gmail, con una contraseña de aplicación de https://myaccount.google.com/apppasswords'); }
        d.close();
    } catch (e) { warn(`No pude leer ${db}: ${e.message}`, 'si la app está corriendo, revisa desde la página'); }
}

const startup = env.APPDATA && join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Mis Finanzas.cmd');
if (startup && existsSync(startup)) { ok('Arranca sola con Windows'); }
else if (process.platform === 'win32') { warn('No arranca sola con Windows', 'npm run autostart'); }

console.log(bad ? `\n${bad} cosa(s) por arreglar.` : '\nTodo lo necesario está listo.');
process.exit(bad ? 1 : 0);
