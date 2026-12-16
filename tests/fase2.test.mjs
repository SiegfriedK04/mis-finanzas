import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, advance, prepararIngresos } from '../server/db.mjs';
import { panamaToday, prepararAncla } from '../server/fechas.mjs';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/api.mjs';
import { sealer } from '../server/auth.mjs';
import { createReminders } from '../server/reminders.mjs';

const tienda = () => openStore(':memory:');

test('El día ancla vuelve después de meses cortos y años no bisiestos', () => {
    let fecha = '2026-01-31';
    for (const dia of [28,31,30,31,30,31,31,30,31,30,31,31,28]) {
        fecha = advance(fecha, 'monthly', null, 31);
        assert.equal(Number(fecha.slice(-2)), dia);
    }
    fecha = '2024-02-29';
    for (let i = 0; i < 4; i++) fecha = advance(fecha, 'yearly', null, 29);
    assert.equal(fecha, '2028-02-29');
});

test('Pagos, recordatorios e ingresos conservan el 31 de enero', () => {
    const s = tienda(), enero = '2026-01-31', febrero = '2026-02-28', marzo = '2026-03-31';
    const base = { name: 'Curso', amount: 5, cadence: 'monthly' };
    const id = s.saveRecurring({ ...base, next_due: enero });
    s.payRecurring(id, { date: enero });
    s.saveRecurring({ ...base, id, next_due: febrero });
    s.payRecurring(id, { date: febrero });
    assert.equal(s.recurring()[0].next_due, marzo);
    const h = createReminders(s);
    const r = h.create('owner', { title: 'Filtro', next_due: enero, every: 1, unit: 'meses' });
    h.done('owner', r.id, enero);
    assert.equal(h.done('owner', r.id, febrero).next_due, marzo);
    s.saveIncomeSource({ ...base, start_date: enero });
    assert.deepEqual(s.incomeSchedule({ from: '2026-03-01', to: marzo }).map(x => x.due), [marzo]);
});

test('Cambiar el inicio bisemanal sustituye solo los depósitos automáticos', t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 1, 12) });
    const s = tienda(), base = { name: 'Ingreso', amount: 500, cadence: 'biweekly' };
    const id = s.saveIncomeSource({ ...base, start_date: '2026-11-06' });
    s.addIncome({ source_id: id, date: '2026-10-01', amount: 30 });
    s.saveIncomeSource({ ...base, id, start_date: '2026-11-13' });
    const filas = s.incomes({ month: '2026-11' });
    assert.deepEqual(filas.map(x => x.date), ['2026-11-27','2026-11-13']);
    assert.equal(s.summary('2026-11').incomesReceived, 1000);
    assert.equal(s.incomes({ month: '2026-10' })[0].auto, 0);
    assert.throws(() => s.db.exec("INSERT INTO income_entry(source_id,person_id,name,amount,date,created) SELECT source_id,person_id,name,amount,date,created FROM income_entry LIMIT 1"), /UNIQUE/);
});

