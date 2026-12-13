import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/api.mjs';
import { openStore } from '../server/db.mjs';
import { enrollDevice } from '../server/household.mjs';

const fixture = name => readFileSync(new URL('./fixtures/banco/' + name, import.meta.url), 'utf8');
const csv = { name: 'movimientos.csv', text: fixture('movimientos.csv') };
const pdf = { name: 'estado.PDF', pdf: Buffer.from('%PDF-de-prueba').toString('base64') };

async function boot(t, pdfText = async () => '') {
    const store = openStore(':memory:');
    const env = { APP_SECRET: randomUUID(), TAILSCALE_USER: 'principal@example.com', TAILSCALE_MEMBER: 'miembro@example.com' };
    const app = createApp({ store, pdfText, env });
    const server = createServer(app.handle);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.close(); store.db.close(); });

    const devices = {};
    const deviceFor = login => devices[login] ??= enrollDevice(store.db, { login, profile: login === env.TAILSCALE_USER ? 'owner' : 'member' });
    async function call(path, body, login = env.TAILSCALE_USER) {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
            method: body ? 'POST' : 'GET',
            headers: { 'Content-Type': 'application/json', ...(login && { 'Tailscale-User-Login': login, Cookie: deviceFor(login) }) },
            body: JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
    }
    const setup = await call('auth/setup', { user: 'prueba', password: randomUUID() }, null);
    assert.equal(setup.status, 200);
    return { store, call, member: env.TAILSCALE_MEMBER };
}

test('La vista previa separa cargos, comisiones, devoluciones y pagos sin guardar nada', async t => {
    const { store, call } = await boot(t);
    await call('auth/state'); // Inicializa el perfil antes de medir los cambios.
    const changes = () => store.db.prepare('SELECT total_changes() AS n').get().n;
    const before = changes();
    const { status, body } = await call('bank/preview', csv);
    assert.equal(status, 200);
    assert.equal(changes(), before);
    assert.equal(body.movements.length, 5);
    assert.deepEqual(body.matched, []);
    assert.deepEqual(body.missing.map(m => m.kind), ['charge', 'charge', 'fee']);
    assert.equal(body.missing[2].category, 'Bancos y comisiones');
    assert.deepEqual(body.refunds.map(m => m.kind), ['refund']);
    assert.deepEqual(body.ignored.map(m => m.kind), ['payment']);
    assert.deepEqual(body.warnings, []);
});

test('El cuadre incluye confirmados y borradores hasta tres días antes y después del archivo', async t => {
    const { store, call } = await boot(t);
    const first = store.addExpense({ date: '2026-01-28', amount: 1234.5, vendor: 'Uber', data: { raw: 'texto del recibo' } });
    const last = store.addExpense({ date: '2026-02-09', amount: 8.20, vendor: 'Comisión', status: 'draft' });
    store.addExpense({ date: '2026-02-07', amount: 5.80, vendor: 'Café' }); // Cuatro días del cargo.
    const { status, body } = await call('bank/preview', csv);
    assert.equal(status, 200);
    assert.deepEqual(body.matched.map(pair => pair.expense.id), [first, last]);
    assert.deepEqual(body.missing.map(m => m.reference), ['F-12']);
    assert.doesNotMatch(JSON.stringify(body), /texto del recibo/);
    assert.equal(store.drafts().length, 1);
    assert.equal(store.expenses().length, 2);
});

