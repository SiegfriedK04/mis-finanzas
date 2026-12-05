import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createMcpTools } from '../server/mcp-tools.mjs';

test('MCP read-only tools return summaries, drafts and upcoming payments', () => {
    const store = openStore(':memory:');
    const tools = createMcpTools(store);
    const groceries = store.categoryByName('Supermercado');
    store.setBudget(groceries.id, 300);
    store.addExpense({ date: '2026-12-02', amount: 42.50, vendor: 'Supermercado', category_id: groceries.id });
    store.addExpense({ date: '2026-12-03', amount: 15, vendor: 'Recibo pendiente', status: 'draft', source: 'gmail', data: { by: 'IA', summary: 'Compra por revisar' } });
    store.saveRecurring({ kind: 'bill', name: 'Internet', amount: 35, cadence: 'monthly', next_due: '2026-12-10' });
    const project = store.saveProject({ name: 'Viaje', target_amount: 1000, deadline: '2027-02-01' });
    store.addContribution(project, { amount: 250, date: '2026-12-01' });
    store.saveTask({ project_id: project, title: 'Reservar hotel', due_date: '2026-12-12' });

    const summary = tools.monthlySummary({ month: '2026-12' });
    assert.equal(summary.total, 42.5);
    assert.equal(summary.budget, 300);
    assert.equal(summary.remaining, 257.5);
    assert.equal(tools.pendingReceipts().length, 1);
    assert.deepEqual(tools.upcomingPayments({ from: '2026-12-01', days: 14 }).payments.map(x => x.name), ['Internet']);
    assert.equal(tools.upcomingPayments({ from: '2026-12-11', days: 14 }).payments.length, 0);
    assert.equal(tools.projectOverview()[0].progress, 25);
    assert.deepEqual(tools.householdAgenda({ from: '2026-12-01', days: 14 }).events.map(e => e.type), ['payment', 'task']);
    store.db.close();
});
