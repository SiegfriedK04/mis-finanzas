import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openStore } from '../server/db.mjs';
import { createIngest } from '../server/ingest.mjs';

const start = Date.parse('2026-01-01T04:59:00Z'); // En Panamá todavía es el 31 de diciembre.

function setup(t) {
    const store = openStore(':memory:');
    t.after(() => store.db.close());
    let stamp = start;
    const now = () => stamp;
    const advance = ms => { stamp += ms; };
    const ingest = createIngest({ store, now });
    function phone(profile = 'member') {
        const { token } = ingest.createDevice({ profile, name: 'iPhone de prueba' });
        return ingest.verify(token);
    }
    return { store, ingest, phone, now, advance };
}

test('la llave solo se entrega al crear el dispositivo y en la base queda su SHA-256', t => {
    const { store, ingest, advance } = setup(t);
    const { id, token } = ingest.createDevice({ profile: 'member', name: '  Mi  iPhone ' });
    assert.ok(/^casita_[\w-]{43}$/.test(token));
    assert.equal(Buffer.from(token.slice(7), 'base64url').length, 32);
    const row = store.db.prepare('SELECT * FROM ingest_device WHERE id = ?').get(id);
    assert.ok(row.token_hash === createHash('sha256').update(token).digest('hex'));
    assert.ok(!JSON.stringify(row).includes(token));
    const device = { id, profile: 'member', name: 'Mi iPhone' };
    const [listed] = ingest.devices('member');
    assert.deepEqual({ ...listed }, { ...device, created: start, last_used: null, revoked: 0 });
    advance(123);
    assert.deepEqual(ingest.verify(token), device);
    assert.equal(ingest.devices(null)[0].last_used, start + 123);
    assert.ok(ingest.createDevice({ profile: 'member', name: device.name }).token !== token);
});

test('las llaves falsas no verifican y una revocación invalida también un dispositivo ya verificado', t => {
    const { ingest, store } = setup(t);
    const { id, token } = ingest.createDevice({ profile: 'member', name: 'Teléfono' });
    const falseToken = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
    for (const bad of [null, undefined, '', 42, 'falsa', falseToken]) assert.equal(ingest.verify(bad), null);
    assert.equal(ingest.devices('member')[0].last_used, null);
    const device = ingest.verify(token);
    assert.equal(ingest.revokeDevice({ id, profile: 'member' }), true);
    assert.equal(ingest.verify(token), null);
    assert.equal(ingest.devices('member')[0].revoked, 1);
    assert.throws(() => ingest.wallet({ device, amount: 1 }), /dispositivo/);
    assert.equal(store.expenses().length, 0);
});

test('cada perfil ve y revoca sus dispositivos y el administrador puede revocar los de ambos', t => {
    const { ingest, phone } = setup(t);
    const own = phone('owner');
    const { id, token } = ingest.createDevice({ profile: 'member', name: 'Otro' });
    assert.deepEqual(ingest.devices('owner').map(row => row.id), [own.id]);
    assert.deepEqual(ingest.devices('member').map(row => row.id), [id]);
    assert.equal(ingest.devices(null).length, 2);
    assert.equal(ingest.revokeDevice({ id, profile: 'owner' }), false);
    assert.equal(ingest.revokeDevice({ id, profile: 'owner', admin: 'false' }), false);
    assert.equal(ingest.verify(token)?.id, id);
    assert.throws(() => ingest.wallet({ device: { ...own, profile: 'member' }, amount: 1 }), /dispositivo/);
    assert.equal(ingest.revokeDevice({ id, profile: 'owner', admin: true }), true);
    assert.equal(ingest.verify(token), null);
    assert.equal(ingest.devices('owner')[0].revoked, 0);
});

test('lee montos de Atajos con moneda, signo, separadores regionales y espacios', t => {
    const { ingest } = setup(t);
    for (const text of ['$5.80', 'B/.5.80', '5,80 US$', 'USD 5.80', '-5.80', ' −US$\u00a05,8 ', '$-5.80', -5.8]) {
        assert.equal(ingest.parseAmount(text), 5.8);
    }
    for (const text of ['1,234.50', '1.234,50']) assert.equal(ingest.parseAmount(text), 1234.50);
    assert.equal(ingest.parseAmount('10'), 10);
    assert.equal(ingest.parseAmount('0,01'), 0.01);
});

