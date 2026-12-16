// Estado compartido del asistente: la página Asistente y el chat flotante muestran la misma conversación.
import { api, post, del, toast, changed, session } from './api.svelte.js';
import { money } from './fmt.js';

export const ROUTE_LABELS = { local: 'Privado · local', cli: 'Privado · suscripción', fast: 'Rápido · sin datos de la app' };
export const ANALYZABLE = { resumen: 'Inicio', ingresos: 'Ingresos', gastos: 'Gastos', presupuesto: 'Presupuesto', compras: 'Listas de compra', agenda: 'Agenda', proyectos: 'Proyectos y metas' };

// estado: lo que muestra el orbe. reposo | escuchando | pensando | respondiendo | hablando
// leer: «Leer respuestas en voz alta» (se recuerda en este aparato)
const leerGuardado = () => { try { return localStorage.getItem('casita.leerVoz') === '1'; } catch { return false; } };
// Preferencias de vista que se recuerdan en este aparato: detalles (datos usados y de dónde vino cada respuesta)
// y qué botones se ven en Casita (btnHistorial, btnTeclado, btnBocina, btnMini, btnControles, btnMicro).
const guardado = (clave, defecto) => { try { const v = localStorage.getItem('casita.' + clave); return v === null ? defecto : v === '1'; } catch { return defecto; } };
const MODOS = ['auto', 'fast', 'deep'];
const modoGuardado = () => { try { const v = localStorage.getItem('casita.mode'); return MODOS.includes(v) ? v : 'auto'; } catch { return 'auto'; } };
export const chat = $state({ profile: null, open: false, view: 'chat', messages: [], loaded: false, busy: false, mode: modoGuardado(),
    estado: 'reposo', leer: leerGuardado(), detalles: guardado('detalles', false),
    btnHistorial: guardado('btnHistorial', true), btnTeclado: guardado('btnTeclado', true), btnBocina: guardado('btnBocina', true),
    btnMini: guardado('btnMini', true), btnControles: guardado('btnControles', true), btnMicro: guardado('btnMicro', false),
    insight: null, insightBusy: false, insightTitle: '', insightError: '',
    plan: null,            // el plan abierto en la hoja del plan (lo muestra PlanHoja)
    investigando: null });  // { id, desde } mientras Claude o Codex buscan en internet
let controller = null, insightController = null, finEscritura = null, vencio = false;
const LIMITE_RESPUESTA_MS = 90000;

export const ESTADOS = { reposo: '', escuchando: 'Te escucho…', pensando: 'Pensando…', respondiendo: 'Respondiendo…', hablando: 'Hablando…' };
// «Descartar» en la tarjeta de gastos dictados
export function descartar(message) { message.discarded = true; marcarResuelta(message, 'cancelada'); }
export const ESCRITURA_MS = 900;    // la última respuesta se «escribe» en este tiempo, sin importar el largo

// ── voz: leer las respuestas en voz alta (speechSynthesis del navegador) ──
export const hayLectura = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
export function setVista(clave, on) {
    chat[clave] = !!on;
    try { localStorage.setItem('casita.' + clave, on ? '1' : '0'); } catch { /* sin almacenamiento */ }
}

// Modo de respuesta (Auto, Rápido o Profundo): se recuerda en este aparato
export function setModo(id) {
    if (!MODOS.includes(id)) return;
    chat.mode = id;
    try { localStorage.setItem('casita.mode', id); } catch { /* sin almacenamiento */ }
}

// ── servidor de voz de esta PC (opcional): si no existe, todo sigue con la voz y el dictado del navegador ──
export const voz = $state({ transcribir: false, voz: false, nombreVoz: null, cargada: false, nivel: 0, elegida: '', catalogo: [] });
try { voz.elegida = localStorage.getItem('casita.vozNombre') || ''; } catch { /* sin almacenamiento */ }
let cargandoVoz = null;
export function cargarVozEstado(force = false) {
    if (cargandoVoz && !force) return cargandoVoz;
    return cargandoVoz = api('/api/voz/estado').then(r => { voz.transcribir = !!r?.transcribir; voz.voz = !!r?.voz; voz.nombreVoz = r?.nombreVoz || null; })
        .catch(() => { voz.transcribir = false; voz.voz = false; voz.nombreVoz = null; }).finally(() => { voz.cargada = true; });
}

