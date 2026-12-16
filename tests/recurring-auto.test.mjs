import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';

const day = '2026-03-15';
const payment = { kind: 'subscription', name: 'Música', amount: 7.35, cadence: 'monthly', next_due: day, auto: true };

function setup(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    return store;
}

test('El cobro es opcional y se puede activar, conservar y desactivar al editar', t => {
    const s = setup(t);
    const column = s.db.prepare('PRAGMA table_info(recurring)').all().find(c => c.name === 'auto');
    assert.equal(column.notnull, 1);
    assert.equal(column.dflt_value, '0');
    const manual = { name: 'Agua', amount: 5, cadence: 'monthly', next_due: day };
    const id = s.saveRecurring(manual);
    assert.equal(s.recurring()[0].auto, 0);
    const saved = s.saveRecurring({ ...manual, id, auto: true }, { includeAuto: true });
    assert.deepEqual(saved, { id, auto: 1 });
    s.saveRecurring({ ...manual, id, name: 'Agua mensual' });
    assert.equal(s.recurring()[0].auto, 1);
    s.saveRecurring({ ...s.recurring()[0], auto: false });
    assert.equal(s.recurring()[0].auto, 0);
    assert.equal(s.chargeDueAutomatically(day).count, 0);
});

test('Cobra en la fecha, confirma el gasto y pasa de pendiente a pagado en el resumen', t => {
    const s = setup(t);
    const person_id = s.people().find(p => p.scope === 'member').id;
    const category_id = s.categoryByName('Suscripciones').id;
    const id = s.saveRecurring({ ...payment, person_id, category_id });
    assert.equal(s.summary('2026-03', person_id).scheduledRecurring, payment.amount);
    assert.deepEqual(s.chargeDueAutomatically(day), {
        day, count: 1, total: payment.amount, items: [{ id, name: payment.name, amount: payment.amount, date: day }],
    });
    const [expense] = s.expenses();
    assert.equal(expense.source, 'recurring');
    assert.equal(expense.status, 'confirmed');
    assert.equal(expense.recurring_id, id);
    assert.equal(expense.source_key, `auto:${id}:${day}`);
    assert.equal(expense.method, 'Cobro automático');
    assert.equal(expense.note, 'Cobro automático');
    assert.equal(expense.vendor, payment.name);
    assert.equal(expense.category_id, category_id);
    assert.equal(expense.person_id, person_id);
    assert.equal(expense.date, day);
    const [r] = s.recurring();
    assert.equal(r.last_paid, day);
    assert.equal(r.next_due, '2026-04-15');
    const summary = s.summary('2026-03', person_id);
    assert.equal(summary.total, payment.amount);
    assert.equal(summary.fixedPaid, payment.amount);
    assert.equal(summary.scheduledRecurring, 0);
    assert.equal(summary.variableSpent, 0);
});

test('Usa el día de Panamá y no cobra antes del vencimiento', t => {
    const s = setup(t);
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-15T04:59:59Z') });
    s.saveRecurring(payment);
    assert.deepEqual(s.chargeDueAutomatically(), { day: '2026-03-14', count: 0, total: 0, items: [] });
    assert.equal(s.recurring()[0].next_due, day);
    assert.equal(s.expenses().length, 0);
    t.mock.timers.tick(1000);
    assert.equal(s.chargeDueAutomatically().count, 1);
});

test('Repetir el cobro o volver a elegir una fecha ya cobrada no duplica el gasto', t => {
    const s = setup(t);
    const id = s.saveRecurring(payment);
    s.chargeDueAutomatically(day);
    const empty = { day, count: 0, total: 0, items: [] };
    assert.deepEqual(s.chargeDueAutomatically(day), empty);
    s.saveRecurring({ ...payment, id });
    assert.deepEqual(s.chargeDueAutomatically(day), empty);
    assert.equal(s.expenses().length, 1);
    assert.equal(s.recurring()[0].next_due, '2026-04-15');
});

