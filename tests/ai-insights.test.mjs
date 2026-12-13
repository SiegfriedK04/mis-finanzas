import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { createInsights } from '../server/ai-insights.mjs';

const date = '2026-11-30'; // lunes
const now = () => Date.parse('2026-12-01T04:59:59Z');
function setup(t, respond) {
    const store = openStore(':memory:'), calls = [];
    t.after(() => store.db.close());
    const generate = async request => {
        calls.push(request);
        return respond ? respond(request) : { answer: 'Resultado ' + calls.length, evidence: [], recommendations: [],
            caveat: null, model: 'simulado', route: 'local', provider: 'prueba' };
    };
    const insights = createInsights({ store, generate, now });
    const rows = () => store.db.prepare('SELECT * FROM ai_insight ORDER BY id').all();
    return { store, insights, calls, rows };
}

test('El diario usa Panamá, incluye hoy y ayer, y separa los siete días siguientes', async t => {
    const { store, insights, calls } = setup(t);
    store.addIncome({ name: 'Sueldo', amount: 150, date });
    store.addExpense({ date, amount: 12.25 });
    store.addExpense({ date, amount: 90, status: 'draft' });
    store.addExpense({ date: '2026-11-29', amount: 7.75 });
    store.saveRecurring({ name: 'Agua', cadence: 'weekly', next_due: date, amount: 10 });
    store.saveRecurring({ name: 'Luz', cadence: 'monthly', next_due: '2026-12-08', amount: 20 });
    store.saveCalendarEvent({ title: 'Cita', date });
    const project_id = store.saveProject({ name: 'Casa', target_amount: 200 });
    store.saveTask({ project_id, title: 'Pintar', due_date: date });
    await insights.daily('owner');
    const c = calls[0].context;
    assert.equal(c.date, date);
    assert.equal(c.today.total, 12.25);
    assert.equal(c.yesterday.total, 7.75);
    assert.equal(c.daily_available, 120);
    assert.deepEqual(c.due_today.map(p => p.name), ['Agua']);
    assert.deepEqual(c.upcoming_payments.map(p => p.due), ['2026-12-07']);
    assert.deepEqual(c.agenda.map(e => e.title), ['Cita', 'Pintar']);
    await insights.daily('owner', { date: '2026-11-29' });
    assert.equal(calls[1].context.daily_available, 60);
});

test('La semana cruza de mes y cuenta gastos, pagos, tareas y eventos en sus fechas', async t => {
    const { store, insights, calls } = setup(t);
    for (const [day, amount] of [['2026-11-22', 90], ['2026-11-23', 5], ['2026-11-29', 10],
        [date, 8], ['2026-12-06', 20], ['2026-12-07', 99]]) store.addExpense({ date: day, amount });
    const id = store.saveRecurring({ name: 'Gas', cadence: 'weekly', next_due: date, amount: 4 });
    store.payRecurring(id, { date });
    const project_id = store.saveProject({ name: 'Casa', target_amount: 100 });
    store.saveTask({ title: 'Pendiente', project_id, due_date: date });
    for (const [title, stamp] of [['Lista', '2026-12-07T04:59Z'], ['Otra', '2026-12-07T05:00Z']]) {
        const task = store.saveTask({ title, project_id, status: 'done' });
        store.db.prepare('UPDATE project_task SET completed_at=? WHERE id=?').run(Date.parse(stamp), task);
    }
    for (const day of ['2026-12-06', '2026-12-07', '2026-12-13', '2026-12-14'])
        store.saveCalendarEvent({ title: 'Cita', date: day });
    await insights.weekly('owner', { date: '2026-12-06' });
    const c = calls[0].context;
    assert.deepEqual([c.from, c.to], [date, '2026-12-06']);
    assert.deepEqual([c.current.total, c.previous.total, c.difference], [32, 15, 17]);
    assert.equal(c.current.categories[0].spent, 28);
    assert.deepEqual(c.paid, [{ name: 'Gas', amount: 4, date }]);
    assert.equal(c.upcoming_payments[0].due, '2026-12-07');
    assert.deepEqual(c.completed, [{ title: 'Lista', date: '2026-12-06' }]);
    assert.deepEqual(c.pending.map(x => x.title), ['Pendiente']);
    assert.deepEqual(c.next_events.map(e => e.date), ['2026-12-07', '2026-12-13']);
});