test('rechaza montos inválidos, cero y más de 10 000 sin registrar gastos', t => {
    const { store, ingest, phone } = setup(t);
    const device = phone();
    for (const amount of [null, undefined, false, [], {}, NaN, Infinity, 0, '0,00', '', '   ', 'USD', '5 USD 8',
        'dos', '1e2', '--4', '3.1.2', '4..25', '123,45.67', '0.001', '12 34', '5.00 EUR']) {
        assert.equal(ingest.parseAmount(amount), null);
        assert.throws(() => ingest.wallet({ device, amount }), /monto/);
    }
    for (const amount of ['10.000,01', -10001]) {
        assert.throws(() => ingest.wallet({ device, amount }), /10 000/);
    }
    assert.equal(store.expenses().length, 0);
    const { id } = ingest.wallet({ device, amount: '10,000.00' });
    assert.equal(store.getExpense(id).amount, 10_000);
});

test('Wallet confirma bajo el perfil correcto y recuerda la categoría confirmada más reciente del comercio', t => {
    const { store, phone, now } = setup(t);
    const device = phone();
    const person = store.people().find(p => p.scope === 'member');
    const personFor = profile => profile === device.profile ? person.id : null;
    const ingest = createIngest({ store, now, personFor });
    const category = store.categoryByName('Compras').id;
    store.addExpense({ vendor: 'SUPER 99', date: '2025-12-30', amount: 3, category_id: category });
    store.addExpense({ vendor: 'Super 99', date: '2025-12-28', amount: 1, category_id: store.categoryByName('Salud').id });
    store.addExpense({ vendor: 'Super 99', date: '2025-12-31', amount: 12.4, status: 'draft' });
    const reply = store.asProfile('owner', () => ingest.wallet({
        device, amount: 'B/.12.40', merchant: '  Super \n 99 ', name: 'Pago', card: '  Débito  '
    }));
    assert.deepEqual(reply, { id: reply.id, duplicate: false, similar: null, message: 'Guardado: Super 99 · $12.40' });
    const expense = store.getExpense(reply.id);
    assert.equal(expense.created_by, device.profile);
    assert.equal(expense.person_id, person.id);
    assert.equal(expense.status, 'confirmed');
    assert.equal(expense.source, 'wallet');
    assert.match(expense.note, /^Apple Pay a las \d{1,2}:\d{2}.* · /);
    assert.equal(expense.method, 'Apple Pay · Débito');
    assert.equal(expense.amount, 12.40);
    assert.equal(expense.date, '2025-12-31');
    assert.equal(expense.vendor, 'Super 99');
    assert.equal(expense.category_id, category);
    assert.match(expense.source_key, /^wallet:[a-f0-9]{64}:\d{13}$/);
});

test('sin historial usa las pistas de categoría, el nombre alternativo y la persona de tipo household', t => {
    const { store, ingest, phone } = setup(t);
    const device = phone();
    const result = ingest.wallet({ device, amount: '5,80 US$', merchant: '  ', name: '  Farmacia   Central ',
        card: 'A'.repeat(60), date: '2024-02-29' });
    const expense = store.getExpense(result.id);
    assert.equal(expense.category_id, store.categoryByName('Salud').id);
    assert.equal(expense.person_id, store.people().find(p => p.scope === 'household').id);
    assert.equal(expense.vendor, 'Farmacia Central');
    assert.equal(expense.date, '2024-02-29');
    assert.equal(expense.method, 'Apple Pay · ' + 'A'.repeat(28));
});

test('una fecha imposible usa el día de Panamá y cambia a medianoche aunque el proceso tenga otra zona', t => {
    const { store, ingest, phone, advance } = setup(t);
    const device = phone();
    const first = store.getExpense(ingest.wallet({ device, amount: 1, date: '2025-02-29' }).id);
    assert.equal(first.date, '2025-12-31');
    assert.equal(first.vendor, 'Pago con Apple Pay');
    assert.equal(first.method, 'Apple Pay');
    advance(60_000);
    const second = store.getExpense(ingest.wallet({ device, amount: 1, date: 'ayer' }).id);
    assert.equal(second.date, '2026-01-01');
});

