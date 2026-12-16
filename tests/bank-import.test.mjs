import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openStore } from '../server/db.mjs';
import { parseCsv, parsePdfText, parseStatement, reconcile, importMissing } from '../server/bank-import.mjs';

const fixture = name => readFileSync(new URL('./fixtures/banco/' + name, import.meta.url), 'utf8');
const charge = {
    date: '2026-03-01', description: 'Café Estrella', amount: 5.80,
    kind: 'charge', card: '0034', reference: '001',
};
function fresh(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    return store;
}

test('CSV con BOM, título, comillas, tildes y fecha de transacción antes que la de proceso', () => {
    const text = fixture('movimientos.csv');
    assert.equal(text[0], '\uFEFF');
    const { movements, warnings } = parseCsv(text);
    assert.deepEqual(warnings, []);
    assert.deepEqual(movements[0], {
        date: '2026-01-31', description: 'Uber Trip', amount: 1234.50,
        kind: 'charge', card: '0009', reference: '0007',
    });
    assert.equal(movements[1].description, 'Café "La Luna", Local 2');
    assert.deepEqual(movements.map(m => [m.date, m.amount, m.kind]), [
        ['2026-01-31', 1234.5, 'charge'], ['2026-02-03', 5.8, 'charge'], ['2026-02-04', 502.4, 'payment'],
        ['2026-02-05', 15.25, 'refund'], ['2026-02-06', 8.2, 'fee'],
    ]);
});

test('CSV de Excel con punto y coma, montos con signo, miles y meses en ambos idiomas', () => {
    const { movements, warnings } = parseCsv(fixture('firmados.csv').replace(/\r?\n/g, '\r\n'));
    assert.deepEqual(warnings, []);
    assert.deepEqual(movements.map(m => [m.date, m.amount, m.kind]), [
        ['2026-01-01', 1234.50, 'charge'], ['2026-01-02', 5.80, 'payment'], ['2026-01-03', 5.80, 'refund'],
        ['2026-01-04', 5.80, 'refund'], ['2026-01-05', 2.35, 'interest'], ['2026-01-06', 7.90, 'charge'],
        ['2026-01-07', 1.20, 'fee'],
    ]);
    assert.equal(movements[5].description, 'Supermercado; Centro');
    assert.ok(movements.every(m => m.card === null));
});

test('CSV tabulado en inglés con columnas reordenadas y comercio en dos líneas', () => {
    const { movements, warnings } = parseCsv(fixture('ingles.csv'));
    assert.deepEqual(warnings, []);
    assert.deepEqual(movements.map(m => m.kind), ['payment', 'charge', 'fee', 'interest']);
    assert.deepEqual(movements[1], {
        date: '2026-08-29', description: 'Farmacia Del Sol', amount: 11.1,
        kind: 'charge', card: '3210', reference: '0081',
    });
});

test('Encabezados alternativos, fecha de posteo y operaciones de banco', () => {
    const text = [
        'Fecha de posteo;Comercio;Cargo;Abono',
        '29/02/2024;MEMBRESÍA;20.00;', '02/03/2024;ABONO;;11.20', '02/03/2024;PAGO;;2.00',
        '03/03/2024;CRÉDITO POR AJUSTE;;3.00', '04/03/2024;ITBMS;1.40;0',
    ].join('\n');
    const result = parseCsv(text);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.movements.map(m => m.kind), ['fee', 'payment', 'payment', 'refund', 'fee']);
    assert.equal(result.movements[0].date, '2024-02-29');
    const english = parseCsv('Date,Description,Amount\n31/Dec/2026,Bookstore,-25.75');
    assert.deepEqual(english.movements, [{
        date: '2026-12-31', description: 'Bookstore', amount: 25.75, kind: 'charge', card: null, reference: null,
    }]);
    const fallback = parseCsv('Fecha de transaccion,Fecha de proceso,Descripcion,Debito,Credito\n,01/09/2026,CINE,9,');
    assert.equal(fallback.movements[0].date, '2026-09-01');
});

test('CSV defectuoso avisa y continúa sin inventar una fecha, importe o descripción', () => {
    const text = [
        'Fecha;Comercio;Débito;Crédito', '31/04/2026;Fecha imposible;12;', '01/04/2026;Monto ambiguo;3;2',
        '02/04/2026;Texto;B/.1X.90;', '03/04/2026;Sin monto;0;', '04/04/2026;;0.80;',
        'Fecha;Comercio;Débito;Crédito', '05/04/2026;Válido;5.40;', '06/04/2026;"Sin cierre;2.90;',
    ].join('\n');
    const result = parseCsv(text);
    assert.deepEqual(result.movements.map(m => m.description), ['Válido']);
    assert.equal(result.warnings.length, 6);
    assert.match(result.warnings.at(-1), /Línea 9.*comillas/);
    assert.match(parseCsv('Cuenta,Precio').warnings[0], /encabezado/);
});

