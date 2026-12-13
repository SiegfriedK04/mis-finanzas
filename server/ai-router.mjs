// Enrutador del asistente de Casita Hub.
// Decide con reglas fijas (nunca con la IA) a qué proveedor va cada pregunta:
//   local → reglas de la app y Ollama en esta PC; pueden usar datos de la casa.
//   cli   → Claude Code o Codex con la suscripción de Gabriel; reciben datos de la casa para análisis profundos.
//   fast  → Groq u OpenRouter (de respaldo); NUNCA reciben datos de la app ni historial privado.
// Guarda la conversación por perfil (para retomar si se interrumpe) y un registro de llamadas sin contenido para reportes.

export const ROUTES = {
    local: { es: 'Privado · local', en: 'Private · local' },
    cli: { es: 'Nube · Claude/Codex', en: 'Cloud · Claude/Codex' },
    fast: { es: 'Rápido · sin datos de la app', en: 'Fast · no app data' },
};
const MODES = ['auto', 'fast', 'deep'];
const RULE_MODELS = ['Acción local', 'Consulta local'];
const HISTORY_TURNS = 8, KEEP = 200;
const clean = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const short = (value, size) => String(value ?? '').slice(0, size);

// Palabras que delatan que la pregunta trata de la casa, sus finanzas o sus equipos.
const PRIVATE_WORDS = [
    'mi', 'mis', 'mio', 'mia', 'nuestro', 'nuestra', 'nuestros', 'nuestras', 'nosotros', 'tengo', 'tenemos', 'debo', 'debemos',
    'gaste', 'gastamos', 'gasto', 'gastos', 'pago', 'pagos', 'pague', 'pagamos', 'presupuesto', 'saldo', 'disponible', 'ingreso', 'ingresos',
    'salario', 'sueldo', 'quincena', 'deposito', 'cuenta', 'cuentas', 'banco', 'tarjeta', 'deuda', 'prestamo', 'factura', 'recibo', 'recibos',
    'agenda', 'cita', 'evento', 'tarea', 'tareas', 'proyecto', 'proyectos', 'meta', 'metas', 'compra', 'compras', 'lista', 'casa', 'hogar',
    'tv', 'tele', 'television', 'aire', 'aires', 'dispositivo', 'dispositivos', 'red', 'wifi', 'router', 'dns', 'adguard', 'tailscale', 'gmail', 'correo',
    'contrasena', 'clave', 'token', 'secreto', 'direccion', 'telefono', 'cedula',
    'my', 'mine', 'our', 'ours', 'we', 'us', 'spent', 'spend', 'expense', 'expenses', 'payment', 'payments', 'bill', 'bills', 'budget', 'balance',
    'income', 'salary', 'paycheck', 'account', 'bank', 'card', 'debt', 'loan', 'receipt', 'calendar', 'appointment', 'task', 'tasks', 'project',
    'goal', 'goals', 'shopping', 'house', 'home', 'device', 'devices', 'network', 'password', 'key', 'secret', 'address', 'phone',
];

// true solo si el texto puede salir a un modelo rápido externo sin exponer nada de la casa.
export function isPublicSafe(text, sensitive = []) {
    const value = clean(text);
    if (!value.trim()) return false;
    if (/[$€£]|\bb\/\.|\busd\b|\bdolar|\bdollar|\bbalboa/.test(value)) return false;           // montos
    if (/\d{2,}/.test(value)) return false;                                                   // cifras, fechas, números de cuenta
    if (/@|https?:|www\.|\b\d{1,3}(\.\d{1,3}){3}\b/.test(value)) return false;               // correos, enlaces, IP
    const words = new Set(value.split(/[^a-z0-9]+/).filter(Boolean));
    if (PRIVATE_WORDS.some(word => words.has(word))) return false;
    return !sensitive.map(clean).filter(term => term.length >= 3).some(term => value.includes(term));
}