// iOS solo deja hablar si la primera vez ocurre dentro de un toque: se «desbloquea» con una frase vacía sin volumen
// (voz del navegador) y con un audio mudo (voz del servidor, que se reproduce en un <audio>).
const SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=';
let desbloqueada = false, audioVoz = null, audioDesbloqueado = false, turno = 0;
function elementoAudio() { return audioVoz ||= new Audio(); }
export function desbloquearVoz() {
    try {
        if (typeof Audio !== 'undefined' && !audioDesbloqueado) {
            const a = elementoAudio(); a.src = SILENCIO; a.play().then(() => { audioDesbloqueado = true; }).catch(() => {});
        }
    } catch { /* sin audio */ }
    if (!hayLectura()) return;
    try {
        speechSynthesis.resume();
        if (!desbloqueada) {
            const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'es-US';
            speechSynthesis.speak(u); desbloqueada = true;
        }
        speechSynthesis.getVoices();
    } catch { /* sin voz */ }
}
// En iOS `getVoices()` llega vacío al principio: se vuelve a leer cuando el sistema las carga.
let voces = [];
const MEJORADAS = /premium|enhanced|mejorad[ao]|neural|natural/i;
const FEMENINAS = /paulina|m[oó]nica|marisol|ang[eé]lica|isabela|francisca|helena|sabina|dalia|elvira|luciana|carolina|esperanza|catalina|valentina|camila|mar[ií]a|lola|sof[ií]a|elena|paloma|laura|conchita|lupe|soledad|ximena|rosa|alba|paz|female|mujer/i;
const MASCULINAS = /jorge|juan|diego|carlos|pablo|enrique|miguel|alvaro|álvaro|raul|raúl|jaime|andr[eé]s|tom[aá]s|male\b|hombre/i;
const puntaje = v => (MEJORADAS.test(v.name) ? 100 : 0) + (FEMENINAS.test(v.name) ? 50 : 0) - (MASCULINAS.test(v.name) ? 40 : 0)
    + (/^es[-_]US/i.test(v.lang) ? 4 : /^es[-_](MX|419)/i.test(v.lang) ? 3 : /^es[-_]ES/i.test(v.lang) ? 1 : 2) + (v.localService ? 0.5 : 0);