test('La migración avisa y conserva duplicados sin imponer el índice', t => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE income_entry(source_id INTEGER,date TEXT,note TEXT);
        INSERT INTO income_entry VALUES (1,'2026-11-06','Depósito bisemanal programado'),(1,'2026-11-06',NULL)`);
    const aviso = t.mock.method(console, 'warn', () => {});
    prepararIngresos(db);
    assert.equal(aviso.mock.callCount(), 1);
    assert.deepEqual(db.prepare('SELECT auto FROM income_entry ORDER BY rowid').all().map(x => x.auto), [1,0]);
    assert.equal(db.prepare('PRAGMA index_list(income_entry)').all().length, 0);
});

test('Archivar una categoría conserva el gasto en el resumen y la tendencia', () => {
    const s = tienda(), category_id = s.categories()[0].id;
    s.addExpense({ category_id, amount: 25, date: '2026-11-06' });
    const id = s.addExpense({ amount: 5, date: '2026-11-09' });
    s.db.prepare('UPDATE expense SET category_id=NULL WHERE id=?').run(id);
    s.archiveCategory(category_id);
    const mes = s.summary('2026-11');
    assert.equal(mes.total, mes.trend.at(-1).total);
    assert.equal(mes.total, 30);
    assert.equal(mes.cashCommitted, 30);
    assert.equal(mes.realBalance, -30);
    assert.equal(mes.unplanned, 30);
    assert.equal(mes.categories.reduce((n, c) => n + c.spent, 0), 30);
});

for (const orden of ['automático primero', 'pagado primero', 'correo primero', 'borrador primero']) {
    test('Un solo gasto con recibo de Google Play, ' + orden, async () => {
        const store = tienda(), date = '2026-11-06';
        const id = store.saveRecurring({ name: 'Google', amount: 1.99, cadence: 'monthly', next_due: date, auto: true });
        const message = { from: [{ address: 'googleplay-noreply@google.com' }],
            subject: 'Your Google Play Order Receipt from Nov 6, 2026', date,
            text: 'Order number: GPA.1234-5678-9012-34567\nOrder date: Nov 6, 2026 10:00:00 AM EST\nItem Price\nGoogle One 100 GB (Google One) $1.99/month\nTax: $0.00\nTotal: $1.99' };
        const env = { APP_SECRET: 'prueba-local' };
        store.setSetting('gmail', { user: 'prueba', password: sealer(env.APP_SECRET).seal('simulada') });
        const gmail = { fetchReceiptEmails: async () => [{ msgId: 'uno', message }] };
        const app = createApp({ store, env, gmail, ai: { name: 'prueba' } });
        if (orden === 'automático primero') store.chargeDueAutomatically(date);
        if (orden === 'pagado primero') store.payRecurring(id, { date });
        if (orden === 'borrador primero') store.setSetting('autoConfirmExact', false);
        await app.syncGmail();
        store.chargeDueAutomatically(date);
        if (orden === 'borrador primero') store.updateExpense(store.drafts()[0].id, { status: 'confirmed' });
        await app.syncGmail();
        assert.equal(store.expenses().length, 1);
        assert.equal(store.expenses()[0].data.subject, message.subject);
        assert.equal(store.expenses()[0].recurring_id, id);
        assert.equal(store.recurring()[0].next_due, '2026-12-06');
        assert.equal(store.drafts().length, 0);
    });
}

test('Migrar dos veces mantiene el ancla inicial incluso después de febrero', () => {
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE recurring(next_due TEXT); INSERT INTO recurring VALUES ('2026-01-31')");
    prepararAncla(db, 'recurring');
    db.exec("UPDATE recurring SET next_due='2026-02-28'");
    prepararAncla(db, 'recurring');
    assert.equal(db.prepare('SELECT anchor_day FROM recurring').get().anchor_day, 31);
});

test('El recibo conserva la referencia bancaria y no se vuelve a registrar', () => {
    const s = tienda(), base = { date: '2026-11-06', vendor: 'Tienda', amount: 5 };
    const id = s.addExpense({ ...base, source: 'bank', source_key: 'banco:uno', data: { banco: true } });
    const receipt = { ...base, source: 'email', source_key: 'correo:uno', data: { subject: 'Compra', raw: 'texto' } };
    assert.equal(s.attachReceipt(receipt), id);
    assert.equal(s.attachReceipt(receipt), id);
    assert.equal(s.getExpense(id).source_key, 'banco:uno');
    assert.deepEqual(s.getExpense(id).data, { banco: true, subject: 'Compra', receiptKey: 'correo:uno' });
    assert.equal(s.expenses().length, 1);
});

test('Cambiar solo el monto de un ingreso no reescribe los depósitos ya recibidos', t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 1, 12) });
    const s = tienda(), base = { name: 'Salario', amount: 500, cadence: 'biweekly', start_date: '2026-11-06' };
    const id = s.saveIncomeSource(base);
    assert.equal(s.summary('2026-11').incomesReceived, 1000);
    s.saveIncomeSource({ ...base, id, amount: 600 });
    assert.equal(s.summary('2026-11').incomesReceived, 1000);
    assert.deepEqual(s.incomes({ month: '2026-11' }).map(x => x.amount), [500, 500]);
});

test('Deshacer el último pago recupera el vencimiento anclado y el pago anterior', () => {
    const s = tienda(), id = s.saveRecurring({ name: 'Curso', amount: 5, cadence: 'monthly', next_due: '2026-01-31' });
    const a = s.payRecurring(id, { date: '2026-01-30' });
    s.deleteExpense(s.payRecurring(id, { date: '2026-02-27' }));
    assert.equal(s.recurring()[0].next_due, '2026-02-28');
    assert.equal(s.recurring()[0].last_paid, '2026-01-30');
    s.deleteExpense(a);
    assert.equal(s.recurring()[0].next_due, '2026-01-31');
    assert.equal(s.recurring()[0].last_paid, null);
});

test('Al archivar persona y categoría el pago sigue cobrándose en Familia y Otros', () => {
    const s = tienda(), person_id = s.savePerson({ name: 'Prueba' }), category_id = s.saveCategory({ name: 'Clase' });
    s.saveRecurring({ name: 'Curso', amount: 5, cadence: 'monthly', next_due: '2026-01-31', auto: true, person_id, category_id });
    s.archivePerson(person_id);
    s.archiveCategory(category_id);
    assert.equal(s.recurring()[0].person_id, s.people().find(p => p.scope === 'household').id);
    assert.equal(s.recurring()[0].category_id, s.categories().find(c => c.name === 'Otros').id);
    assert.equal(s.chargeDueAutomatically('2026-01-31').count, 1);
});

test('SQLite espera cinco segundos, sincroniza una vez y MCP solo consulta', async t => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'casita-prueba-')), file = join(dir, 'test.db');
    const stores = [];
    t.after(() => { stores.forEach(s => s.db.close()); rmSync(dir, { recursive: true }); });
    const a = openStore(file), b = openStore(file);
    stores.push(a, b);
    a.saveIncomeSource({ name: 'Pago', amount: 5, cadence: 'biweekly', start_date: '2090-01-01' });
    const c = openStore(file, { readOnly: true });
    stores.push(c);
    for (const s of stores) assert.equal(s.db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
    assert.throws(() => c.setSetting('prueba', 1), /readonly/);
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2090, 0, 16, 12) });
    assert.equal(c.summary('2090-01').incomesReceived, 0);
    assert.equal(a.syncDueIncomes(), 2);
    assert.equal(b.syncDueIncomes(), 0);
    assert.equal(c.incomes().length, 2);
});

test('Gmail recupera diez días y drena 100 recibos en dos lecturas', async () => {
    const store = tienda(), env = { APP_SECRET: 'prueba-local' }, inicio = Date.now() - 10 * 864e5;
    store.setSetting('gmail', { user: 'prueba', password: sealer(env.APP_SECRET).seal('simulada') });
    store.setSetting('gmail:lastSync', inicio);
    const lista = Array.from({ length: 100 }, (_, i) => ({ msgId: String(i), message: { subject: 'Oferta', from: [], text: '' } }));
    const gmail = { fetchReceiptEmails: async (_, { days, seen, max }) => {
        assert.ok(days >= 12);
        return lista.filter(x => !seen(x.msgId)).slice(0, max);
    } };
    const app = createApp({ store, env, gmail, ai: { name: 'prueba' } });
    assert.equal((await app.syncGmail()).read, 80);
    assert.equal(store.getSetting('gmail:lastSync'), inicio);
    assert.equal((await app.syncGmail()).read, 20);
    assert.ok(store.getSetting('gmail:lastSync') > inicio);
});

test('El día de Panamá cambia a las cinco UTC, también para gastos sin fecha', t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1, 4, 59, 59) });
    const s = tienda();
    assert.equal(s.getExpense(s.addExpense({ amount: 1 })).date, '2025-12-31');
    t.mock.timers.tick(1000);
    assert.equal(panamaToday(), '2026-01-01');
});

test('Redondear medios centavos es simétrico y conserva cantidades pequeñas', async () => {
    const { round2 } = await import('../server/dinero.mjs');
    for (const [valor, resultado] of [[1.005, 1.01], [10.075, 10.08], [-1.005, -1.01], [1e-7, 0], ['2.674', 2.67]]) {
        assert.equal(round2(valor), resultado);
    }
    const s = tienda();
    assert.equal(s.getExpense(s.addExpense({ amount: 1.005 })).amount, 1.01);
});
