// Resúmenes diario y semanal redactados por el motor propio, a partir de los contextos de ai-insights.
// Sin modelo: al instante, con cifras exactas. «Analizar con IA» de cada módulo sigue usando el modelo.
import { dinero, lista, plural, cuando, hora, frases, nombreMes } from './texto.mjs';

const RUTA = { route: 'local', routeLabel: 'Casita · al instante', provider: 'Casita', model: 'Casita' };
const cat = c => `${String(c.name).toLowerCase()} (${dinero(c.spent)})`;

export function resumenDiario(c) {
    const hoy = c.date;
    const partes = [];
    partes.push(c.today.total ? `Hoy van ${dinero(c.today.total)} en ${plural(c.today.count, 'gasto', 'gastos')}${c.today.categories[0] ? `, sobre todo en ${cat(c.today.categories[0])}` : ''}`
        : c.yesterday.total ? `Hoy todavía no hay gastos; ayer fueron ${dinero(c.yesterday.total)}` : 'Hoy todavía no hay gastos registrados');
    if (c.due_today.length) partes.push(`Hoy vence ${lista(c.due_today.map(p => `${p.name} (${dinero(p.amount)})`))}`);
    if (c.agenda.length) partes.push(`En la agenda: ${lista(c.agenda.slice(0, 4).map(e => `${e.title}${e.time ? ' a las ' + hora(e.time) : ''}`))}`);
    if (c.available > 0) partes.push(`Para lo que queda del mes hay ${dinero(c.available)}, unos ${dinero(c.daily_available)} por día`);
    else partes.push(`El mes ya no tiene margen disponible (${dinero(c.available)})`);
    const proximo = c.upcoming_payments[0];
    const recommendations = [
        c.due_today.length && 'Marca como pagado lo que vence hoy cuando lo pagues.',
        proximo && `Prepara ${proximo.name}: vence ${cuando(proximo.due, hoy)} (${dinero(proximo.amount)}).`,
        c.available <= 0 && 'Frena los gastos que no sean necesarios hasta el próximo ingreso.',
    ].filter(Boolean).slice(0, 3);
    return { answer: frases(partes), evidence: [`Gastos de hoy: ${dinero(c.today.total)}`, `Ayer: ${dinero(c.yesterday.total)}`, `Disponible: ${dinero(c.available)}`,
        `Por día: ${dinero(c.daily_available)}`].slice(0, 4), recommendations, caveat: null, ...RUTA };
}

export function resumenSemanal(c) {
    const partes = [], hoy = c.from;
    const diff = c.difference;
    partes.push(c.current.total || c.previous.total
        ? `Esta semana se gastaron ${dinero(c.current.total)}${c.previous.total ? `, ${Math.abs(diff) < 10 ? 'casi lo mismo que' : `${dinero(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que`} la anterior` : ''}`
        : 'Esta semana no hubo gastos registrados');
    if (c.current.categories.length) partes.push(`Lo que más pesó: ${lista(c.current.categories.slice(0, 2).map(cat))}`);
    if (c.paid.length) partes.push(`Se pagaron ${plural(c.paid.length, 'pago fijo', 'pagos fijos')}`);
    if (c.completed.length) partes.push(`Se completaron ${plural(c.completed.length, 'tarea', 'tareas')}${c.completed[0] ? `, como «${c.completed[0].title}»` : ''}`);
    const viene = [...c.upcoming_payments.slice(0, 2).map(p => `${p.name} ${cuando(p.due, hoy)}`), ...c.next_events.slice(0, 2).map(e => `${e.title} ${cuando(e.date, hoy)}`)];
    if (viene.length) partes.push(`Para la próxima semana: ${lista(viene)}`);
    const recommendations = [
        diff > 50 && c.current.categories[0] && `Revisa ${String(c.current.categories[0].name).toLowerCase()}: subió esta semana.`,
        c.pending.length && `Quedan ${plural(c.pending.length, 'tarea pendiente', 'tareas pendientes')} en la agenda.`,
        c.upcoming_payments.length && `Separa ${dinero(c.upcoming_payments.reduce((s, p) => s + (p.amount || 0), 0))} para los pagos de la próxima semana.`,
    ].filter(Boolean).slice(0, 3);
    return { answer: frases(partes), evidence: [`Esta semana: ${dinero(c.current.total)}`, `Semana anterior: ${dinero(c.previous.total)}`,
        `Pagos hechos: ${c.paid.length}`, `Tareas completadas: ${c.completed.length}`], recommendations, caveat: null, ...RUTA };
}

export { nombreMes };
