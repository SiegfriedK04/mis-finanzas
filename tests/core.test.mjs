import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, advance } from '../server/db.mjs';
import { combineDgi, parseDgiXml, receiptHeader, templateReceipt, knownVendor, pickPdf } from '../server/rules.mjs';
import { readEmailReceipt, draftOf } from '../server/receipts.mjs';
import { forOpenAI, jsonOf } from '../server/codex.mjs';
import { hashPassword, checkPassword, sealer } from '../server/auth.mjs';

const fresh = () => openStore(':memory:');

test('advance: next due date by cadence, month ends kept', () => {
    assert.equal(advance('2026-01-31', 'monthly'), '2026-02-28');
    assert.equal(advance('2026-11-15', 'monthly'), '2026-12-15');
    assert.equal(advance('2026-12-20', 'quarterly'), '2027-03-20');
    assert.equal(advance('2026-11-26', 'weekly'), '2026-12-03');
    assert.equal(advance('2024-02-29', 'yearly'), '2025-02-28');
    assert.equal(advance('2026-12-01', 'biweekly'), '2026-12-15');
    assert.equal(advance('2026-12-01', 'custom', 10), '2026-12-11');
});

test('expenses: manual add, month summary against budgets, trend', () => {
    const s = fresh();
    const sup = s.categoryByName('Supermercado').id;
    s.setBudget(sup, 300);
    s.addExpense({ date: '2026-11-03', amount: 120.456, vendor: 'Super 99', category_id: sup });
    s.addExpense({ date: '2026-11-10', amount: 80, vendor: 'Riba Smith', category_id: sup });
    s.addExpense({ date: '2026-10-10', amount: 50, vendor: 'Riba Smith', category_id: sup });
    const m = s.summary('2026-11');
    const row = m.categories.find(c => c.id === sup);
    assert.equal(row.spent, 200.46);
    assert.equal(row.budget, 300);
    assert.equal(m.total, 200.46);
    assert.deepEqual(m.trend.slice(-2).map(t => t.total), [50, 200.46]);
    s.setBudget(sup, 250, '2026-11');
    assert.equal(s.summary('2026-11').categories.find(c => c.id === sup).budget, 250);
    assert.equal(s.summary('2026-12').categories.find(c => c.id === sup).budget, 300);
    assert.throws(() => s.addExpense({ date: '2026-11-03', vendor: 'x' }), /monto/);
});

test('household income: people, expected income and real/projected balances stay separate', () => {
    const s = fresh(), people = s.people();
    const family = people.find(p => p.scope === 'household'), gabriel = people.find(p => p.name === 'Gabriel');
    assert.ok(family && gabriel);
    const groceries = s.categoryByName('Supermercado').id;
    s.setBudget(groceries, 700);
    const source = s.saveIncomeSource({ name: 'Salario', person_id: gabriel.id, amount: 1200, cadence: 'monthly', start_date: '2026-12-01' });
    s.addIncome({ source_id: source, date: '2026-12-02' });
    s.addExpense({ date: '2026-12-03', amount: 10, vendor: 'Compra puntual', person_id: gabriel.id });
    s.saveProject({ name: 'Meta familiar', target_amount: 3000, monthly_commitment: 200, person_id: family.id });
    const all = s.summary('2026-12', family.id), personal = s.summary('2026-12', gabriel.id);
    assert.equal(all.incomesExpected, 1200);
    assert.equal(all.incomesReceived, 1200);
    assert.equal(all.projectedBalance, 500);
    assert.equal(all.realBalance, 1190);
    assert.equal(all.goalCommitment, 200);
    assert.equal(all.adjustedProjectedBalance, 290);
    assert.equal(personal.total, 10);
    assert.equal(s.incomes({ month: '2026-12', person_id: gabriel.id }).length, 1);
});