// Rápido elegido a mano: la pregunta sale tal como se escribió, salvo que dependa de datos guardados en la app
// (que el modelo externo no tiene ni debe tener) o mencione claves. Antes de salir se quitan nombres, números largos,
// correos, enlaces e IP (redactForFast).
const NEEDS_APP_DATA = /\b(gaste|gastamos|gastado|gastando|mis gastos|nuestros gastos|cuanto llevo|cuanto me queda|cuanto nos queda|mi saldo|nuestro saldo|mi presupuesto|nuestro presupuesto|el presupuesto del mes|presupuesto de este mes|mis pagos|nuestros pagos|pagos fijos|proximos pagos|mis facturas|mis ingresos|mi quincena|mi agenda|mis citas|mis eventos|mis tareas|mis proyectos|mis metas|mi lista|mis listas|lista de compras|mis dispositivos|la tele|el aire|el wifi|el router|la red|how much did (i|we) spend|my budget|my balance|my bills|my tasks|my calendar)\b/;
const SECRET_WORDS = /\b(contrasena|clave|token|secreto|password|pin|cvv)\b/;
// Estilo de respuesta para la ruta rápida: cuánto detalle y si necesita datos actuales de la web.
const BRIEF = /\b(convierte|convertir|conversion|cuanto es|cuantos? (son|es)|equivale|a cuanto|tipo de cambio|cambio de|define|definicion|que significa|cuanto mide|cuanto pesa|que hora|how much is|convert)\b/;
const DETAILED = /\b(viaje|viajar|viajamos|vacaciones|fin de semana|luna de miel|itinerario|presupuesto|planifica|planificar|plan para|organiza|recomienda|recomiendas|recomendaciones|opciones|compara|comparar|vale la pena|ideas|trip|itinerary|recommend|compare)\b/;
const CURRENT = /\b(precio|precios|cuesta|cuestan|costo|costos|tarifa|tarifas|vuelo|vuelos|aerolinea|boleto|boletos|pasaje|hotel|hoteles|hospedaje|hostal|airbnb|restaurante|restaurantes|donde comer|tipo de cambio|convierte|convertir|pesos|euros|dolares|bitcoin|clima|horario|horarios|abierto|hoy|actual|actualmente|noticias|price|flight|flights|exchange rate|weather)\b/;
export function styleOf(text) {
    const value = clean(text);
    const brief = BRIEF.test(value);
    const detailed = !brief && DETAILED.test(value);
    return { detail: brief ? 'brief' : detailed ? 'detailed' : 'normal', web: CURRENT.test(value) || detailed };   // un plan necesita precios actuales
}

export function needsAppData(text) { return NEEDS_APP_DATA.test(clean(text)); }
export function redactForFast(text, names = []) {
    let value = String(text || '')
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[correo]')
        .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, '[enlace]')
        .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '[IP]')
        .replace(/\d[\d -]{5,}\d/g, match => match.replace(/\D/g, '').length >= 7 ? '[número]' : match);
    for (const name of [...new Set(names.map(n => String(n || '').trim()).filter(n => n.length >= 3))].sort((a, b) => b.length - a.length)) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        value = value.replace(new RegExp(`(?<![\\p{L}])${escaped}(?![\\p{L}])`, 'giu'), '[persona]');
    }
    return value;
}

function wantsDeep(text) {
    return /\b(analiza|analizar|analisis|explica|por que|compara|comparar|planifica|plan|estrategia|proyecta|proyeccion|resumen|resume|analyze|analysis|explain|why|compare|strategy|forecast|summary|summarize)\b/
        .test(clean(text));
}

