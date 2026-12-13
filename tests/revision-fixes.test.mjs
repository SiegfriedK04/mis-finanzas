import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, isDay } from '../server/db.mjs';
import { createIngest } from '../server/ingest.mjs';
import { parseStatement, importMissing } from '../server/bank-import.mjs';

function setup(t) { const store = openStore(':memory:'); t.after(() => store.db.close()); return store; }

test('isDay rechaza días que no existen', () => {
    assert.equal(isDay('2026-02-28'), true);
    assert.equal(isDay('2026-02-30'), false);
    assert.equal(isDay('2026-04-31'), false);
    assert.equal(isDay('0000-01-01'), false);
});

test('El cobro automático no crea años de gastos al activarse en un pago olvidado', t => {
    const s = setup(t);
    s.saveRecurring({ name: 'Gimnasio', amount: 40, cadence: 'monthly', next_due: '2024-12-05', auto: true });
    const first = s.chargeDueAutomatically('2026-12-12');
    assert.ok(first.count <= 4, `cobró ${first.count}`);
    assert.equal(s.chargeDueAutomatically('2026-12-12').count, 0);
    assert.equal(s.recurring()[0].next_due, '2027-01-05');
});

test('Un recibo de un ciclo ya cobrado solo se asocia y no adelanta otro mes', t => {
    const s = setup(t);
    s.saveRecurring({ name: 'Netflix', amount: 15.99, cadence: 'monthly', next_due: '2026-12-05', auto: true });
    s.chargeDueAutomatically('2026-12-05');
    const r = s.recurring()[0];
    assert.equal(r.next_due, '2027-01-05');
    const id = s.addExpense({ date: '2026-12-06', amount: 15.99, vendor: 'Netflix', status: 'confirmed' });
    assert.equal(s.markRecurringPaid({ id, date: '2026-12-06', amount: 15.99, vendor: 'Netflix' }), r.id);
    assert.equal(s.recurring()[0].next_due, '2027-01-05');
});

test('Las llaves de la miembro dejan de servir si se la desactiva, y el dictado tiene cupo', t => {
    const s = setup(t);
    let clock = Date.parse('2026-12-12T15:00:00Z');
    const ingest = createIngest({ store: s, now: () => clock });
    const { token: key } = ingest.createDevice({ profile: 'member', name: 'iPhone' });
    const device = ingest.verify(key);
    for (let i = 0; i < 30; i++) ingest.allowDictation(device, clock + i);
    assert.throws(() => ingest.allowDictation(device, clock + 31), /30 registros/);
    assert.doesNotThrow(() => ingest.allowDictation(device, clock + 3_700_000));
});

test('Estado de cuenta: saldo al final, abonos con signo y cargos idénticos', t => {
    const pdf = parseStatement({ name: 'x.pdf', text: '05/12/2026 SUPER 99 45.00 1,234.56' });
    assert.equal(pdf.movements.length, 0);
    assert.equal(pdf.warnings.length, 1);

    const csv = parseStatement({ name: 'x.csv', text: 'Fecha,Descripción,Monto\n05/12/2026,SUPER 99,45.00\n06/12/2026,CAFE DUCA,3.50\n07/12/2026,AMAZON MKTP,-25.00\n08/12/2026,ROPA,(30.00)\n09/12/2026,FARMACIA,12.00\n10/12/2026,GAS,20.00\n' });
    const kinds = Object.fromEntries(csv.movements.map(m => [m.description, m.kind]));
    assert.equal(kinds['Amazon Mktp'], 'refund');
    assert.equal(kinds['Ropa'], 'refund');
    assert.equal(kinds['Super 99'], 'charge');

    const allNegative = parseStatement({ name: 'x.csv', text: 'Fecha,Descripción,Monto\n05/12/2026,SUPER 99,-45.00\n06/12/2026,CAFE,-3.50\n' });
    assert.ok(allNegative.movements.every(m => m.kind === 'charge'));

    const s = setup(t);
    const twins = parseStatement({ name: 'x.csv', text: 'Fecha,Descripción,Monto\n05/12/2026,CAFE DUCA,3.50\n05/12/2026,CAFE DUCA,3.50\n' });
    assert.deepEqual(importMissing(s, { movements: twins.movements, file: 'x.csv' }), { created: 2, skipped: 0 });
    assert.deepEqual(importMissing(s, { movements: twins.movements, file: 'x.csv' }), { created: 0, skipped: 2 });
});
