import {crearInterprete} from './asistente/interprete.mjs';
import { MODELO_BUSQUEDA } from './ai-providers.mjs';
import { crearInvestigador } from './asistente/investigar.mjs';
// Enrutador del asistente de Casita Hub.
// Decide con reglas fijas (nunca con la IA) a qué proveedor va cada pregunta:
//   local → reglas de la app y Ollama en esta PC; pueden usar datos de la casa.
//   cli   → Claude Code o Codex con la suscripción de Gabriel; reciben datos de la casa para análisis profundos.
//   fast  → Groq u OpenRouter (de respaldo); NUNCA reciben datos de la app ni historial privado.
// Guarda la conversación por perfil (para retomar si se interrumpe) y un registro de llamadas sin contenido para reportes.

import { ordenCasa, aclararOrden, necesitaContexto } from './asistente/contexto.mjs';
import { hechosGenerales } from './hechos.mjs';
import { verificar, numerosDe } from './asistente/voz.mjs';

export const ROUTES = {
    local: { es: 'Privado · local', en: 'Private · local' },
    cli: { es: 'Nube · Claude/Codex', en: 'Cloud · Claude/Codex' },
    fast: { es: 'Rápido · sin datos de la app', en: 'Fast · no app data' },
};
const MODES = ['auto', 'fast', 'deep'];
const RULE_MODELS = ['Acción local', 'Consulta local'];
const MOTOR_MODEL = 'Casita';   // motor propio (server/asistente): responde sin modelo, al instante
const HISTORY_TURNS = 8, KEEP = 200;
const clean = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const dominioCasa = texto => /\b(musica|cancion(?:es)?|colas?|listas?|spotify|alexa|echo|tele|television|televisor|tv|hdmi\d*|aires?|ventilador(?:es)?|equipos?|encender|enciende|prende|apagar|apaga|recordatorios?|alarmas?|compras?|agenda|dj)\b/.test(clean(texto));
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

