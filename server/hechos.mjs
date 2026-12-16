import { round2 } from './dinero.mjs';
import { panamaToday } from './fechas.mjs';
import { createMcpTools } from './mcp-tools.mjs';
const addDays = (day, amount) => { const [y,m,d]=day.split('-').map(Number); return new Date(y,m-1,d+amount).toLocaleDateString('en-CA'); };
const previousMonth = (month) => {
    const [year, value] = month.split('-').map(Number);
    return new Date(year, value - 2, 1).toLocaleDateString('en-CA').slice(0, 7);
};

export function compactContext(store, month) {
    const tools = createMcpTools(store), rawCurrent = tools.monthlySummary({ month }), rawBefore = tools.monthlySummary({ month: previousMonth(month) });
    const relevant = value => ({ month:value.month,total:value.total,incomes_expected:value.incomes_expected,incomes_received:value.incomes_received,
        real_balance:value.real_balance,scheduled_recurring:value.scheduled_recurring,goal_commitment:value.goal_commitment,goal_saved:value.goal_saved,
        cash_committed:value.cash_committed,available:value.adjusted_available,categories:value.categories,trend:value.trend });
    const current=relevant(rawCurrent), before=relevant(rawBefore);
    const today = panamaToday(), day = Number(today.slice(8, 10)), lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    const isCurrent = month === today.slice(0, 7), remainingDays = isCurrent ? Math.max(1, lastDay - day + 1) : null;
    const free = current.adjusted_available;
    return {
        generated_at: today,
        month,
        current,
        previous_month: before,
        indicators: {
            available: free,
            real_balance: current.real_balance,
            expected_income: current.incomes_expected,
            received_income: current.incomes_received,
            recurring_commitments: current.scheduled_recurring,
            goal_commitment: current.goal_commitment,
            remaining_days: remainingDays,
            daily_available: remainingDays && free > 0 ? round2(free / remainingDays) : null,
            projected_total: isCurrent && day > 0 ? round2(current.total / day * lastDay) : current.total,
        },
        upcoming_payments: tools.upcomingPayments({ from: today, days: 14 }),
        projects: tools.projectOverview(),
        agenda: tools.householdAgenda({ from: today, days: 14 }),
        shopping_lists: store.lists().map(list => ({ name: list.name, repeatable: !!list.repeatable, pending: list.items.filter(item => !item.done).length,
            estimated: round2(list.items.filter(item => !item.done).reduce((sum, item) => sum + (item.price || 0), 0)) })),
    };
}

// Datos resumidos para que el modelo de respaldo converse. Solo totales: sin movimientos, comercios ni cuentas.
// detallado=false (para Claude en la nube) quita además los nombres de pagos y eventos.
export function hechosGenerales(store, month, { detallado = true } = {}) {
    const c = compactContext(store, month), today = panamaToday();
    const datos = {
        hoy: today, mes: month,
        gastado_en_el_mes_hasta_hoy: c.current.total, presupuesto_del_mes: store.summary(month).budget, gastado_el_mes_pasado_completo: c.previous_month.total,
        gastado_por_categoria_este_mes: (c.current.categories || []).filter(x => x.spent > 0).slice(0, 6).map(({ name, spent }) => ({ categoria: name, gastado: spent })),
        disponible_para_gastar_lo_que_queda_del_mes: c.indicators.available, disponible_por_dia: c.indicators.daily_available, dias_que_faltan_del_mes: c.indicators.remaining_days,
        gasto_total_estimado_al_cerrar_el_mes: c.indicators.projected_total, ingresos_previstos_del_mes: c.indicators.expected_income, ingresos_recibidos_hasta_hoy: c.current.incomes_received,
        pagos_fijos_proximos_14_dias: { cantidad: c.upcoming_payments.payments.length, total: round2(c.upcoming_payments.payments.reduce((s, p) => s + (p.amount || 0), 0)) },
        articulos_pendientes_en_listas_de_compras: c.shopping_lists.reduce((n, l) => n + l.pending, 0),
    };
    if (detallado) {
        datos.pagos_fijos_proximos_14_dias.detalle = c.upcoming_payments.payments.slice(0, 6).map(p => ({ nombre: p.name, monto: p.amount, fecha: p.next_due }));
        datos.agenda_proximos_7_dias = (c.agenda.events || []).filter(e => e.date <= addDays(today, 7)).slice(0, 6).map(e => ({ titulo: e.title, fecha: e.date, hora: e.time || null }));
    }
    return datos;
}
