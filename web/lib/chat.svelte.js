// Estado compartido del asistente: la página Asistente y el chat flotante muestran la misma conversación.
import { api, post, del, toast, changed } from './api.svelte.js';
import { money } from './fmt.js';

export const ROUTE_LABELS = { local: 'Privado · local', cli: 'Privado · suscripción', fast: 'Rápido · sin datos de la app' };
export const ANALYZABLE = { resumen: 'Inicio', ingresos: 'Ingresos', gastos: 'Gastos', presupuesto: 'Presupuesto', compras: 'Listas de compra', agenda: 'Agenda', proyectos: 'Proyectos y metas' };

export const chat = $state({ profile: null, open: false, view: 'chat', messages: [], loaded: false, busy: false, mode: 'auto',
    insight: null, insightBusy: false, insightTitle: '', insightError: '' });
let controller = null, insightController = null;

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
    Object.assign(chat, { profile: id, open: false, view: 'chat', messages: [], loaded: false, busy: false, insight: null, insightBusy: false, insightTitle: '', insightError: '' });
}

export async function loadHistory(force = false) {
    if (chat.loaded && !force) return;
    try { chat.messages = await api('/api/assistant/history'); chat.loaded = true; } catch { /* sin historial */ }
}

export async function ask(text, { month, module = 'asistente' } = {}) {
    text = String(text || '').trim();
    if (!text || chat.busy) return;
    chat.messages = [...chat.messages, { role: 'user', text }]; chat.busy = true; controller = new AbortController();
    try {
        const response = await post('/api/assistant/ask', { question: text, month, mode: chat.mode, module }, { signal: controller.signal });
        chat.messages = [...chat.messages, { role: 'assistant', ...response }];
        if (response.action?.done) changed();          // ya se guardó: las pantallas abiertas se actualizan
        if (response.action?.type === 'create_expenses') loadCategories();
    } catch (error) {
        chat.messages = [...chat.messages, error.name === 'AbortError'
            ? { role: 'stopped', text: 'Respuesta detenida. La conversación queda guardada: puedes seguir preguntando.' }
            : { role: 'error', text: error.message }];
    }
    chat.busy = false; controller = null;
}

export const stop = () => controller?.abort();

export async function execute(message) {
    if (chat.busy || message.executed) return;
    chat.busy = true;
    try {
        const result = await post('/api/assistant/actions/confirm', message.action);
        if (message.action.type === 'create_expenses') {
            // guardado: la tarjeta pasa a "Guardado" con Deshacer, por si algo salió mal
            chat.messages = chat.messages.map(item => item === message ? { ...item, answer: result.message,
                action: { type: 'undo_expenses', label: 'Deshacer', done: true, ids: result.ids, summary: result.message } } : item);
            toast(result.message); changed(); chat.busy = false; return;
        }
        const answer = result.message || (result.count ? `${result.count} ${result.count === 1 ? 'pago quedó registrado' : 'pagos quedaron registrados'} correctamente por ${money(result.total)}.` : 'La acción quedó completada.');
        chat.messages = chat.messages.map(item => item === message ? { ...item, executed: true, result, answer } : item);
        toast(answer); changed();
    } catch (error) { toast(error.message, true); }
    chat.busy = false;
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