export function createAiRouter({ store, assistant = null, providers = {}, now = Date.now, gpu = null, registroLento = console }) {
    const { db } = store;
    db.exec(`
        CREATE TABLE IF NOT EXISTS ai_message (id INTEGER PRIMARY KEY, profile TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
            meta TEXT, route TEXT, status TEXT NOT NULL DEFAULT 'ok', created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS ai_message_profile ON ai_message(profile, id);
        CREATE TABLE IF NOT EXISTS ai_feedback(messageId INTEGER PRIMARY KEY REFERENCES ai_message(id) ON DELETE CASCADE,
            profile TEXT NOT NULL, valor TEXT NOT NULL, esperaba TEXT, pregunta TEXT, fecha INTEGER NOT NULL);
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

    function log({ profile, module, task, provider, route, via, ms, ok, error = null }) {
        registroLento.log?.(`Asistente · ruta=${via} · ${Math.round(ms)} ms`);
        db.prepare('INSERT INTO ai_call(stamp,profile,module,task,provider,route,private,ms,ok,error) VALUES(?,?,?,?,?,?,?,?,?,?)')
            .run(now(), profile, short(module, 40), short(task, 40), short(provider, 60), route, route === 'fast' ? 0 : 1, Math.round(ms), ok ? 1 : 0, error && short(error, 120));
    }

    function feedback(profile, { messageId, valor, esperaba = '' }) {
        if (!Number.isSafeInteger(messageId) || !['bien','mal'].includes(valor) || typeof esperaba !== 'string' || esperaba.length > 300)
            throw Error('Opinión no válida');
        const fila = db.prepare("SELECT meta FROM ai_message WHERE profile=? AND id=? AND role='assistant'").get(profile,messageId);
        if (!fila) throw Error('Mensaje no disponible');
        const pregunta = JSON.parse(fila.meta || '{}').pregunta ??
            db.prepare("SELECT text FROM ai_message WHERE profile=? AND role='user' AND id<? ORDER BY id DESC LIMIT 1").get(profile,messageId)?.text;
        db.prepare('INSERT OR REPLACE INTO ai_feedback(messageId,profile,valor,esperaba,pregunta,fecha) VALUES(?,?,?,?,?,?)')
            .run(messageId,profile,valor,valor === 'mal' ? esperaba.trim() : '',pregunta || '',now());
        if (valor==='mal' && JSON.parse(fila.meta||'{}').interpretada) assistant?.motor?.aprendizaje?.olvidarIA(profile,pregunta);
        if (valor==='mal' && esperaba.trim()) assistant?.motor?.vocabulario?.proponer(profile,pregunta,'pulgar');
        return { ok: true };
    }

    function tarjetas({plan,choices,ficha,investigacion,resumenVoz,cancion}) {
        return {plan,choices,ficha,investigacion,resumenVoz,cancion};
    }
    const interpretar=providers.cli?.some(p=>p.interpretar)?crearInterprete({store,cli:providers.cli,log,now}):null;
    const conversacion=assistant?.motor?.conversacion;
    const investigaciones=crearInvestigador({store,now,conversacion,nombres:()=>[...peopleNames(),...Object.values(store.getSetting('equipos:alias',{})).flat()],
        consultar:providers.investigar,avisar:providers.avisar,
        publicar(profile,r) {
            r.messageId=save(profile,'assistant',r.answer,{route:'local',meta:{...tarjetas(r),soloLocal:true,model:'Casita'}});
        }
    });
    assistant?.motor?.alConfirmar?.((profile,answer)=>{
        const id=save(profile,'assistant',answer,{route:'local',meta:{soloLocal:true,model:'Casita'}});
        Promise.resolve(providers.avisar?.(profile,'Novedades de música',String(id))).catch(()=>{});
    });
    conversacion?.conectar?.(investigaciones);

    function history(profile, limit = 40) {
        migrate(profile);
        const rows = db.prepare('SELECT * FROM (SELECT m.*, f.valor feedback FROM ai_message m LEFT JOIN ai_feedback f ON f.messageId=m.id AND f.profile=m.profile WHERE m.profile=? ORDER BY id DESC LIMIT ?) ORDER BY id').all(profile, limit);
        return rows.map(row => {
            if (row.role === 'user') return { role: 'user', text: row.text, status: row.status };
            const meta = row.meta ? JSON.parse(row.meta) : {};
            if (meta.investigacion) meta.investigacion.estado=investigaciones.resultado(profile,meta.investigacion.id)?.estado||'error';
            return { role: 'assistant', id: row.id, feedback: row.feedback, answer: row.text, evidence: meta.evidence || [], recommendations: meta.recommendations || [], caveat: meta.caveat || null,
                ...tarjetas(meta), ...(meta.controles && { controles:meta.controles }), model: meta.model || 'Historial', provider: meta.provider || null, month: meta.month || null, route: row.route, status: row.status };
        });
    }

    function clear(profile) {
        if (assistant?.motor?.borrarContexto) assistant.motor.borrarContexto(profile);
        else assistant?.motor?.conversacion?.borrar(profile);
        db.prepare('DELETE FROM ai_message WHERE profile=?').run(profile);
        store.setSetting('chat:' + profile, []);
    }

    // Turnos previos para el modelo: los externos solo ven turnos que ya fueron externos.
    function turns(profile, route, names) {
        const rows = db.prepare('SELECT role,text,route,meta FROM ai_message WHERE profile=? AND status!=\'pending\' ORDER BY id DESC LIMIT ?').all(profile, HISTORY_TURNS * 2);
        const allowed = route === 'fast' ? rows.filter((row, i) => row.route === 'fast' || (row.role === 'user' && rows[i - 1]?.route === 'fast')) : rows;
        return allowed.filter(row => (!row.meta || !JSON.parse(row.meta).soloLocal) && (row.role !== 'user' || !ordenCasa(row.text, deCasa(row.text)))).reverse().map(row => ({ role: row.role === 'user' ? 'user' : 'assistant',
            content: short(route === 'fast' ? redactForFast(row.text, names) : row.text, 600) }));
    }

    function historialRespaldo(profile) {
        const filas=db.prepare("SELECT role,text,meta FROM ai_message WHERE profile=? AND status='ok' ORDER BY id DESC LIMIT 12").all(profile).reverse();
        const privado=/[$€£]|\b(?:usd|pab|balboas?|dolares?|gastos?|gast[eoa]\w*|pag\w*|ingres\w*|presupuest\w*|metas?|saldo|ahorr\w*|salario|finanz\w*|deuda\w*|montos?|cuotas?|tarjetas?|transferencia\w*|compr[eao]|red|wifi|wi-fi|router|ip|mac|dns|ssid|internet|mbps|gbps)\b|\d+[.,]\d+|(?:[\da-f]{2}[:-]){5}|[\da-f]*:[\da-f]*:/i;
        const salida=[];
        for (let i=1;i<filas.length;i++) {
            const u=filas[i-1], r=filas[i];
            if (u.role!=='user' || r.role!=='assistant') continue;
            const intent=JSON.parse(r.meta||'{}')?.intencion || '';
            if (/gast|pag|ingres|presup|meta|^red|_red|reporte_casa|disponible|comparar|proyeccion|finanza|ahorro|repetir/.test(intent)
                || privado.test((u.text+' '+r.text).normalize('NFD').replace(/\p{M}/gu,''))) continue;
            for (const fila of [u,r]) salida.push({role:fila.role,content:short(fila.text,600)});
        }
        return salida;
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

    function deCasa(texto) {
        if (dominioCasa(texto)) return true;
        const frase = ' ' + clean(texto).replace(/[^a-z0-9]+/g, ' ') + ' ';
        return Object.values(store.getSetting('equipos:alias', {})).flat().some(alias => {
            const nombre = clean(alias).replace(/[^a-z0-9]+/g, ' ').trim();
            return nombre && frase.includes(' ' + nombre + ' ');
        });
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
        if (SECRET_WORDS.test(clean(question)) || ordenCasa(question, deCasa(question)) || (chosen !== 'deep' && deCasa(question))) return { route:'local', reason:'kept-private' };
        const safe = isPublicSafe(question, [...sensitiveTerms(), ...names, ...extra]);
        if (task !== 'chat' || chosen === 'deep' || (chosen === 'auto' && wantsDeep(question) && !safe)) {
            return cli() ? { route: 'cli', reason: 'deep' } : { route: 'local', reason: 'deep-unavailable' };
        }
        if (chosen === 'fast') {
            if (needsAppData(question) || SECRET_WORDS.test(clean(question))) return { route: 'local', reason: 'kept-private' };
            return fast() ? { route: 'fast', reason: 'chosen' } : { route: 'local', reason: 'fast-unavailable' };
        }
        if (!store.getSetting('ollama:activo',false) && cli()) return { route:'cli', reason:'respaldo' };
        if (safe && chosen === 'auto' && assistant?.activo?.() && fast()) return { route: 'fast', reason: 'public' };
        return { route: 'local', reason: chosen === 'fast' && !safe ? 'kept-private' : 'private' };
    }

    const NOTES = {
        'kept-private': { es: 'La pregunta necesita datos guardados en la app o menciona claves, así que se respondió en esta PC y no salió por un modelo externo.',
            en: 'The question needs data saved in the app or mentions passwords, so it was answered on this PC instead of an external model.' },
        'fast-unavailable': { es: 'No hay modelos rápidos configurados; respondió el modelo local.', en: 'No fast models are configured; the local model answered.' },
        'deep-unavailable': { es: 'El modo profundo no está disponible todavía; respondió el modelo local.',
            en: 'Deep mode is not available yet; the local model answered.' },
    };

    // Un modelo sin herramientas no puede confirmar una orden. Descartar también voz y tarjetas.
    function verificarAccion(reply) {
        const texto = [reply?.answer, reply?.resumenVoz].join(' ').toLowerCase().replace(/[*_]/g,'');
        const afirmacion = /\b(?:he (?:seleccionado|puesto|reproducido|encendido|apagado|activado|desactivado|programado|guardado|agregado)|subí|bajé|pausé|anoté|creé|envié|agendé|te recordaré|voy a poner|lo pongo|seleccioné|puse|reproduje|encendí|apagué|activé|desactivé|prendí|programé|guardé|agregué|para que suene|ya (?:está sonando|se está reproduciendo))(?![\p{L}\d])/gu;
        for (const m of texto.matchAll(afirmacion)) {
            if (/\b(?:no|nunca|no lo|no la|no te|tampoco) $/.test(texto.slice(0,m.index))) continue;
            const musica = /seleccion|puse|puesto|reproduc|suena|suene|sonando|spotify|canción|música/.test(texto);
            return { model:MOTOR_MODEL, answer:musica
                ? 'No pude ponerla. Dime, por ejemplo, «pon El Sonidito en la Echo».'
                : 'No ejecuté esa acción. Dime qué quieres hacer y en qué equipo.' };
        }
        return reply;
    }

    async function ask({ profile, question, month, mode = 'auto', module = 'asistente', task = 'chat', lang = 'es', callMe = '', personId = null, directExpenses = false, signal } = {}) {
        if (!assistant) throw new Error('Asistente no disponible');
        const text = String(question || '').trim().slice(0, 800);
        if (text.length < 3 && !(text && (assistant.motor?.activa?.(profile) || !/[\p{L}\d]/u.test(text)))) throw new Error(lang === 'en' ? 'Type a question for the assistant' : 'Escribe una pregunta para el asistente');
        migrate(profile);
        const started = now();
        let via = "motor";
        let route = 'local', provider = assistant.name || 'Ollama local', reply, note = null, label = null;
        try {
            const prefs = store.getSetting('profile:' + profile, {}) || {};
            const nombre = String(callMe || prefs.callMe || prefs.name || '').trim();
            const registro = {interpretar,signal,ordenCasa:ordenCasa(text,deCasa(text))};
            const otra = /^otra cosa: /i.test(text);
            const names = [...peopleNames(), callMe];
            const decision = plan({ question:text, mode, task }, names);
            const rule = !otra && await assistant.local?.({ registro, question:text, month, personId,
                direct:directExpenses, profile, nombre, soloAcciones:decision.reason === 'deep' });
            via=registro.clasificador?'clasificador':'motor';
            if (!rule && ordenCasa(text, deCasa(text))) {
                provider = 'Reglas locales';
                reply = aclararOrden(text);
            } else if (rule) {
                provider = rule.model === MOTOR_MODEL ? 'Casita · al instante' : 'Reglas locales';
                reply = rule;
            } else {
                via='respaldo';
                route = otra ? 'local' : decision.route; note = otra ? null : NOTES[decision.reason]?.[lang] || null;
                const history = route === 'cli' ? [] : turns(profile, route, names);
                const options = { question: otra ? text.slice(11) : text, month, lang, callMe, signal, history };
                if (route === 'fast') {
                    const target = fast(); provider = target.name;
                    // solo la pregunta, el idioma y turnos que ya eran externos: sin mes, nombre ni datos de la app
                    // el estilo mira también la pregunta anterior: "¿y para 4 días?" sigue siendo un plan de viaje
                    const lastUser = history.findLast(turn => turn.role === 'user')?.content || '';
                    const style = styleOf(text), before = styleOf(lastUser);
                    if (style.detail === 'normal' && before.detail === 'detailed') style.detail = 'detailed';
                    style.web ||= before.web && style.detail === 'detailed';
                    reply = await target.ask({ question: redactForFast(text, names), lang, signal, style, history });
                } else {
                    const privado = decision.reason === 'kept-private';
                    const local = store.getSetting('ollama:activo', false) === true && route === 'local';
                    let juego = false;
                    if (local && !otra && !privado && gpu) {
                        try { juego = (await gpu())?.ocupada; } catch { juego = true; }
                    }
                    if (juego) {
                        void Promise.resolve().then(() => assistant.descargar?.()).catch(() => {});
                        reply = await modoJuego({ text, month, lang, signal });
                    } else if (local) {
                        reply = assistant.conversar ? await assistant.conversar(options)
                            : await assistant.ask({ ...options, skipRules: !!assistant.local });
                        if (RULE_MODELS.includes(reply?.model)) provider = 'Reglas locales';
                    } else if (privado) {
                        reply = sinRespuesta();
                    } else {
                        note = null;
                        reply = await respaldo({ ...options, history:historialRespaldo(profile), callMe:'' });
                    }
                    if (reply?.route) { route = reply.route; provider = reply.provider; label = reply.label; }
                }
                via='respaldo '+(reply?.model || provider);
                const verificada = verificarAccion(reply);
                if (verificada !== reply) {
                    reply = verificada;
                    route = 'local'; provider = 'Casita · al instante'; note = label = null;
                }
            }
            if (registro.dudaIA) reply=verificarAccion(reply);
            if (!reply?.answer?.trim()) throw new Error('El asistente no devolvió una respuesta.');
            if (!rule && (registro.id != null || otra || deCasa(text)) && reply?.answer && !signal?.aborted)
                assistant.motor?.registrarRespuesta?.(profile, otra ? text.slice(11) : text, route === 'local' ? reply.model || provider : provider, registro);
            const answer = { evidence: [], recommendations: [], caveat: null, ...reply, month };
            const soloLocal = ['aviso','musica_poner','charla'].includes(answer.intencion) || !!(answer.guia || answer.ficha || answer.investigacion || answer.plan || answer.resumenVoz);
            if (note) answer.caveat = answer.caveat ? `${answer.caveat} ${note}` : note;
            answer.route = route; answer.routeLabel = label || ROUTES[route][lang] || ROUTES[route].es; answer.provider = provider;
            const status = signal?.aborted ? 'interrupted' : 'ok';
            // Publicar ambos mensajes juntos, incluso con consultas simultáneas.
            db.exec('SAVEPOINT turno');
            try {
                save(profile, 'user', text, { meta:soloLocal ? {soloLocal:true} : null });
                answer.messageId = save(profile, 'assistant', short(answer.answer, 4000), { route, status,
                    meta: { interpretada:registro.interpretada, intencion:answer.intencion, ...tarjetas(answer), controles:answer.controles, soloLocal:soloLocal || ordenCasa(text, deCasa(text)) || ['reporte_casa','reporte_red','red_equipos','musica_estado','equipo_estado','ingresos_mes'].includes(answer.intencion), pregunta: text, evidence: answer.evidence.slice(0, 6), recommendations: answer.recommendations.slice(0, 3), caveat: answer.caveat, model: answer.model, provider, month } });
                if (status==='ok' && task==='chat') {
                    const vocab=assistant.motor?.vocabulario;
                    const via=rule || provider==='Reglas locales' ? registro.clasificador?'clasificador':'reglas' : 'respaldo';
                    vocab?.contar(via);
                    if (via==='respaldo') vocab?.proponer(profile,otra?text.slice(11):text,'respaldo');
                }
                db.exec('RELEASE turno');
            } catch (error) {
                db.exec('ROLLBACK TO turno; RELEASE turno');
                throw error;
            }
            log({ profile, module, task, provider, route, via, ms: now() - started, ok: true });
            return answer;
        } catch (error) {
            const interrupted = signal?.aborted || error?.code === 'interrupted';
            if (interrupted) {
                save(profile, 'user', text, { status:'interrupted' });
                save(profile, 'assistant', lang === 'en' ? '(Answer interrupted)' : '(Respuesta interrumpida)', { route, status: 'interrupted', meta: { provider, month } });
            }
            log({ profile, module, task, provider, route, via, ms: now() - started, ok: false, error: interrupted ? 'interrupted' : error?.message });
            throw error;
        }
    }

    const sinRespuesta = () => ({ model:MOTOR_MODEL, route:'local', provider:'Casita · al instante',
        answer:'Ahora no puedo responder eso; pregúntame algo de la casa' });

    async function respaldo(input, validar = () => true) {
        // Claude Haiku primero (respuestas más cortas y fieles); Codex Luna solo si Claude no está o no responde
        const primero = 'claude';
        const candidatos = (providers.cli || []).map((target,i) => ({
            target, id:target.id || (i === 1 ? 'codex' : 'claude')
        })).sort((a,b) => Number(b.id === primero) - Number(a.id === primero));
        const fin = Date.now() + 30000;
        for (const {target,id} of candidatos) {
            const restante = fin - Date.now();
            if (restante <= 0) break;
            if (target.available?.() === false) continue;
            const model = MODELO_BUSQUEDA[id];
            const control = new AbortController();
            const signal = input.signal ? AbortSignal.any([input.signal, control.signal]) : control.signal;
            const timer = setTimeout(() => control.abort(), Math.min(25000, restante));
            try {
                signal.throwIfAborted();
                const plazo = new Promise((_,reject) => signal.addEventListener('abort', () => reject(signal.reason), {once:true}));
                const reply = await Promise.race([plazo, target.ask({...input, signal})]);
                if (reply?.answer?.trim() && validar(reply))
                    return { ...reply, model, provider:id, route:'cli' };
            } catch (error) {
                if (input.signal?.aborted || error?.code === 'interrupted' && !signal.aborted)
                    throw Object.assign(new Error('Respuesta interrumpida'), {code:'interrupted'});
            } finally {
                clearTimeout(timer);
            }
        }
        return sinRespuesta();
    }

    async function modoJuego({ text, month, lang, signal }) {
        try {
            const context = necesitaContexto(text) ? hechosGenerales(store, month, { detallado:false }) : {};
            const reply = await respaldo({question:text, month, lang, signal, history:[], context},
                r => verificar(r.answer, { permitidas:numerosDe(context) }).ok);
            if (reply.route === 'cli') return { ...reply, label:'Nube · ' + (reply.provider === 'claude' ? 'Claude' : 'Codex') + ' (modo juego)' };
        } catch (error) { if (signal?.aborted) throw error; }
        return { ...sinRespuesta(), answer:'La laptop está ocupada ahora mismo (la tarjeta gráfica está en uso). Puedo responder lo básico.',
            choices:[{ label:'Gastos del mes', text:'¿Cómo vamos con los gastos?' }, { label:'La semana', text:'¿Cómo viene la semana?' }] };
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

    // Los resúmenes no entran al historial del chat.
    async function generate({ profile, task, module, instructions, context, signal, callMe = '' }) {
        const started = now();
        let reply;
        try {
            reply = await respaldo({ question:instructions, context, history:[], lang:'es', callMe, signal });
        } catch (error) {
            log({profile,module,task,provider:'Casita',route:'cli',via:'respaldo',ms:now()-started,ok:false,error:'interrupted'});
            throw error;
        }
        const { route, provider } = reply;
        log({ profile, module, task, provider, route, via:"respaldo "+reply.model, ms:now()-started, ok:route==='cli' });
        return { evidence:[], recommendations:[], caveat:null, ...reply, ...(route === 'local' && { temporal:true }), routeLabel:ROUTES[route].es, created:now() };
    }

    function routes() {
        return { local: { ready: !!assistant, name: assistant?.name || null }, cli: cli()?.name || null, fast: fast()?.name || null };
    }

    return { investigaciones, ask, generate, plan, feedback, history, clear, usage, routes, log };
}
