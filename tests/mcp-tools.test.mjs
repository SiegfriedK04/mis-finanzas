import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createMcpTools } from '../server/mcp-tools.mjs';

const date = '2020-01-01';
function setup(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    return { store, tools: createMcpTools(store, { sharedOnly: true }) };
}

test('MCP excluye ambos perfiles en agenda, alertas y conteos incluso dentro de una sesión', t => {
    const { store, tools } = setup(t);
    const project_id = store.saveProject({ name: 'Casa', target_amount: 100 });
    store.saveTask({ project_id, title: 'Compartida', due_date: date, description: 'texto reservado' });
    for (const profile of ['member', 'owner']) {
        store.asProfile(profile, () => {
            store.saveTask({ project_id, title: 'Privada', due_date: date, isPrivate: true });
            store.saveCalendarEvent({ title: 'Privado', date, isPrivate: true });
            assert.equal(store.agenda().length, 3);
            const agenda = tools.householdAgenda({ from: date });
            assert.deepEqual(agenda.events.map(e => e.title), ['Compartida']);
            assert.equal(agenda.alerts.count, 1);
            assert.doesNotMatch(JSON.stringify(agenda), /Privad|reservado|private_for/);
            assert.equal(tools.projectOverview()[0].task_count, 1);
        });
    }
});

test('MCP solo publica campos básicos del borrador sin contenido del correo', t => {
    const { store, tools } = setup(t);
    const raw = 'contenido de prueba';
    const id = store.addExpense({ date, amount: 3, vendor: 'Tienda', source: 'email', status: 'draft',
        note: raw, source_key: raw, data: { raw, by: raw, summary: raw, token: raw } });
    assert.deepEqual(tools.pendingReceipts(), [
        { id, date, amount: 3, vendor: 'Tienda', source: 'email', possible_duplicate: null }
    ]);
});

test('MCP limita cada lista a 50 filas y conserva los totales', t => {
    const { store, tools } = setup(t);
    for (let i = 1; i <= 51; i++) {
        const name = 'Prueba ' + i;
        const project_id = store.saveProject({ name, target_amount: 100 });
        store.saveTask({ project_id, title: name, due_date: date });
        store.saveCategory({ name });
        store.addExpense({ date, vendor: name, amount: i, status: 'draft' });
        store.saveRecurring({ kind: 'bill', name, amount: i, cadence: 'monthly', next_due: date });
    }
    const { alerts, events } = tools.householdAgenda({ from: date });
    assert.equal(alerts.count, 51);
    for (const rows of [events, alerts.overdue, tools.pendingReceipts(), tools.projectOverview(),
        tools.upcomingPayments({ from: date }).payments, tools.monthlySummary({ month: '2020-01' }).categories]) {
        assert.equal(rows.length, 50);
    }
});