test('Solo los marcados se agregan como borradores del perfil activo y repetir la importación no duplica', async t => {
    const { store, call, member } = await boot(t);
    const owner = (await call('auth/state')).body;
    const profile = (await call('auth/state', undefined, member)).body;
    assert.ok(profile.personId && profile.personId !== owner.personId);
    const category = store.categoryByName('Educación');
    store.addExpense({ date: '2025-01-01', vendor: 'UBER-TRIP', amount: 10, category_id: category.id });
    const { body } = await call('bank/preview', csv, member);
    assert.equal(body.missing[0].category, category.name);
    const selected = [body.missing[0], body.missing[2]];
    const result = await call('bank/import', { name: csv.name, movements: selected, personId: owner.personId }, member);
    assert.deepEqual(result, { status: 200, body: { created: 2, skipped: 0 } });
    const again = await call('bank/import', { name: 'otra copia.csv', movements: selected }, member);
    assert.deepEqual(again, { status: 200, body: { created: 0, skipped: 2 } });
    const drafts = (await call('drafts', undefined, member)).body;
    assert.equal(drafts.length, 2);
    for (const item of selected) {
        const draft = drafts.find(d => d.data.reference === item.reference);
        assert.equal(draft.source, 'bank');
        assert.equal(draft.status, 'draft');
        assert.equal(draft.created_by, profile.id);
        assert.equal(draft.person_id, profile.personId);
        assert.equal(draft.category_id, store.categoryByName(item.category).id);
        assert.deepEqual(draft.data, { file: csv.name, reference: item.reference, card: item.card, kind: item.kind });
    }
    assert.equal(store.expenses().length, 1);
    const next = await call('bank/preview', csv);
    assert.deepEqual(next.body.missing.map(m => m.reference), ['F-12']);
});

test('PDF y TXT dan el mismo cuadre y no revelan líneas ilegibles en los avisos', async t => {
    const text = fixture('estado-pdf.txt');
    let received;
    const { call } = await boot(t, async bytes => { received = bytes; return text; });
    const result = await call('bank/preview', pdf);
    assert.equal(result.status, 200);
    assert.deepEqual(received, Buffer.from(pdf.pdf, 'base64'));
    assert.deepEqual(await call('bank/preview', { name: 'estado.txt', text }), result);
    assert.equal(result.body.movements.length, 6);
    assert.equal(result.body.missing.length, 3);
    assert.equal(result.body.refunds.length, 1);
    assert.deepEqual(result.body.ignored.map(m => m.kind), ['payment', 'interest']);
    assert.equal(result.body.warnings.length, 2);
    assert.match(result.body.warnings[0], /Línea 9/);
    assert.doesNotMatch(JSON.stringify(result.body), /COMERCIO SIN MONTO|PRECIO ILEGIBLE/i);
});

test('Los pagos, intereses y devoluciones tampoco se importan si se envían directamente', async t => {
    const { store, call } = await boot(t);
    const name = 'firmados.csv';
    const { body } = await call('bank/preview', { name, text: fixture(name) });
    const excluded = [...body.ignored, ...body.refunds];
    const result = await call('bank/import', { name, movements: excluded });
    assert.deepEqual(result, { status: 200, body: { created: 0, skipped: 4 } });
    assert.deepEqual(store.drafts(), []);
});

test('Archivos vacíos, ilegibles, de Excel o demasiado grandes y selecciones inválidas dan avisos en español', async t => {
    const { store, call } = await boot(t, async () => { throw new Error('detalle interno'); });
    for (const file of [{ name: 'vacio.csv', text: '' }, { name: 'otro.txt', text: 'sin movimientos' }, pdf,
        { name: 'otro.pdf', pdf: '???' }]) {
        const result = await call('bank/preview', file);
        assert.equal(result.status, 400);
        assert.match(result.body.error, /^No reconocí movimientos en este archivo\.?$/);
    }
    assert.deepEqual(await call('bank/preview', { name: 'estado.xlsx', text: '' }),
        { status: 400, body: { error: 'Guárdalo como CSV' } });
    const large = await call('bank/preview', { name: 'grande.txt', text: 'x'.repeat(5 * 1024 * 1024 + 1) });
    assert.equal(large.status, 413);
    assert.match(large.body.error, /hasta 5 MB/);
    for (const movements of [[], [null], 'inválido']) {
        assert.equal((await call('bank/import', { movements })).status, 400);
    }
    assert.deepEqual(store.drafts(), []);
});

test('Ambas rutas bancarias requieren sesión antes de procesar el archivo', async t => {
    const { call } = await boot(t);
    for (const path of ['bank/preview', 'bank/import']) {
        const result = await call(path, {}, null);
        assert.equal(result.status, 401);
        assert.match(result.body.error, /Inicia sesión/);
    }
});