test('Recupera tres vencimientos atrasados en sus meses respectivos', t => {
    const s = setup(t);
    const dates = ['2026-01-15', '2026-02-15', day];
    s.saveRecurring({ ...payment, next_due: dates[0] });
    const result = s.chargeDueAutomatically('2026-03-27');
    assert.equal(result.count, 3);
    assert.equal(result.total, 22.05);
    assert.deepEqual(result.items.map(i => i.date), dates);
    assert.deepEqual(s.expenses().map(e => e.date).sort(), dates);
    assert.equal(s.recurring()[0].next_due, '2026-04-15');
    assert.equal(s.recurring()[0].last_paid, day);
});

test('Respeta pagos manuales, pausas, montos no positivos y cobra los pagos reasignados', t => {
    const s = setup(t);
    s.saveRecurring({ ...payment, auto: 0 });
    const paused = s.saveRecurring(payment);
    s.stopRecurring(paused);
    for (const amount of [null, 0, -1]) { s.saveRecurring({ ...payment, amount }); }
    const person_id = s.savePerson({ name: 'Perfil de prueba' });
    const category_id = s.saveCategory({ name: 'Categoría de prueba' });
    const reasignados = [s.saveRecurring({ ...payment, person_id }), s.saveRecurring({ ...payment, category_id })];
    s.archivePerson(person_id);
    s.archiveCategory(category_id);
    const sinCambios = () => s.recurring(true).filter(r => !reasignados.includes(r.id));
    const before = sinCambios();
    assert.deepEqual(s.chargeDueAutomatically(day).items.map(i => i.id), reasignados);
    assert.deepEqual(sinCambios(), before);
    assert.equal(s.expenses().length, 2);
    s.resumeRecurring(paused);
    assert.deepEqual(s.chargeDueAutomatically(day).items.map(i => i.id), [paused]);
});

test('Avanza por semanas y años, incluso desde el 29 de febrero', t => {
    const s = setup(t);
    const weekly = s.saveRecurring({ ...payment, cadence: 'weekly', next_due: '2024-02-22' });
    const yearly = s.saveRecurring({ ...payment, cadence: 'yearly', next_due: '2024-02-29' });
    const result = s.chargeDueAutomatically('2024-02-29');
    assert.equal(result.count, 3);
    assert.equal(s.recurring().find(r => r.id === weekly).next_due, '2024-03-07');
    assert.equal(s.recurring().find(r => r.id === yearly).next_due, '2025-02-28');
});

test('Recupera hasta 12 ciclos por pago y deja los restantes para la siguiente ejecución', t => {
    const s = setup(t);
    s.saveRecurring({ ...payment, cadence: 'daily', next_due: '2026-03-01' });
    s.saveRecurring({ ...payment, cadence: 'custom', custom_days: 2, next_due: '2026-03-13' });
    assert.equal(s.chargeDueAutomatically(day).count, 14);
    assert.equal(s.recurring()[0].next_due, '2026-03-13');
    assert.equal(s.chargeDueAutomatically(day).count, 3);
    assert.equal(new Set(s.expenses().map(e => e.source_key)).size, 17);
});

test('Un error al registrar el segundo pago revierte todo el lote', t => {
    const s = setup(t);
    s.saveRecurring(payment);
    s.saveRecurring({ ...payment, amount: 1e7 + 1 });
    const before = s.recurring();
    assert.throws(() => s.chargeDueAutomatically(day), /monto no es válido/);
    assert.equal(s.expenses().length, 0);
    assert.deepEqual(s.recurring(), before);
});

test('Pagado a mano antes del cobro conserva los datos manuales y evita un segundo gasto', t => {
    const s = setup(t);
    const id = s.saveRecurring(payment);
    const expenseId = s.payRecurring(id, { due: day, date: '2026-03-14', amount: 8 });
    assert.equal(s.chargeDueAutomatically(day).count, 0);
    const expense = s.getExpense(expenseId);
    assert.equal(expense.amount, 8);
    assert.equal(expense.note, 'Suscripción');
    assert.equal(expense.source_key, null);
    assert.equal(expense.recurring_id, id);
});