test('biweekly income is registered once and appears every 14 days in the agenda', () => {
    const s = openStore(':memory:');
    const gabriel = s.people().find(p => p.name === 'Gabriel');
    const source = s.saveIncomeSource({ name: 'Salario', person_id: gabriel.id, amount: 600, cadence: 'biweekly', start_date: '2026-12-03' });
    s.syncDueIncomes('2026-12-20', source);
    const entries = s.incomes({ month: '2026-12', person_id: gabriel.id }).filter(x => x.source_id === source);
    assert.deepEqual(entries.map(x => x.date).sort(), ['2026-12-03', '2026-12-17']);
    s.syncDueIncomes('2026-12-20', source);
    assert.equal(s.incomes({ month: '2026-12', person_id: gabriel.id }).filter(x => x.source_id === source).length, 2);
    const scheduled = s.agenda({ from: '2026-12-01', to: '2027-01-05' }).filter(x => x.type === 'income');
    assert.deepEqual(scheduled.map(x => x.date), ['2026-12-03', '2026-12-17', '2026-12-31']);
    assert.ok(scheduled.every(x => x.amount === 600));
    const first = s.incomes({ month: '2026-12', person_id: gabriel.id }).find(x => x.date === '2026-12-03');
    s.deleteIncome(first.id);
    s.syncDueIncomes('2026-12-20', source);
    assert.deepEqual(s.incomes({ month: '2026-12', person_id: gabriel.id }).filter(x => x.source_id === source).map(x => x.date), ['2026-12-17']);
    assert.equal(s.expectedIncome('2026-12', gabriel.id), 1200);
    assert.deepEqual(s.agenda({ from: '2026-12-01', to: '2027-01-05' }).filter(x => x.type === 'income').map(x => x.date), ['2026-12-17', '2026-12-31']);
});

test('personal budgets, pending recurring expenses and goal savings adjust availability', () => {
    const s = fresh(), family = s.people().find(p => p.scope === 'household'), gabriel = s.people().find(p => p.name === 'Gabriel');
    const groceries = s.categoryByName('Supermercado').id;
    s.setBudget(groceries, 300, null, gabriel.id);
    s.saveIncomeSource({ name: 'Salario', person_id: gabriel.id, amount: 1200, cadence: 'monthly', start_date: '2026-12-01' });
    s.saveRecurring({ kind: 'bill', name: 'Alquiler', person_id: gabriel.id, amount: 500, cadence: 'monthly', next_due: '2026-12-15', category_id: s.categoryByName('Servicios de la casa').id });
    s.saveProject({ name: 'Viaje', person_id: gabriel.id, target_amount: 3000, deadline: '2027-10-01', monthly_commitment: 200 });
    const personal = s.summary('2026-12', gabriel.id), all = s.summary('2026-12', family.id);
    assert.equal(personal.budget, 300);
    assert.equal(personal.scheduledRecurring, 500);
    assert.equal(personal.projectedExpenses, 800);
    assert.equal(personal.goalCommitment, 200);
    assert.equal(personal.adjustedProjectedBalance, 200);
    assert.equal(all.goalCommitment, 200);
});

test('drafts: same email twice is one draft; confirming moves a matching bill on', () => {
    const s = fresh();
    s.saveRecurring({ kind: 'bill', name: 'Naturgy', amount: 60, cadence: 'monthly', next_due: '2026-11-20' });
    const id = s.addExpense({ date: '2026-11-18', amount: 64.1, vendor: 'Naturgy', status: 'draft', source: 'email', source_key: 'msg:<a@b>' });
    assert.equal(s.addExpense({ date: '2026-11-18', amount: 64.1, vendor: 'Naturgy', status: 'draft', source: 'email', source_key: 'msg:<a@b>' }), null);
    assert.equal(s.drafts().length, 1);
    s.updateExpense(id, { status: 'confirmed' });
    assert.equal(s.drafts().length, 0);
    assert.equal(s.recurring()[0].next_due, '2026-12-20');
});

test('possible duplicate: same amount and vendor within 3 days', () => {
    const s = fresh();
    s.addExpense({ date: '2026-11-05', amount: 25.5, vendor: 'PedidosYa' });
    const id = s.addExpense({ date: '2026-11-06', amount: 25.5, vendor: 'PedidosYa Market', status: 'draft' });
    assert.ok(s.drafts().find(d => d.id === id).duplicate);
});