test('La privacidad se aplica a títulos, tareas terminadas y conteos de proyectos', async t => {
    const { store, insights, calls } = setup(t);
    const project_id = store.saveProject({ name: 'Casa', target_amount: 100 });
    store.asProfile('member', () => {
        store.saveCalendarEvent({ title: 'Consulta privada', date, isPrivate: true });
        store.saveTask({ title: 'Tarea privada', project_id, due_date: date, isPrivate: true });
        const id = store.saveTask({ title: 'Terminada privada', project_id, status: 'done', isPrivate: true });
        store.db.prepare('UPDATE project_task SET completed_at=? WHERE id=?').run(now(), id);
    });
    for (const profile of ['owner', 'member']) {
        await insights.daily(profile);
        await insights.weekly(profile);
        const visible = profile === 'member';
        assert.equal(calls.at(-2).context.agenda.length, visible ? 2 : 0);
        assert.equal(calls.at(-1).context.completed.length, visible ? 1 : 0);
        assert.equal(calls.at(-1).context.pending.length, visible ? 1 : 0);
        assert.equal(insights.contextFor(profile, 'agenda').agenda.length, visible ? 2 : 0);
        assert.equal(insights.contextFor(profile, 'proyectos').projects[0].task_count, visible ? 2 : 0);
    }
});

test('La caché distingue perfil, período, módulo y tipo, y solo guarda el resultado', async t => {
    const { insights, calls, rows } = setup(t);
    const first = await insights.daily('owner');
    assert.deepEqual(await insights.daily('owner', { date }), first);
    const fresh = await insights.daily('owner', { force: true });
    assert.notDeepEqual(first, fresh);
    assert.deepEqual(JSON.parse(rows()[0].payload), fresh);
    await insights.daily('member');
    await insights.weekly('owner', { date: '2026-12-06' });
    await insights.weekly('owner', { date });
    await insights.analyze('owner', 'agenda');
    await insights.analyze('owner', 'agenda', { month: '2026-11' });
    await insights.analyze('owner', 'agenda', { month: '2026-12' });
    await insights.analyze('owner', 'gastos');
    assert.equal(calls.length, 7);
    assert.deepEqual(rows().map(r => r.period), [date, date, date, '2026-11', '2026-12', '2026-11']);
});

test('Los fallos se propagan y conservan la última respuesta válida', async t => {
    const error = Error('Fallo simulado');
    let fail = true;
    const { insights, rows } = setup(t, () => {
        if (fail) throw error;
        return { answer: 'Bien' };
    });
    await assert.rejects(insights.daily('owner'), e => e === error);
    assert.equal(rows().length, 0);
    fail = false;
    await insights.daily('owner');
    fail = true;
    await assert.rejects(insights.daily('owner', { force: true }), e => e === error);
    assert.deepEqual(await insights.daily('owner'), { answer: 'Bien' });
});

test('Cancelar antes o durante la llamada impide guardar la respuesta', async t => {
    const controller = new AbortController();
    const { insights, rows, calls } = setup(t, ({ signal }) => {
        assert.equal(signal, controller.signal);
        controller.abort();
        return { answer: 'Tarde' };
    });
    const options = { signal: controller.signal };
    await assert.rejects(insights.weekly('owner', options), { code: 'interrupted' });
    await assert.rejects(insights.daily('owner', options), { code: 'interrupted' });
    assert.equal(calls.length, 1);
    assert.equal(rows().length, 0);
});

test('Los siete análisis excluyen ajustes, metadatos, notas, enlaces y datos de red', async t => {
    const { store, insights, calls } = setup(t);
    store.setSetting('secret', 'oculto');
    store.addExpense({ date, amount: 5, data: { password: 'oculto' }, note: 'token' });
    store.saveCalendarEvent({ title: '192.168.1.1', description: 'oculto', date });
    store.addIncome({ name: 'Sueldo', date, amount: 100, note: 'oculto' });
    const list = store.addList({ name: 'Mercado' });
    store.addItem(list, { name: 'Arroz', price: 3, url: 'https://example.org/oculto' });
    assert.deepEqual(insights.modules().map(m => m.id), ['resumen','ingresos','gastos','presupuesto','compras','agenda','proyectos']);
    for (const { id } of insights.modules()) {
        await insights.analyze('owner', id);
        assert.deepEqual(calls.at(-1).context, insights.contextFor('owner', id, { date }));
    }
    assert.equal(insights.contextFor('owner', 'compras').shopping_lists[0].estimated, 3);
    assert.equal(insights.contextFor('owner', 'ingresos').incomes_received, 100);
    await insights.daily('owner');
    await insights.weekly('owner');
    for (const { context } of calls) assert.doesNotMatch(JSON.stringify(context), /password|token|secret|oculto|192\.168|https:/i);
});

test('Se rechazan módulos y períodos inválidos antes de generar', async t => {
    const { insights, calls } = setup(t);
    await assert.rejects(insights.daily('owner', { date: '2026-02-30' }), /Fecha/);
    await assert.rejects(insights.analyze('owner', 'agenda', { month: '2026-13' }), /Mes/);
    assert.throws(() => insights.contextFor('owner', 'desconocido'), /Módulo/);
    assert.equal(calls.length, 0);
});
