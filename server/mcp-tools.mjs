import { round2 } from './dinero.mjs';
import { panamaToday } from './fechas.mjs';
// El servidor stdio usa solo datos compartidos. Sin perfil, hub_profile() devuelve
// NULL y SQLite excluye tareas y eventos privados, incluso en alertas y conteos.
// Los resúmenes internos de la app conservan el perfil autenticado de quien consulta.
const limit = rows => rows.slice(0, 50);
const alertRows = rows => limit(rows).map(({ id, project_id, title, due_date, priority }) =>
    ({ id, project_id, title, due_date, priority }));

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

function addDays(day, amount) {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year, month - 1, date + amount).toLocaleDateString('en-CA');
}

export function createMcpTools(store, { sharedOnly = false } = {}) {
    const queries = {
        monthlySummary({ month = panamaToday().slice(0, 7) } = {}) {
            if (!MONTH.test(month)) { throw new Error('El mes debe usar el formato YYYY-MM'); }
            const summary = store.summary(month);
            return {
                month: summary.month,
                total: summary.total,
                budget: summary.budget,
                remaining: round2((summary.budget - summary.total)),
                incomes_expected: summary.incomesExpected,
                incomes_received: summary.incomesReceived,
                projected_balance: summary.projectedBalance,
                real_balance: summary.realBalance,
                unplanned_spending: summary.unplanned,
                projected_expenses: summary.projectedExpenses,
                scheduled_recurring: summary.scheduledRecurring,
                goal_commitment: summary.goalCommitment,
                goal_saved: summary.goalSaved,
                cash_committed: summary.cashCommitted,
                adjusted_available: summary.cashAvailable,
                categories: limit(summary.categories).map(({ name, spent, count }) => ({ name, spent, count,
                    share_of_income: summary.incomesExpected ? Math.round(spent / summary.incomesExpected * 10000) / 100 : 0 })),
                trend: limit(summary.trend).map(({ month, total }) => ({ month, total })),
            };
        },

        pendingReceipts() {
            // El correo puede quedar tanto en la nota como en los datos del extractor.
            return limit(store.drafts()).map(({ id, date, amount, vendor, source, duplicate }) => ({
                id, date, amount, vendor, source,
                possible_duplicate: duplicate ? { id: duplicate.id, date: duplicate.date, amount: duplicate.amount, vendor: duplicate.vendor } : null,
            }));
        },

        upcomingPayments({ from = panamaToday(), days = 14 } = {}) {
            if (!DAY.test(from)) { throw new Error('La fecha debe usar el formato YYYY-MM-DD'); }
            const span = Math.min(365, Math.max(1, Number(days) || 14));
            const until = addDays(from, span);
            return {
                from,
                until,
                payments: limit(store.recurring()
                    .filter(payment => payment.next_due >= from && payment.next_due <= until))
                    .map(({ id, kind, name, amount, cadence, next_due, last_paid }) => ({ id, kind, name, amount, cadence, next_due, last_paid })),
            };
        },

        projectOverview() {
            return limit(store.projects()).map(({ id, name, target_amount, saved, spent, remaining, progress, monthly_needed, deadline, priority, status, task_count, task_done, task_overdue }) =>
                ({ id, name, target_amount, saved, spent, remaining, progress, monthly_needed, deadline, priority, status, task_count, task_done, task_overdue }));
        },

        householdAgenda({ from = panamaToday(), days = 30 } = {}) {
            if (!DAY.test(from)) { throw new Error('La fecha debe usar el formato YYYY-MM-DD'); }
            const span = Math.min(365, Math.max(1, Number(days) || 30)), until = addDays(from, span);
            const { overdue, today, upcoming, reminders, count } = store.alerts();
            return { from, until, alerts: {
                overdue: alertRows(overdue), today: alertRows(today),
                upcoming: alertRows(upcoming), reminders: alertRows(reminders), count,
            }, events: limit(store.agenda({ from, to: until }))
                .map(({ id, type, title, date, time, amount, project_id, priority }) =>
                    ({ id, type, title, date, time, amount, project_id, priority })) };
        },
    };
    if (!sharedOnly) return queries;
    return Object.fromEntries(Object.entries(queries).map(([name, query]) =>
        [name, input => store.asProfile(null, () => query(input))]));
}