test('shopping list: ticked items become one expense and leave the list', () => {
    const s = fresh();
    const l = s.addList('Súper');
    const a = s.addItem(l, { name: 'Leche', price: 2.5 }), b = s.addItem(l, { name: 'Pan', price: 1.75 });
    s.addItem(l, { name: 'Huevos' });
    s.updateItem(a, { done: true }); s.updateItem(b, { done: true });
    const id = s.checkout(l, { vendor: 'Super 99', date: '2026-11-26' });
    const e = s.getExpense(id);
    assert.equal(e.amount, 4.25);
    assert.equal(e.category_id, s.categoryByName('Supermercado').id);
    assert.deepEqual(s.lists()[0].items.map(i => i.name), ['Huevos']);
    assert.throws(() => s.checkout(l, {}), /Marca primero/);
});

test('repeatable shopping lists keep details, reset after checkout and can be duplicated', () => {
    const s = fresh();
    const l = s.addList({ name: 'PriceSmart mensual', repeatable: true });
    const item = s.addItem(l, { name: 'Papel toalla', qty: '2 paquetes', price: 18.5, url: 'https://example.com/papel', note: 'Marca habitual' });
    s.updateItem(item, { done: true });
    s.checkout(l, { vendor: 'PriceSmart', date: '2026-12-05' });
    const kept = s.lists()[0];
    assert.equal(kept.repeatable, 1);
    assert.equal(kept.items[0].done, 0);
    assert.equal(kept.items[0].url, 'https://example.com/papel');
    assert.equal(kept.items[0].note, 'Marca habitual');
    const copy = s.duplicateList(l, { name: 'PriceSmart enero' });
    assert.equal(s.lists().find(x => x.id === copy).items[0].name, 'Papel toalla');
    assert.throws(() => s.addItem(l, { name: 'Raro', url: 'javascript:alert(1)' }), /enlace/);
});

test('recurring: "Pagado" records the expense and moves the date', () => {
    const s = fresh();
    const r = s.saveRecurring({ kind: 'subscription', name: 'Netflix', amount: 15.49, cadence: 'monthly', next_due: '2026-11-30' });
    s.payRecurring(r, { date: '2026-11-30' });
    assert.equal(s.recurring()[0].next_due, '2026-12-30');
    assert.equal(s.expenses({ month: '2026-11' })[0].amount, 15.49);
    assert.equal(s.expenses({ month: '2026-11' })[0].category_id, s.categoryByName('Suscripciones').id);
    s.stopRecurring(r);
    assert.equal(s.recurring().length, 0);
    assert.equal(s.recurring(true)[0].active, 0);
    s.resumeRecurring(r);
    assert.equal(s.recurring().length, 1);
});

test('recurring: lo vencido de meses anteriores sin pagar cuenta en el mes en curso como atrasado', () => {
    const s = fresh();
    const mes = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' }).slice(0, 7);
    const [y, m] = mes.split('-').map(Number);
    const antes = new Date(Date.UTC(y, m - 3, 10)).toISOString().slice(0, 10);   // hace dos meses, día 10
    s.saveRecurring({ kind: 'bill', name: 'Internet', amount: 40, cadence: 'monthly', next_due: antes });
    const actual = s.summary(mes);
    const atrasados = actual.scheduledPayments.filter(p => p.overdue);
    assert.equal(atrasados.length, 2);                              // los dos meses sin pagar
    assert.equal(actual.scheduledPayments.filter(p => !p.overdue).length, 1);   // y el de este mes
    assert.equal(actual.scheduledRecurring, 120);
    // un mes pasado se ve como fue: sin arrastrar atrasos
    const pasado = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
    assert.ok(s.summary(pasado).scheduledPayments.every(p => !p.overdue));
});

