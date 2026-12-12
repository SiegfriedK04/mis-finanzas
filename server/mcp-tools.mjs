const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const localDay = () => new Date().toLocaleDateString('en-CA');

function addDays(day, amount) {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year, month - 1, date + amount).toLocaleDateString('en-CA');
}

// Read-only operations exposed through MCP. They never return credentials or write to SQLite.
export function createMcpTools(store) {
    return {
        monthlySummary({ month = localDay().slice(0, 7) } = {}) {
            if (!MONTH.test(month)) { throw new Error('El mes debe usar el formato YYYY-MM'); }
            const summary = store.summary(month);
            return {
                month: summary.month,
                total: summary.total,
                budget: summary.budget,
                remaining: Math.round((summary.budget - summary.total) * 100) / 100,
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
                categories: summary.categories.map(({ name, spent, count }) => ({ name, spent, count,
                    share_of_income: summary.incomesExpected ? Math.round(spent / summary.incomesExpected * 10000) / 100 : 0 })),
                trend: summary.trend,
            };
        },

        pendingReceipts() {
            return store.drafts().map(({ id, date, amount, vendor, note, source, data, duplicate }) => ({
                id, date, amount, vendor, note, source,
                read_by: data?.by || null,
                summary: data?.summary || null,
                possible_duplicate: duplicate ? { id: duplicate.id, date: duplicate.date, amount: duplicate.amount, vendor: duplicate.vendor } : null,
            }));
        },

        upcomingPayments({ from = localDay(), days = 14 } = {}) {
            if (!DAY.test(from)) { throw new Error('La fecha debe usar el formato YYYY-MM-DD'); }
            const span = Math.min(365, Math.max(1, Number(days) || 14));
            const until = addDays(from, span);
            return {
                from,
                until,
                payments: store.recurring()
                    .filter(payment => payment.next_due >= from && payment.next_due <= until)
                    .map(({ id, kind, name, amount, cadence, next_due, last_paid }) => ({ id, kind, name, amount, cadence, next_due, last_paid })),
            };
        },

        projectOverview() {
            return store.projects().map(({ id, name, target_amount, saved, spent, remaining, progress, monthly_needed, deadline, priority, status, task_count, task_done, task_overdue }) =>
                ({ id, name, target_amount, saved, spent, remaining, progress, monthly_needed, deadline, priority, status, task_count, task_done, task_overdue }));
        },

        householdAgenda({ from = localDay(), days = 30 } = {}) {
            if (!DAY.test(from)) { throw new Error('La fecha debe usar el formato YYYY-MM-DD'); }
            const span = Math.min(365, Math.max(1, Number(days) || 30)), until = addDays(from, span);
            return { from, until, alerts: store.alerts(), events: store.agenda({ from, to: until }) };
        },
    };
}