test('Apple Pay reconoce reintentos durante dos minutos aunque cambie el minuto', t => {
    const { store, ingest, phone, advance } = setup(t);
    const device = phone();
    const payment = { device, amount: '$5.80', merchant: 'Café Central', date: '2025-12-30' };
    const first = ingest.wallet(payment);
    advance(59_999);
    const retry = ingest.wallet({ ...payment, amount: '5,80 US$', merchant: ' café  central ' });
    assert.equal(retry.duplicate, true);
    assert.equal(retry.id, first.id);
    assert.equal(retry.similar, null);
    assert.equal(store.expenses().length, 1);
    advance(1);
    assert.equal(ingest.wallet(payment).id, first.id);
    advance(60_001);
    const next = ingest.wallet(payment);
    assert.equal(next.duplicate, false);
    assert.notEqual(next.id, first.id);
    assert.deepEqual(next.similar, { id: first.id, date: payment.date, vendor: payment.merchant });
    assert.equal(store.expenses().length, 2);
});

test('avisa de un gasto manual parecido y distingue dispositivo, fecha, monto y comercio en el mismo minuto', t => {
    const { store, ingest, phone } = setup(t);
    const payment = { device: phone(), amount: 5, merchant: 'Super 99', date: '2025-12-30' };
    const id = store.addExpense({ vendor: 'Super 99', date: '2025-12-29', amount: 5 });
    const result = ingest.wallet(payment);
    assert.deepEqual(result.similar, { id, date: '2025-12-29', vendor: 'Super 99' });
    for (const change of [{ device: phone() }, { date: '2025-12-31' }, { amount: 5.01 }, { merchant: 'Tienda' }]) {
        assert.equal(ingest.wallet({ ...payment, ...change }).duplicate, false);
    }
    assert.equal(store.expenses().length, 6);
});

test('el límite móvil de 30 pagos por dispositivo persiste, excluye reintentos y libera cada cupo a la hora', t => {
    const { store, ingest, phone, now, advance } = setup(t);
    const device = phone(), other = phone();
    const first = ingest.wallet({ device, amount: 1 });
    assert.equal(ingest.wallet({ device, amount: 1 }).id, first.id);
    advance(60_000);
    for (let amount = 2; amount <= 30; amount++) ingest.wallet({ device, amount });
    const reopened = createIngest({ store, now });
    const pay = amount => reopened.wallet({ device, amount });
    assert.equal(pay(30).duplicate, true);
    assert.throws(() => pay(31), { code: 'rate_limited' });
    assert.equal(store.expenses().length, 30);
    assert.equal(reopened.wallet({ device: other, amount: 31 }).duplicate, false);
    advance(59 * 60_000 - 1);
    assert.throws(() => pay(31), { code: 'rate_limited' });
    advance(1);
    assert.equal(pay(31).duplicate, false);
    assert.throws(() => pay(32), { code: 'rate_limited' });
    assert.equal(store.expenses().length, 32);
});

test('si falla el registro del cupo, se revierte el gasto y el reintento lo guarda una sola vez', t => {
    const { store, ingest, phone } = setup(t);
    const payment = { device: phone(), amount: 2, merchant: 'Café' };
    store.db.exec(`CREATE TEMP TRIGGER fallo_cupo AFTER INSERT ON ingest_rate
        BEGIN SELECT RAISE(ABORT, 'Fallo simulado'); END`);
    assert.throws(() => ingest.wallet(payment), /Fallo simulado/);
    assert.equal(store.expenses().length, 0);
    store.db.exec('DROP TRIGGER fallo_cupo');
    assert.equal(ingest.wallet(payment).duplicate, false);
    assert.equal(ingest.wallet(payment).duplicate, true);
    assert.equal(store.expenses().length, 1);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM ingest_rate').get().n, 1);
});