test('projects: contributions, tasks, linked spending and agenda stay consistent', () => {
    const s = fresh();
    const project = s.saveProject({ name: 'Renovar la cocina', description: 'Proyecto familiar', target_amount: 3000, deadline: '2027-06-30', priority: 'high' });
    s.addContribution(project, { amount: 450, date: '2026-12-01', note: 'Ahorro inicial' });
    const task = s.saveTask({ project_id: project, title: 'Solicitar tres cotizaciones', due_date: '2026-12-10', reminder_days: 3, priority: 'high' });
    s.addExpense({ date: '2026-12-02', amount: 35, vendor: 'Ferretería', project_id: project });
    const p = s.getProject(project);
    assert.equal(p.saved, 450);
    assert.equal(p.spent, 35);
    assert.equal(p.progress, 15);
    assert.equal(p.tasks[0].reminder_days, 3);
    assert.deepEqual(s.agenda({ from: '2026-12-01', to: '2027-06-30' }).map(e => e.type), ['task', 'project']);
    s.saveTask({ ...p.tasks[0], id: task, project_id: project, status: 'done' });
    assert.equal(s.getProject(project).task_done, 1);
});

test('agenda: personal events and source events can be created and edited', () => {
    const s = openStore(':memory:');
    const project = s.saveProject({ name: 'Viaje', target_amount: 1000, deadline: '2027-02-10' });
    const task = s.saveTask({ project_id: project, title: 'Reservar hotel', due_date: '2027-01-15' });
    const event = s.saveCalendarEvent({ title: 'Cita familiar', description: 'Llevar documentos', date: '2027-01-12', time: '09:30', color: '#ff9f0a' });
    assert.deepEqual(s.agenda({ from: '2027-01-01', to: '2027-02-28' }).map(e => e.type), ['event', 'task', 'project']);
    s.updateAgendaEntry('event', event, { title: 'Cita médica', description: '', date: '2027-01-13', time: '10:00', color: '#007aff' });
    s.updateAgendaEntry('task', task, { title: 'Confirmar hotel', description: 'Llamar antes', date: '2027-01-20' });
    const rows = s.agenda({ from: '2027-01-01', to: '2027-01-31' });
    assert.equal(rows[0].title, 'Cita médica');
    assert.equal(rows[0].time, '10:00');
    assert.equal(rows[1].title, 'Confirmar hotel');
    s.deleteCalendarEvent(event);
    assert.deepEqual(s.agenda({ from: '2027-01-01', to: '2027-01-19' }), []);
});

const DGI = (iDoc, total, items = '') => `<?xml version="1.0"?><rFE xmlns="http://dgi-fep.mef.gob.pa"><dId>FE01-${iDoc}-${total}</dId><gDGen><iDoc>${iDoc}</iDoc><dNroDF>0001</dNroDF><dPtoFacDF>001</dPtoFacDF><dFechaEm>2026-11-02T10:00:00-05:00</dFechaEm>
  <gEmis><gRucEmi><dRuc>155-1-2</dRuc></gRucEmi><dNombEm>CABLE &amp; WIRELESS PANAMA</dNombEm></gEmis></gDGen>${items}<gTot><dTotNeto>${total}</dTotNeto><dVTot>${total}</dVTot></gTot></rFE>`;
test('DGI e-invoice: invoice minus credit note, known vendor and kind', () => {
    const inv = parseDgiXml(DGI('01', '78.56', '<gItem><dDescProd>Plan Internet 100 Mbps</dDescProd><dCantCodInt>1</dCantCodInt><gPrecios><dValTotItem>78.56</dValTotItem></gPrecios></gItem>'));
    const cn = parseDgiXml(DGI('04', '1.12'));
    const r = combineDgi([inv, cn]);
    assert.equal(r.total, 77.44);
    assert.equal(r.items.at(-1).price, -1.12);
    assert.deepEqual(knownVendor(r.issuer), { vendor: 'Cable & Wireless Panamá', kind: 'internet' });
    assert.equal(parseDgiXml('<html>not an invoice</html>'), null);
});

test('which emails are receipts', () => {
    assert.ok(receiptHeader({ subject: 'Tu factura electrónica de noviembre' }));
    assert.ok(receiptHeader({ subject: 'Gracias por tu compra en Amazon' }));
    assert.ok(receiptHeader({ subject: 'Confirmación de pago - Naturgy' }));
    assert.ok(!receiptHeader({ subject: 'Recordatorio: tu factura vence mañana' }));
    assert.ok(!receiptHeader({ subject: 'Tu pedido ha sido enviado' }));
    assert.ok(!receiptHeader({ subject: 'Tu código de verificación' }));
    assert.equal(knownVendor('Claro que sí'), null);
    assert.equal(knownVendor('Delta Airlines'), null);
});

