import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { readEmailReceipt } from '../server/receipts.mjs';

test('El correo sin leer se conserva hasta guardar una edición o confirmar', async t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const { draft } = await readEmailReceipt({ text: 'Texto de prueba', subject: 'Compra' }, {
        ask: async () => { throw new Error('Sin conexión'); }, categoryFor: () => null,
    });
    const { raw, ...resto } = draft.data;
    assert.match(raw, /Texto de prueba/);
    for (const cambio of [{ note: 'Revisado' }, { amount: 5, status: 'confirmed' }]) {
        const id = store.addExpense({ ...draft, status: 'draft' });
        assert.throws(() => store.updateExpense(id, { status: 'confirmed' }), /Falta el monto/);
        assert.equal(store.getExpense(id).data.raw, raw);
        store.updateExpense(id, cambio);
        assert.deepEqual(store.getExpense(id).data, resto);
    }
    const id = store.addExpense({ ...draft, amount: 5 });
    assert.deepEqual(store.getExpense(id).data, resto);
});

test('La purga solo quita raw de borradores anteriores al límite según su creación', t => {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    const ahora = Date.now();
    t.mock.method(Date, 'now', () => ahora);
    const data = { raw: 'Texto de prueba', items: ['detalle'] };
    const ids = [61, 60, 1].map(dias => {
        const id = store.addExpense({ status: 'draft', date: '2000-01-01', data });
        store.db.prepare('UPDATE expense SET created = ? WHERE id = ?').run(ahora - dias * 86400e3, id);
        return id;
    });
    assert.equal(store.purgeReceiptRaw(), 1);
    assert.equal(store.purgeReceiptRaw(), 0);
    assert.deepEqual(store.getExpense(ids[0]).data, { items: data.items });
    assert.deepEqual(store.getExpense(ids[1]).data, data);
    assert.equal(store.purgeReceiptRaw({ olderThanDays: 30 }), 1);
    assert.deepEqual(store.getExpense(ids[2]).data, data);
});