test('PDF distingue CR y pagos, cambia de tarjeta, ignora resúmenes y señala las líneas ilegibles', () => {
    const { movements, warnings } = parsePdfText(fixture('estado-pdf.txt'));
    assert.deepEqual(movements.map(m => [m.date, m.amount, m.kind, m.card]), [
        ['2026-04-02', 5.80, 'charge', '0067'], ['2026-04-03', 120, 'payment', '0067'],
        ['2026-04-05', 9.50, 'refund', '0067'], ['2026-04-06', 0.21, 'fee', '0067'],
        ['2026-04-09', 1234.50, 'charge', '9012'], ['2026-04-10', 2.17, 'interest', '9012'],
    ]);
    assert.equal(movements[0].description, 'Uber Trip');
    assert.equal(movements[0].reference, '100341');
    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /Línea 9.*COMERCIO SIN MONTO/);
    assert.match(warnings[1], /Línea 10.*PRECIO ILEGIBLE/);
});

test('PDF no confunde la autorización con el monto ni una comisión por pago tardío con un pago', () => {
    const result = parsePdfText([
        '01/04/2026 01/04/2026 CINE AUT 122345',
        '04/04/2026 05/04/26 CARGO POR PAGO TARDÍO 1.50',
        '05/04/2026 06/??/2026 CINE 21.00',
        '06/04/2026 07/04/2026 CARGO POR PAGO TARDÍO 1.50 CR',
        '07/04/2026 08/04/2026 CINE CÓDIGO DE AUTORIZACIÓN A12345   $21.00',
    ].join('\n'));
    assert.deepEqual(result.movements.map(m => m.kind), ['fee', 'refund', 'charge']);
    assert.equal(result.movements[2].description, 'Cine');
    assert.equal(result.movements[2].reference, 'A12345');
    assert.equal(result.warnings.length, 2);
    assert.match(result.warnings[0], /Línea 1/);
    assert.match(result.warnings[1], /Línea 3/);
});

test('Elige el lector por extensión o por el contenido del texto', () => {
    const pdf = fixture('estado-pdf.txt'), csv = fixture('ingles.csv');
    assert.deepEqual(parseStatement({ name: 'MES.PDF', text: pdf }), parsePdfText(pdf));
    assert.deepEqual(parseStatement({ name: 'mes.txt', text: pdf }), parsePdfText(pdf));
    assert.deepEqual(parseStatement({ name: 'MES.CSV', text: csv }), parseCsv(csv));
    assert.deepEqual(parseStatement({ text: csv }), parseCsv(csv));
});

test('El cuadre prefiere comercio y después cercanía, admite un centavo y cruza el cambio de mes', () => {
    const expenses = [
        { id: 1, vendor: 'Otra tienda', date: '2026-03-01', amount: 5.80, status: 'confirmed' },
        { id: 2, vendor: 'CAFÉ ESTRELLA', date: '2026-02-26', amount: 5.80, status: 'confirmed' },
        { id: 3, vendor: 'CAFE Estrella', date: '2026-02-28', amount: 5.81, status: 'draft' },
        { id: 4, vendor: 'Café Estrella', date: '2026-03-01', amount: 5.82 },
        { id: 5, vendor: 'Café Estrella', date: '2026-02-25', amount: 5.80 },
    ];
    const result = reconcile({ movements: [charge], expenses });
    assert.deepEqual(result, { matched: [{ movement: charge, expense: expenses[2] }], missing: [], extra: expenses.filter(e => e.id !== 3) });
    assert.equal(reconcile({ movements: [charge], expenses, days: 0 }).matched[0].expense.id, 1);
    assert.equal(reconcile({ movements: [charge], expenses: expenses.slice(3) }).missing.length, 1);
    assert.equal(reconcile({ movements: [charge], expenses: [expenses[1]] }).matched.length, 1);
});

test('Dos cargos no comparten un gasto y no se pierde una alternativa al cuadrar todo el mes', () => {
    const other = { ...charge, reference: '002', date: '2026-03-04' };
    const expense = { id: 1, amount: 5.79, vendor: 'Café', date: '2026-03-01' };
    const alternative = { id: 2, amount: 5.80, vendor: 'Otro', date: '2026-02-27' };
    const movements = [charge, other];
    const once = reconcile({ movements, expenses: [expense, { ...expense }] });
    assert.deepEqual(once, { matched: [{ movement: charge, expense }], missing: [other], extra: [] });
    assert.deepEqual(reconcile({ movements, expenses: [expense, alternative] }), {
        matched: [{ movement: charge, expense: alternative }, { movement: other, expense }], missing: [], extra: [],
    });
});

test('El cuadre incluye comisiones, deja la devolución en faltantes y excluye pagos e intereses', () => {
    const movements = ['payment', 'interest', 'refund', 'fee'].map(kind => ({ ...charge, kind }));
    const expenses = [1, 2].map(id => ({ id, date: charge.date, amount: charge.amount }));
    assert.deepEqual(reconcile({ movements, expenses }), {
        matched: [{ movement: movements[3], expense: expenses[0] }], missing: [movements[2]], extra: [expenses[1]],
    });
});