export function createAiRouter({ store, assistant = null, providers = {}, now = Date.now }) {
    const { db } = store;
    db.exec(`
        CREATE TABLE IF NOT EXISTS ai_message (id INTEGER PRIMARY KEY, profile TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
            meta TEXT, route TEXT, status TEXT NOT NULL DEFAULT 'ok', created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS ai_message_profile ON ai_message(profile, id);
        CREATE TABLE IF NOT EXISTS ai_call (id INTEGER PRIMARY KEY, stamp INTEGER NOT NULL, profile TEXT NOT NULL, module TEXT NOT NULL, task TEXT NOT NULL,
            provider TEXT NOT NULL, route TEXT NOT NULL, private INTEGER NOT NULL, ms INTEGER NOT NULL, ok INTEGER NOT NULL, error TEXT);
        CREATE INDEX IF NOT EXISTS ai_call_stamp ON ai_call(stamp);
    `);
    const fast = () => (providers.fast || []).find(item => item.available?.() !== false) || null;
    const cli = () => (providers.cli || []).find(item => item.available?.() !== false) || null;

    // Trae una vez el historial que guardaba la versión anterior en ajustes, sin borrarlo.
    function migrate(profile) {
        if (db.prepare('SELECT 1 FROM ai_message WHERE profile=? LIMIT 1').get(profile)) return;
        const key = 'chat:' + profile, done = key + ':migrated';
        if (store.getSetting(done)) return;
        const old = store.getSetting(key, []);
        const insert = db.prepare('INSERT INTO ai_message(profile,role,text,meta,route,status,created) VALUES(?,?,?,?,?,?,?)');
        for (const item of Array.isArray(old) ? old : []) {
            if (item?.role === 'user') insert.run(profile, 'user', short(item.text, 2000), null, null, 'ok', now());
            else if (item?.role === 'assistant') insert.run(profile, 'assistant', short(item.answer, 4000), JSON.stringify({ month: item.month || null }), 'local', 'ok', now());
        }
        store.setSetting(done, true);
    }

    function save(profile, role, text, { meta = null, route = null, status = 'ok' } = {}) {
        const id = Number(db.prepare('INSERT INTO ai_message(profile,role,text,meta,route,status,created) VALUES(?,?,?,?,?,?,?)')
            .run(profile, role, text, meta && JSON.stringify(meta), route, status, now()).lastInsertRowid);
        db.prepare('DELETE FROM ai_message WHERE profile=? AND id <= (SELECT MAX(id)-? FROM ai_message WHERE profile=?)').run(profile, KEEP, profile);
        return id;
    }

    function log({ profile, module, task, provider, route, ms, ok, error = null }) {
        db.prepare('INSERT INTO ai_call(stamp,profile,module,task,provider,route,private,ms,ok,error) VALUES(?,?,?,?,?,?,?,?,?,?)')
            .run(now(), profile, short(module, 40), short(task, 40), short(provider, 60), route, route === 'fast' ? 0 : 1, Math.round(ms), ok ? 1 : 0, error && short(error, 120));
    }

    function history(profile, limit = 40) {
        migrate(profile);
        const rows = db.prepare('SELECT * FROM (SELECT * FROM ai_message WHERE profile=? ORDER BY id DESC LIMIT ?) ORDER BY id').all(profile, limit);
        return rows.map(row => {
            if (row.role === 'user') return { role: 'user', text: row.text, status: row.status };
            const meta = row.meta ? JSON.parse(row.meta) : {};
            return { role: 'assistant', answer: row.text, evidence: meta.evidence || [], recommendations: meta.recommendations || [], caveat: meta.caveat || null,
                model: meta.model || 'Historial', provider: meta.provider || null, month: meta.month || null, route: row.route, status: row.status };
        });
    }

    function clear(profile) {
        db.prepare('DELETE FROM ai_message WHERE profile=?').run(profile);
        store.setSetting('chat:' + profile, []);
    }

    // Turnos previos para el modelo: los externos solo ven turnos que ya fueron externos.
    function turns(profile, route, names) {
        const rows = db.prepare('SELECT role,text,route FROM ai_message WHERE profile=? AND status!=\'pending\' ORDER BY id DESC LIMIT ?').all(profile, HISTORY_TURNS * 2);
        const allowed = route === 'fast' ? rows.filter((row, i) => row.route === 'fast' || (row.role === 'user' && rows[i - 1]?.route === 'fast')) : rows;
        return allowed.reverse().map(row => ({ role: row.role === 'user' ? 'user' : 'assistant',
            content: short(route === 'fast' ? redactForFast(row.text, names) : row.text, 600) }));
    }

    function peopleNames() {
        const names = ['Gabriel', 'Stephany'];
        for (const profile of ['owner', 'member']) {
            const prefs = store.getSetting('profile:' + profile, {});
            names.push(prefs?.name, prefs?.callMe);
        }
        for (const person of store.people()) names.push(person.name);
        const extra = store.getSetting('ai:privateNames', []);
        if (Array.isArray(extra)) {
            names.push(...extra.filter(n => typeof n === 'string').map(n => n.trim())
                .filter(n => n.length >= 2 && n.length <= 32).slice(0, 30));
        }
        return names.filter(name => typeof name === 'string').flatMap(name => [name, ...name.split(/\s+/)]);
    }

    function sensitiveTerms() {
        const names = [];
        const add = list => { try { for (const item of list()) names.push(item.name); } catch { /* sin datos */ } };
        add(store.categories); add(store.recurring); add(() => store.projects?.() || []); add(store.lists);
        return names.filter(Boolean);
    }

    // Plan de ruta, sin llamar a nadie. Expuesto para pruebas y para mostrarlo en la interfaz.
    function plan({ question, mode = 'auto', task = 'chat', extra = [] }, names = peopleNames()) {
        const chosen = MODES.includes(mode) ? mode : 'auto';
        const safe = isPublicSafe(question, [...sensitiveTerms(), ...names, ...extra]);
        if (task !== 'chat' || chosen === 'deep' || (chosen === 'auto' && wantsDeep(question) && !safe)) {
            return cli() ? { route: 'cli', reason: 'deep' } : { route: 'local', reason: 'deep-unavailable' };
        }
        if (chosen === 'fast') {
            if (needsAppData(question) || SECRET_WORDS.test(clean(question))) return { route: 'local', reason: 'kept-private' };
            return fast() ? { route: 'fast', reason: 'chosen' } : { route: 'local', reason: 'fast-unavailable' };
        }
        if (safe && chosen === 'auto' && fast()) return { route: 'fast', reason: 'public' };
        return { route: 'local', reason: chosen === 'fast' && !safe ? 'kept-private' : 'private' };
    }

    const NOTES = {
        'kept-private': { es: 'La pregunta necesita datos guardados en la app o menciona claves, así que se respondió en esta PC y no salió por un modelo externo.',
            en: 'The question needs data saved in the app or mentions passwords, so it was answered on this PC instead of an external model.' },
        'fast-unavailable': { es: 'No hay modelos rápidos configurados; respondió el modelo local.', en: 'No fast models are configured; the local model answered.' },
        'deep-unavailable': { es: 'El modo profundo no está disponible todavía; respondió el modelo local.',
            en: 'Deep mode is not available yet; the local model answered.' },
    };

    async function ask({ profile, question, month, mode = 'auto', module = 'asistente', task = 'chat', lang = 'es', callMe = '', personId = null, directExpenses = false, signal } = {}) {
        if (!assistant) throw new Error('Asistente no disponible');
        const text = String(question || '').trim().slice(0, 800);
        if (text.length < 3) throw new Error(lang === 'en' ? 'Type a question for the assistant' : 'Escribe una pregunta para el asistente');
        migrate(profile);
        const userId = save(profile, 'user', text, { status: 'pending' });
        const started = now();
        let route = 'local', provider = assistant.name || 'Ollama local', reply, note = null;
        try {
            const rule = await assistant.local?.({ question: text, month, personId, direct: directExpenses });
            if (rule) {
                provider = 'Reglas locales';
                reply = rule;
            } else {
                const names = [...peopleNames(), callMe];
                const decision = plan({ question: text, mode, task }, names);
                route = decision.route; note = NOTES[decision.reason]?.[lang] || null;
                const history = turns(profile, route, names);
                const options = { question: text, month, lang, callMe, signal, history };
                if (route === 'fast') {
                    const target = fast(); provider = target.name;
                    // solo la pregunta, el idioma y turnos que ya eran externos: sin mes, nombre ni datos de la app
                    // el estilo mira también la pregunta anterior: "¿y para 4 días?" sigue siendo un plan de viaje
                    const lastUser = history.findLast(turn => turn.role === 'user')?.content || '';
                    const style = styleOf(text), before = styleOf(lastUser);
                    if (style.detail === 'normal' && before.detail === 'detailed') style.detail = 'detailed';
                    style.web ||= before.web && style.detail === 'detailed';
                    reply = await target.ask({ question: redactForFast(text, names), lang, signal, style, history });
                } else if (route === 'cli') {
                    const target = cli(); provider = target.name;
                    reply = await target.ask(options);
                } else {
                    reply = await assistant.ask({ ...options, skipRules: !!assistant.local });
                    if (RULE_MODELS.includes(reply?.model)) provider = 'Reglas locales';
                }
            }
            const answer = { evidence: [], recommendations: [], caveat: null, ...reply, month };
            if (note) answer.caveat = answer.caveat ? `${answer.caveat} ${note}` : note;
            answer.route = route; answer.routeLabel = ROUTES[route][lang] || ROUTES[route].es; answer.provider = provider;
            const status = signal?.aborted ? 'interrupted' : 'ok';
            db.prepare('UPDATE ai_message SET status=\'ok\' WHERE id=?').run(userId);
            save(profile, 'assistant', short(answer.answer, 4000), { route, status,
                meta: { evidence: answer.evidence.slice(0, 6), recommendations: answer.recommendations.slice(0, 3), caveat: answer.caveat, model: answer.model, provider, month } });
            log({ profile, module, task, provider, route, ms: now() - started, ok: true });
            return answer;
        } catch (error) {
            const interrupted = signal?.aborted || error.code === 'interrupted';
            db.prepare('UPDATE ai_message SET status=? WHERE id=?').run(interrupted ? 'interrupted' : 'ok', userId);
            if (interrupted) save(profile, 'assistant', lang === 'en' ? '(Answer interrupted)' : '(Respuesta interrumpida)', { route, status: 'interrupted', meta: { provider, month } });
            log({ profile, module, task, provider, route, ms: now() - started, ok: false, error: interrupted ? 'interrupted' : error.message });
            throw error;
        }
    }

    // Reporte agregado, sin contenido: cuántas llamadas por módulo, tarea y proveedor.
    function usage({ profile = null, days = 30 } = {}) {
        const since = now() - Math.max(1, Math.min(365, Number(days) || 30)) * 86400000;
        const where = 'stamp>=?' + (profile ? ' AND profile=?' : ''), args = profile ? [since, profile] : [since];
        const totals = db.prepare(`SELECT COUNT(*) calls, COALESCE(SUM(private),0) private, COALESCE(SUM(1-private),0) external,
            COALESCE(SUM(1-ok),0) failed FROM ai_call WHERE ${where}`).get(...args);
        const rows = db.prepare(`SELECT module, task, provider, route, COUNT(*) calls, SUM(private) private, SUM(1-private) external,
            SUM(1-ok) failed, CAST(AVG(ms) AS INTEGER) avg_ms FROM ai_call WHERE ${where} GROUP BY module, task, provider, route ORDER BY calls DESC`).all(...args);
        return { since, days: Number(days) || 30, totals, rows: rows.map(row => ({ ...row, label: ROUTES[row.route]?.es || row.route })) };
    }

    // Resúmenes y "Analizar con IA": no entran al chat. Van por la suscripción si está disponible; si no, a Ollama local.
    async function generate({ profile, task, module, instructions, context, signal, callMe = '' }) {
        if (!assistant && !cli()) throw new Error('Asistente no disponible');
        const target = cli(), route = target ? 'cli' : 'local', provider = target ? target.name : assistant.name || 'Ollama local';
        const started = now(), input = { question: instructions, context, history: [], lang: 'es', callMe, signal };
        try {
            const reply = target ? await target.ask(input) : await assistant.ask({ ...input, skipRules: true });
            log({ profile, module, task, provider, route, ms: now() - started, ok: true });
            return { evidence: [], recommendations: [], caveat: null, ...reply, route, routeLabel: ROUTES[route].es, provider, created: now() };
        } catch (error) {
            const interrupted = signal?.aborted || error.code === 'interrupted';
            log({ profile, module, task, provider, route, ms: now() - started, ok: false, error: interrupted ? 'interrupted' : error.message });
            throw error;
        }
    }

    function routes() {
        return { local: { ready: !!assistant, name: assistant?.name || null }, cli: cli()?.name || null, fast: fast()?.name || null };
    }

    return { ask, generate, plan, history, clear, usage, routes, log };
}
