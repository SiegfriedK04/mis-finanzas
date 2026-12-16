// Corregir y quitar gastos desde el chat: «el gasto del súper de ayer era 45», «borra el gasto de Uber de hoy».
// Nunca se cambia nada sin confirmar: se muestra el antes y el después y la persona toca «Confirmar».
// Agregar gastos sigue en server/ai-gastos.mjs (dictado), que responde antes que el motor.
import { cuando, dinero, lista, limpiar } from './texto.mjs';

const respuesta = (answer, evidence = [], extra = {}) => ({ answer, evidence, recommendations: [], caveat: null, ...extra });
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const menos = (fecha, dias) => { const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - dias); return d.toISOString().slice(0, 10); };
const RELLENO = new Set(['gasto', 'gastos', 'compra', 'pago', 'del', 'de', 'la', 'el', 'en', 'que', 'hice', 'era', 'eran', 'fue', 'fueron', 'es', 'por', 'borra', 'elimina',
    'quita', 'anula', 'cambia', 'corrige', 'ajusta', 'actualiza', 'edita', 'hoy', 'ayer', 'antier', 'anteayer', 'monto', 'realmente', 'en', 'realidad', 'no', 'sino', 'pon', 'ponle', 'lo', 'mi', 'ultimo', 'dolares', 'con', 'al', 'los', 'las', 'un', 'una', ...DIAS]);

// Fecha dicha en pasado: hoy, ayer, antier, «el lunes» (el último lunes).
function fechaPasada(texto, hoy) {
    const iso = texto.match(/\b(\d{4})[- ](\d{2})[- ](\d{2})\b/);   // lo usan los botones «¿Cuál?»
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    if (/\bhoy\b/.test(texto)) return hoy;
    if (/\b(antier|anteayer)\b/.test(texto)) return menos(hoy, 2);
    if (/\bayer\b/.test(texto)) return menos(hoy, 1);
    const d = texto.match(/\b(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/);
    if (d) { const actual = new Date(hoy + 'T12:00:00Z').getUTCDay(); return menos(hoy, (actual - DIAS.indexOf(d[1]) + 7) % 7 || 7); }
    return null;
}
const crudo = t => String(t || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[.!?]+$/, '');
const montoDe = texto => {
    const m = texto.match(/(?:\b(?:era|eran|fue|fueron|es de|son|a|en|por|ponle|pon)\s+)\$?\s?(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:dolares|\$)?\s*$|\$\s?(\d{1,6}(?:[.,]\d{1,2})?)/);
    const v = m && Number(String(m[1] || m[2]).replace(',', '.'));
    return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
};

export function crearGastos({ store }) {
    // El gasto que mejor encaja: palabras del comercio, la nota o la categoría; la fecha si se dijo; los últimos 21 días.
    function buscar(texto, hoy, monto = null) {
        const fecha = fechaPasada(texto, hoy);
        const palabras = texto.replace(/\b\d{4}[- ]\d{2}[- ]\d{2}\b/g, ' ').replace(/\$?\s?\d+([.,]\d+)?/g, ' ').split(/\s+/).filter(p => p.length > 2 && !RELLENO.has(p));
        const categorias = new Map(store.categories().map(c => [c.id, limpiar(c.name)]));
        const candidatos = store.expenses({ from: fecha || menos(hoy, 21), to: fecha || hoy });
        const puntaje = e => palabras.filter(p => limpiar(`${e.vendor || ''} ${e.note || ''} ${categorias.get(e.category_id) || ''}`).includes(p)
            || (p === 'super' && /supermerc/.test(categorias.get(e.category_id) || ''))).length + (monto != null && Math.abs(e.amount - monto) < 0.005 ? 1 : 0);
        const conPuntaje = candidatos.map(e => [e, puntaje(e)]).filter(([, p]) => p > 0 || (!palabras.length && fecha));
        if (!conPuntaje.length) return { ninguno: true, palabras, fecha };
        const max = Math.max(...conPuntaje.map(([, p]) => p));
        const top = conPuntaje.filter(([, p]) => p === max).map(([e]) => e);
        return top.length === 1 ? { gasto: top[0] } : { varios: top.slice(0, 4) };
    }
    const etiqueta = (e, hoy) => `${e.vendor || 'Gasto'} · ${cuando(e.date, hoy)} · ${dinero(e.amount)}`;

    return {
        editar_gasto({ texto, pregunta, hoy }) {
            const nuevo = montoDe(crudo(pregunta));
            const b = buscar(texto, hoy);
            if (b.ninguno) return respuesta('No encontré ese gasto en las últimas tres semanas. Dime el comercio y el día, por ejemplo: «el gasto de Uber de ayer era 12».');
            if (b.varios) return respuesta(`Encontré ${b.varios.length} gastos parecidos: ${lista(b.varios.map(e => etiqueta(e, hoy)))}. ¿Cuál?`, [],
                { choices: b.varios.map(e => ({ label: etiqueta(e, hoy), text: `El gasto de ${e.vendor} del ${e.date} era ${nuevo ?? ''}`.trim() })) });
            const e = b.gasto;
            if (!nuevo) return respuesta(`¿Cuál es el monto correcto de ${etiqueta(e, hoy)}?`);
            if (Math.abs(nuevo - e.amount) < 0.005) return respuesta(`${e.vendor || 'Ese gasto'} ya está en ${dinero(e.amount)}.`);
            return respuesta(`¿Cambio ${e.vendor || 'el gasto'} de ${cuando(e.date, hoy)} de ${dinero(e.amount)} a ${dinero(nuevo)}?`, [`${e.vendor} · ${e.date}`], {
                action: { type: 'expense_update', label: 'Corregir gasto', summary: `${e.vendor || 'Gasto'} · ${cuando(e.date, hoy)}: ${dinero(e.amount)} → ${dinero(nuevo)}`, id: e.id, amount: nuevo, before: e.amount } });
        },
        borrar_gasto({ texto, pregunta, hoy }) {
            const b = buscar(texto, hoy, montoDe(crudo(pregunta)));
            if (b.ninguno) return respuesta('No encontré ese gasto en las últimas tres semanas. Dime el comercio y el día.');
            if (b.varios) return respuesta(`Encontré ${b.varios.length} gastos parecidos: ${lista(b.varios.map(e => etiqueta(e, hoy)))}. ¿Cuál quito?`, [],
                { choices: b.varios.map(e => ({ label: etiqueta(e, hoy), text: `Borra el gasto de ${e.vendor} del ${e.date} de $${e.amount}` })) });
            const e = b.gasto;
            return respuesta(`¿Quito ${etiqueta(e, hoy)}?`, [`${e.vendor} · ${e.date}`], {
                action: { type: 'expense_delete', label: 'Quitar gasto', summary: etiqueta(e, hoy), id: e.id, amount: e.amount } });
        },
    };
}