const esEspanol = v => /^es([-_]|$)/i.test(v.lang);
// las voces en español de este aparato, de la más natural y femenina a la menos
export function vocesEspanol() { return (voces.length ? voces : (hayLectura() ? speechSynthesis.getVoices() : [])).filter(esEspanol).sort((a, b) => puntaje(b) - puntaje(a)); }
function refrescarCatalogo() { voz.catalogo = vocesEspanol().map(v => ({ name: v.name, lang: v.lang })); }
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const leerVoces = () => { try { voces = speechSynthesis.getVoices(); } catch { voces = []; } refrescarCatalogo(); };
    leerVoces();
    try { speechSynthesis.addEventListener('voiceschanged', leerVoces); } catch { speechSynthesis.onvoiceschanged = leerVoces; }
}
export function elegirVoz(nombre) {
    voz.elegida = nombre || '';
    try { if (nombre) localStorage.setItem('casita.vozNombre', nombre); else localStorage.removeItem('casita.vozNombre'); } catch { /* sin almacenamiento */ }
}
export function setLeer(on) {
    chat.leer = !!on && (hayLectura() || typeof Audio !== 'undefined');
    if (chat.leer) { desbloquearVoz(); cargarVozEstado(); }
    try { localStorage.setItem('casita.leerVoz', chat.leer ? '1' : '0'); } catch { /* sin almacenamiento */ }
    if (!chat.leer) callar();
}
// Texto sin símbolos de Markdown para que no lea «asterisco asterisco».
export function textoHablado(texto) {
    return String(texto || '')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[*_`#>~|]+/g, '')
        .replace(/^\s*(?:[-•·]|\d+[.)])\s+/gm, '')
        .replace(/\s*\n+\s*/g, '. ').replace(/\.\s*\./g, '.').replace(/\s{2,}/g, ' ').trim();
}
function vozEspanol() {
    const lista = vocesEspanol();
    return lista.find(v => v.name === voz.elegida) || lista[0] || null;
}
function hablarNavegador(dicho) {
    if (!hayLectura()) { if (chat.estado === 'hablando') chat.estado = 'reposo'; return false; }
    speechSynthesis.cancel(); speechSynthesis.resume();
    const u = new SpeechSynthesisUtterance(dicho);
    const v = vozEspanol();
    u.lang = v?.lang || 'es-US'; if (v) u.voice = v;
    u.rate = 1.0; u.pitch = 1.05;
    const mio = turno;
    let respaldo = 0;
    const fin = () => { clearTimeout(respaldo); if (mio === turno && chat.estado === 'hablando') chat.estado = 'reposo'; };
    u.onend = fin; u.onerror = fin;
    chat.estado = 'hablando';
    speechSynthesis.speak(u);
    // iOS a veces no avisa que terminó (pantalla bloqueada, app en segundo plano): un temporizador devuelve el orbe a reposo
    respaldo = setTimeout(() => { if (mio !== turno) return; try { speechSynthesis.cancel(); } catch { /* sin voz */ } fin(); }, 6000 + dicho.length * 110);
    return true;
}
// Voz de esta PC por frases: la primera es corta para que empiece a sonar enseguida, y mientras suena una se
// pide la siguiente. Se reproducen en el mismo <audio> ya desbloqueado (iOS). Si algo falla, el resto lo dice el navegador.
function trozos(texto) {
    const frases = (texto.match(/[^.!?]+[.!?]+["»)]?|[^.!?]+$/g) || [texto]).map(f => f.trim()).filter(Boolean);
    const salida = [];
    let actual = '';
    for (const f of frases) {
        const limite = salida.length ? 380 : 140;
        if (actual && (actual + ' ' + f).length > limite) { salida.push(actual); actual = f; }
        else actual = actual ? actual + ' ' + f : f;
    }
    if (actual) salida.push(actual);
    return salida;
}
const pedirAudio = texto => fetch('/api/voz/decir', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session.signedIn && session.id ? { 'X-Casita-Profile': session.id } : {}) },
    body: JSON.stringify({ texto }), signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw new Error('sin voz'); return r.blob(); });
function reproducir(blob, maxMs = 60000) {
    return new Promise((resolve, reject) => {
        const a = elementoAudio(), url = URL.createObjectURL(blob);
        // respaldo: si iOS no avisa que el audio terminó, se sigue (o se deja en reposo) pasado el tiempo esperado
        const plazo = setTimeout(() => { try { a.pause(); } catch { /* sin audio */ } fin(true)(); }, maxMs);
        const fin = ok => () => { clearTimeout(plazo); URL.revokeObjectURL(url); a.onended = a.onerror = a.onpause = null; ok ? resolve() : reject(new Error('audio')); };
        a.onended = fin(true); a.onerror = fin(false); a.onpause = () => { if (!a.ended) fin(true)(); };
        a.src = url; a.play().catch(error => { URL.revokeObjectURL(url); reject(error); });
    });
}
const ocultaLaApp = () => typeof document !== 'undefined' && document.hidden;
async function hablarServidor(dicho, mio) {
    const partes = trozos(dicho);
    let i = 0, siguiente = pedirAudio(partes[0]);
    try {
        for (; i < partes.length; i++) {
            const blob = await siguiente;
            if (mio !== turno || ocultaLaApp()) return;             // con la pantalla bloqueada no se sigue con el siguiente fragmento
            siguiente = i + 1 < partes.length ? pedirAudio(partes[i + 1]) : null;
            siguiente?.catch(() => {});
            await reproducir(blob, 6000 + partes[i].length * 130);
            if (mio !== turno || ocultaLaApp()) return;
        }
        if (chat.estado === 'hablando') chat.estado = 'reposo';
    } catch { if (mio === turno && !ocultaLaApp()) hablarNavegador(partes.slice(i).join(' ')); }
    finally { if (ocultaLaApp() && mio === turno && chat.estado === 'hablando') chat.estado = 'reposo'; }
}
export function hablar(texto, { forzar = false } = {}) {
    if (!chat.leer && !forzar) return false;
    const dicho = textoHablado(texto).slice(0, 1500);
    if (!dicho) return false;
    callar(); const mio = ++turno;
    if (voz.voz) { chat.estado = 'hablando'; hablarServidor(dicho, mio); return true; }
    if (!hayLectura()) return false;
    return hablarNavegador(dicho);
}
// «Probar voz»: dentro del toque, para que también destrabe el sonido en el iPhone
export function probarVoz() { desbloquearVoz(); return hablar('Hola, soy Casita. Así sueno cuando leo las respuestas.', { forzar: true }); }
export function callar() {
    turno++;
    if (hayLectura()) speechSynthesis.cancel();
    try { if (audioVoz && !audioVoz.paused) audioVoz.pause(); } catch { /* sin audio */ }
    if (chat.estado === 'hablando') chat.estado = 'reposo';
}
// El micrófono comparte el estado: lo ponen en marcha o lo sueltan los componentes que dictan.
export function escuchando(on) {
    if (on) { callar(); chat.estado = 'escuchando'; }
    else if (chat.estado === 'escuchando') chat.estado = chat.busy ? 'pensando' : 'reposo';
}

// Categorías para la tarjeta editable de gastos dictados (se cargan una vez).
export const catalog = $state({ categories: [] });
export async function loadCategories() {
    if (catalog.categories.length) return;
    try { catalog.categories = (await api('/api/categories')).filter(item => !item.archived); } catch { /* sin categorías: la tarjeta deja la actual */ }
}

// Al cambiar de perfil no debe verse la conversación del anterior.
export function useProfile(id) {
    if (chat.profile === id) return;
    controller?.abort(); insightController?.abort();
    callar(); clearTimeout(finEscritura); detenerInvestigacion();
    Object.assign(chat, { profile: id, open: false, view: 'chat', messages: [], loaded: false, busy: false, estado: 'reposo', plan: null, insight: null, insightBusy: false, insightTitle: '', insightError: '' });
}

// Tarjetas de acción ya resueltas (el servidor no guarda ese estado): en este aparato, por id de mensaje y sin texto
const CLAVE_RESUELTAS = 'casita.resueltas';
const leerResueltas = () => { try { const v = JSON.parse(localStorage.getItem(CLAVE_RESUELTAS) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const idMensaje = m => m?.id ?? m?.messageId ?? null;
function marcarResuelta(message, estado) {
    const id = idMensaje(message);
    if (id == null) return;
    try {
        const todas = leerResueltas(); todas[String(id)] = estado;
        const claves = Object.keys(todas);
        for (const k of claves.slice(0, Math.max(0, claves.length - 300))) delete todas[k];   // solo las más recientes
        localStorage.setItem(CLAVE_RESUELTAS, JSON.stringify(todas));
    } catch { /* sin almacenamiento */ }
}
function aplicarResueltas(mensajes) {
    const todas = leerResueltas();
    return mensajes.map(m => {
        const estado = m?.action ? todas[String(idMensaje(m))] : null;
        if (!estado) return m;
        return estado === 'cancelada' ? { ...m, discarded: true, executed: m.action.type !== 'create_expenses' ? true : m.executed } : { ...m, executed: true };
    });
}

export async function loadHistory(force = false) {
    if (chat.loaded && !force) return;
    try {
        chat.messages = aplicarResueltas(await api('/api/assistant/history')); chat.loaded = true;
        // si quedó una búsqueda en curso (cerraron la app a medias), se vuelve a seguir
        const ultimo = chat.messages.at(-1);
        if (!terminando && ultimo?.investigacion?.estado === 'buscando' && !chat.investigando) seguirInvestigacion(ultimo.investigacion);
    } catch { /* sin historial */ }
}

// ── investigar en internet: la web solo pregunta a la propia app, cada 5 s, mientras siga «buscando» y la pestaña se vea ──
const CADA_MS = 5000, FALLOS_MAX = 5;
let sondeo = null, fallos = 0, terminando = false;   // terminando: al recargar el historial no se reanuda la búsqueda que acaba de cerrar
const recargar = async () => { terminando = true; try { await loadHistory(true); } finally { terminando = false; } };
export function detenerInvestigacion() { clearTimeout(sondeo); sondeo = null; fallos = 0; chat.investigando = null; }
export function seguirInvestigacion(inv) {
    if (!inv?.id || inv.estado === 'lista' || inv.estado === 'error') return;
    clearTimeout(sondeo); fallos = 0;
    chat.investigando = { id: inv.id, desde: inv.desde || new Date().toISOString() };
    sondeo = setTimeout(sondear, CADA_MS);
}
async function sondear() {
    sondeo = null;
    const actual = chat.investigando;
    if (!actual) return;
    if (typeof document !== 'undefined' && document.hidden) return;     // se retoma al volver a verse (visibilitychange)
    try {
        const r = await api('/api/assistant/investigacion/' + encodeURIComponent(actual.id));
        if (chat.investigando?.id !== actual.id) return;
        if (r?.estado === 'lista') {
            detenerInvestigacion();
            await recargar();
            const ultimo = chat.messages.at(-1);
            if (chat.estado === 'reposo' && ultimo?.role === 'assistant') hablar(ultimo.resumenVoz || ultimo.answer);
            return;
        }
        if (r?.estado === 'error') {
            detenerInvestigacion();
            await recargar();
            if (!chat.messages.at(-1) || chat.messages.at(-1).investigacion?.estado === 'buscando')
                chat.messages = [...chat.messages, { role: 'error', text: r.mensaje || 'No se pudo investigar. Intenta de nuevo más tarde.' }];
            return;
        }
        fallos = 0;
    } catch (e) {
        if (chat.investigando?.id !== actual.id) return;
        if (++fallos >= FALLOS_MAX) { detenerInvestigacion(); toast('No pude saber cómo va la búsqueda. Abre el historial más tarde.', true); return; }
    }
    if (chat.investigando?.id === actual.id) sondeo = setTimeout(sondear, CADA_MS);
}
// Un solo manejador de visibilitychange: al ocultarse (pantalla bloqueada) calla la voz; al volver retoma la búsqueda
// y, si la conversación quedó en error, «detenida» o con la pregunta sin respuesta, trae el historial: el servidor sí terminó.
const sinCerrar = m => !m || m.role === 'user' || m.role === 'error' || m.role === 'stopped';
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (document.hidden) { callar(); return; }
    if (chat.investigando && !sondeo) sondear();
    // «Hablando…» que quedó pegado porque iOS no avisó que terminó
    if (chat.estado === 'hablando' && !(audioVoz && !audioVoz.paused) && !(hayLectura() && speechSynthesis.speaking)) chat.estado = 'reposo';
    if (chat.loaded && !chat.busy && chat.messages.length && sinCerrar(chat.messages.at(-1))) loadHistory(true);
});

// «Revisar con internet»: compara un plan guardado con cómo está todo hoy; sigue el mismo flujo de investigar
export async function revisarPlan(id) {
    const r = await post('/api/assistant/planes/' + encodeURIComponent(id) + '/revisar', {});
    if (r?.investigacion) seguirInvestigacion(r.investigacion);
    return r;
}
// Mis planes: la lista y un plan guardado (se abre en la hoja del plan, con su id para poder revisarlo)
export const listarPlanes = () => api('/api/assistant/planes');
export async function abrirPlanGuardado(id) {
    const r = await api('/api/assistant/planes/' + encodeURIComponent(id));
    if (r?.plan) chat.plan = { ...r.plan, id: r.plan.id || id };
}

export async function ask(text, { month, module = 'asistente' } = {}) {
    text = String(text || '').trim();
    if (!text || chat.busy) return false;
    // M11: una o dos letras sueltas (ruido del micrófono o un toque) no son una pregunta; «sí», «no» y «ok» sí pasan
    if (text.length <= 2 && /^\p{L}+$/u.test(text) && !/^(s[ií]|no|ok)$/i.test(text)) return false;           // false: no se envió y quien llama conserva el texto escrito
    callar(); clearTimeout(finEscritura);
    if (chat.leer) desbloquearVoz();                // el envío es un toque: iOS deja preparar la voz aquí
    chat.messages = [...chat.messages, { role: 'user', text }]; chat.busy = true; chat.estado = 'pensando'; controller = new AbortController(); vencio = false;
    const reloj = setTimeout(() => { vencio = true; controller?.abort(); }, LIMITE_RESPUESTA_MS);   // mismo controlador: «Detener» y el límite cortan igual
    let fallo = false;
    try {
        const response = await post('/api/assistant/ask', { question: text, month, mode: chat.mode, module }, { signal: controller.signal });
        // `escribe`: la respuesta aparece con efecto de escritura solo si es nueva (el historial cargado sale completo)
        chat.messages = [...chat.messages, { role: 'assistant', ...response, escribe: Date.now() }];
        chat.estado = 'respondiendo';
        // La voz empieza ya, mientras se «escribe» el texto; sin voz, el orbe vuelve a reposo al terminar de escribir.
        // los resultados largos nunca se leen enteros: la voz dice solo el resumen corto (resumenVoz)
        if (response.investigacion?.estado === 'buscando') seguirInvestigacion(response.investigacion);
        if (!(chat.leer && hablar(response.resumenVoz || response.answer)))
            finEscritura = setTimeout(() => { if (chat.estado === 'respondiendo') chat.estado = 'reposo'; }, ESCRITURA_MS);
        if (response.action?.done) changed();          // ya se guardó: las pantallas abiertas se actualizan
        if (response.action?.type === 'create_expenses') loadCategories();
    } catch (error) {
        const tardo = vencio && error.name === 'AbortError';
        fallo = tardo || error.name !== 'AbortError';
        chat.messages = [...chat.messages, tardo ? { role: 'error', text: 'Casita tardó demasiado. Intenta de nuevo.' }
            : error.name === 'AbortError'
            ? { role: 'stopped', text: 'Respuesta detenida. La conversación queda guardada: puedes seguir preguntando.' }
            : { role: 'error', text: error.message }];
        chat.estado = 'reposo';
    }
    clearTimeout(reloj); chat.busy = false; controller = null;
    return fallo ? 'fallo' : undefined;   // 'fallo': la pregunta no obtuvo respuesta; quien llama la devuelve al cuadro de texto
}

export function stop() { controller?.abort(); clearTimeout(finEscritura); callar(); if (chat.estado !== 'escuchando') chat.estado = 'reposo'; }

export async function execute(message) {
    if (chat.busy || message.executed) return;
    chat.busy = true;
    try {
        const result = await post('/api/assistant/actions/confirm', message.action);
        if (message.action.type === 'create_expenses') {
            // guardado: la tarjeta pasa a "Guardado" con Deshacer, por si algo salió mal
            chat.messages = chat.messages.map(item => item === message ? { ...item, answer: result.message,
                action: { type: 'undo_expenses', label: 'Deshacer', done: true, ids: result.ids, summary: result.message } } : item);
            marcarResuelta(message, 'hecha');
            toast(result.message); changed(); chat.busy = false; return;
        }
        const answer = result.message || (result.count ? `${result.count} ${result.count === 1 ? 'pago quedó registrado' : 'pagos quedaron registrados'} correctamente por ${money(result.total)}.` : 'La acción quedó completada.');
        chat.messages = chat.messages.map(item => item === message ? { ...item, executed: true, result, answer } : item);
        marcarResuelta(message, 'hecha');
        toast(answer); changed();
    } catch (error) { toast(error.message, true); }
    chat.busy = false;
}

// Opinión sobre una respuesta (👍/👎). El servidor guarda una por mensaje; repetirla reemplaza la anterior.
export async function opinar(message, valor, esperaba = '') {
    const messageId = message.id ?? message.messageId;
    if (!messageId) return false;
    try {
        await post('/api/assistant/feedback', { messageId, valor, ...(esperaba.trim() ? { esperaba: esperaba.trim().slice(0, 300) } : {}) });
        message.feedback = valor; if (valor === 'mal') message.esperaba = esperaba.trim().slice(0, 300); return true;
    } catch (error) { toast(error.message || 'No se pudo guardar tu opinión', true); return false; }
}
// «¿Quisiste decir…?»: la elección se guarda como ejemplo para que Casita aprenda. Si falla, no estorba.
export async function elegirIntencion(frase, intent) {
    if (!frase || !intent) return;
    try { await post('/api/assistant/eleccion', { frase, intent }); } catch { /* no es crítico */ }
}

// «Cancelar» en una tarjeta por confirmar: no se envía nada, la tarjeta queda cerrada.
export function cancel(message) {
    marcarResuelta(message, 'cancelada');
    chat.messages = chat.messages.map(item => item === message ? { ...item, executed: true, answer: item.answer + ' (Cancelado.)' } : item);
}

export async function clearHistory() {
    if (!confirm('¿Borrar el historial de tu perfil?')) return;
    try { await del('/api/assistant/history'); chat.messages = []; } catch (e) { toast(e.message, true); }
}

// Resúmenes y "Analizar con IA". Se guardan en caché por perfil; force los vuelve a generar.
export async function insight(body, title) {
    insightController?.abort();
    chat.open = true; chat.view = 'insight'; chat.insightTitle = title; chat.insight = null; chat.insightError = ''; chat.insightBusy = true;
    const mine = insightController = new AbortController();
    try { const result = await post('/api/ai/insights', body, { signal: mine.signal }); if (mine === insightController) chat.insight = { ...result, request: body }; }
    catch (error) { if (error.name !== 'AbortError' && mine === insightController) chat.insightError = error.message; }
    if (mine === insightController) { chat.insightBusy = false; insightController = null; }
}
export const analyze = (module, month) => insight({ kind: 'analyze', module, month }, `Análisis · ${ANALYZABLE[module] || module}`);
export const summary = (kind, force = false) => insight({ kind, force }, kind === 'daily' ? 'Resumen de hoy' : 'Resumen de la semana');
export const refreshInsight = () => chat.insight?.request && insight({ ...chat.insight.request, force: true }, chat.insightTitle);
export function stopInsight() { insightController?.abort(); insightController = null; chat.insightBusy = false; chat.insightError = 'Generación detenida.'; }