test('Solo los cargos y comisiones faltantes llegan a recibos por revisar, incluso al subir dos veces', t => {
    const store = fresh(t);
    const personId = store.savePerson({ name: 'Persona ficticia' });
    const file = 'ejemplo.pdf';
    const { movements } = parseStatement({ name: file, text: fixture('estado-pdf.txt') });
    store.addExpense({ date: '2026-04-10', amount: 1234.50, vendor: 'Restaurante' });
    const { missing } = reconcile({ movements, expenses: store.expenses() });
    assert.deepEqual(missing.map(m => m.kind), ['charge', 'refund', 'fee']);
    assert.deepEqual(importMissing(store, { movements: missing, personId, file }), { created: 2, skipped: 1 });
    assert.deepEqual(importMissing(store, { movements: missing, personId, file: 'renombrado.pdf' }), { created: 0, skipped: 3 });
    const drafts = store.drafts();
    assert.equal(drafts.length, 2);
    assert.ok(drafts.every(d => d.status === 'draft' && d.source === 'bank' && d.person_id === personId));
    const ride = drafts.find(d => d.vendor === 'Uber Trip');
    assert.equal(ride.method, 'Tarjeta ····0067');
    assert.equal(ride.category_id, store.categoryByName('Transporte y gasolina').id);
    assert.deepEqual(ride.data, { file, reference: '100341', card: '0067', kind: 'charge' });
    assert.match(ride.source_key, /^bank:[a-f\d]{64}$/);
    assert.equal(drafts.find(d => d.data.kind === 'fee').category_id, store.categoryByName('Bancos y comisiones').id);
    assert.equal(store.expenses().length, 1);
    const again = reconcile({ movements, expenses: [...store.expenses(), ...drafts] });
    assert.deepEqual(again.missing.map(m => m.kind), ['refund']);
    assert.equal(again.matched.length, 3);
});

test('Recuerda la última categoría confirmada y distingue compras iguales por referencia', t => {
    const store = fresh(t);
    const category_id = store.categoryByName('Educación').id;
    store.addExpense({ date: '2026-02-20', vendor: 'CAFE ESTRELLA', amount: 9, category_id });
    store.addExpense({ date: '2026-01-20', vendor: 'Café Estrella', amount: 7 });
    store.addExpense({ date: '2026-02-21', vendor: 'Café Estrella', amount: 8, status: 'draft' });
    const movements = [charge, { ...charge, reference: '002', card: null }, ...['payment', 'interest', 'refund'].map(kind => ({ ...charge, kind }))];
    assert.deepEqual(importMissing(store, { movements }), { created: 2, skipped: 3 });
    const drafts = store.drafts().filter(d => d.source === 'bank');
    assert.equal(drafts.length, 2);
    assert.ok(drafts.every(d => d.category_id === category_id));
    assert.equal(drafts.find(d => d.data.reference === '002').method, null);
    assert.notEqual(drafts[0].source_key, drafts[1].source_key);
    store.updateExpense(drafts[0].id, { status: 'confirmed' });
    assert.deepEqual(importMissing(store, { movements }), { created: 0, skipped: 5 });
});

test('Un movimiento inválido no crea un borrador con la fecha actual o un importe inventado', t => {
    const store = fresh(t);
    const movements = [{ date: null }, { date: '2026-02-29' }, { amount: 0 }, { amount: -1 }, { description: '' }]
        .map(fields => ({ ...charge, ...fields }));
    assert.deepEqual(importMissing(store, { movements }), { created: 0, skipped: 5 });
    assert.deepEqual(store.drafts(), []);
});

test('Si falla una escritura, no queda medio estado de cuenta en revisión', t => {
    const store = fresh(t);
    const original = store.addExpense;
    store.addExpense = item => {
        if (item.data.reference === '002') throw new Error('Fallo simulado');
        return original(item);
    };
    assert.throws(() => importMissing(store, { movements: [charge, { ...charge, reference: '002' }] }), /Fallo simulado/);
    assert.deepEqual(store.drafts(), []);
    assert.deepEqual(importMissing(store, { movements: [charge] }), { created: 1, skipped: 0 });
});

test('Importar vuelve a comprobar confirmados y borradores posteriores a la vista previa', t => {
    const store = fresh(t);
    for (const status of ['confirmed', 'draft']) {
        store.addExpense({ date: charge.date, vendor: charge.description, amount: charge.amount, status });
    }
    assert.deepEqual(importMissing(store, { movements: [charge, charge] }), { created: 0, skipped: 2 });
    assert.deepEqual(importMissing(store, { movements: [charge, charge, charge] }), { created: 1, skipped: 2 });
    assert.deepEqual(importMissing(store, { movements: Array(4).fill(charge) }), { created: 1, skipped: 3 });
});