test('templates: Google Play receipt read without AI', () => {
    const r = templateReceipt({ from: [{ address: 'googleplay-noreply@google.com' }], subject: 'Your Google Play Order Receipt from Nov 6, 2026', date: '2026-11-06',
        text: 'Order number: GPA.1234-5678-9012-34567\nOrder date: Nov 6, 2026 10:00:00 AM EST\nItem Price\nGoogle One 100 GB (Google One) $1.99/month\nTax: $0.00\nTotal: $1.99' });
    assert.equal(r.docKey, 'gp:GPA.1234-5678-9012-34567');
    assert.equal(r.fields.total, 1.99);
    assert.equal(r.fields.kind, 'subscription');
    assert.equal(r.fields.date, '2026-11-06');
});

test('pickPdf prefers the receipt, skips credit notes', () => {
    assert.equal(pickPdf([{ name: 'nota_de_credito.pdf' }, { name: 'factura_123.pdf' }]).name, 'factura_123.pdf');
    assert.equal(pickPdf([{ name: 'a.pdf' }, { name: 'b.pdf' }]), null);
});

const cats = fresh();
const categoryFor = (k) => cats.categoryByName({ groceries: 'Supermercado', restaurant: 'Restaurantes y delivery' }[k] || 'Otros').id;
test('email → draft: the AI reads unknown layouts; promos are skipped; no AI keeps the text for later', async () => {
    const msg = { subject: 'Tu pedido en PedidosYa', from: [{ name: 'PedidosYa', address: 'no-reply@pedidosya.com' }], date: '2026-11-20T20:00:00Z', text: 'Total pagado: $18.75', attachments: [] };
    let seen = null;
    const ask = async ({ input }) => { seen = input; return { is_receipt: true, kind: 'restaurant', vendor: 'PedidosYa', date: '2026-11-20', total: 18.75, currency: 'USD', items: [], summary: 'Cena' }; };
    const r = await readEmailReceipt(msg, { ask, pdfText: async () => '', categoryFor, by: 'Codex' });
    assert.equal(r.draft.amount, 18.75);
    assert.equal(r.draft.category_id, cats.categoryByName('Restaurantes y delivery').id);
    assert.equal(r.draft.data.by, 'Codex');
    assert.match(seen, /Total pagado/);
    const promo = await readEmailReceipt(msg, { ask: async () => ({ is_receipt: false }), pdfText: async () => '', categoryFor });
    assert.ok(promo.skip);
    const off = await readEmailReceipt(msg, { ask: async () => { throw new Error('sin conexión'); }, pdfText: async () => '', categoryFor });
    assert.ok(off.unread);
    assert.equal(off.draft.amount, null);
    assert.match(off.draft.data.raw, /Total pagado/);
});

test('draftOf: a known Panamanian company names itself', () => {
    const d = draftOf({ kind: 'other', vendor: 'NATURGY EDEMET S.A.', total: 61.2, date: '2026-11-01' }, { by: 'x', categoryFor });
    assert.equal(d.vendor, 'Naturgy');
    assert.equal(d.data.kind, 'other');
});

test('Codex helpers: strict schema, JSON out of a fenced reply', () => {
    const s = forOpenAI({ type: 'object', required: ['a'], properties: { a: { type: 'string' }, b: { type: 'number' } } });
    assert.deepEqual(s.required, ['a', 'b']);
    assert.deepEqual(s.properties.b.type, ['number', 'null']);
    assert.equal(s.additionalProperties, false);
    assert.deepEqual(jsonOf('```json\n{"x":1}\n```'), { x: 1 });
});

test('passwords and sealed secrets', () => {
    const h = hashPassword('una clave larga');
    assert.ok(checkPassword('una clave larga', h));
    assert.ok(!checkPassword('otra', h));
    const box = sealer('secreto-del-servidor');
    const sealed = box.seal('abcdefghijklmnop');
    assert.ok(!JSON.stringify(sealed).includes('abcdefghijklmnop'));
    assert.equal(box.open(sealed), 'abcdefghijklmnop');
    assert.throws(() => sealer(null).open(sealed), /APP_SECRET/);
});
