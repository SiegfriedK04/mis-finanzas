import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { seccionDe, normalizar, dictadoCompras, SECCIONES } from '../server/compras.mjs';
import { leerLinea, leerLineas, SECCIONES as SECCIONES_WEB } from '../web/lib/compras.js';

test('compras: el agregado rápido lee cantidad, unidad y precio', () => {
    assert.deepEqual(leerLinea('2 leche 3.50'), { name: 'leche', qty: '2', price: 3.5 });
    assert.deepEqual(leerLinea('leche x2'), { name: 'leche', qty: '2', price: null });
    assert.deepEqual(leerLinea('leche 3,50'), { name: 'leche', qty: '', price: 3.5 });
    assert.deepEqual(leerLinea('3 kg arroz'), { name: 'arroz', qty: '3 kg', price: null });
    assert.deepEqual(leerLinea('3kg arroz 4.2'), { name: 'arroz', qty: '3 kg', price: 4.2 });
    assert.deepEqual(leerLinea('leche x 2 $3'), { name: 'leche', qty: '2', price: 3 });
    assert.deepEqual(leerLinea('pan'), { name: 'pan', qty: '', price: null });
    assert.equal(leerLinea('   '), null);
    assert.equal(leerLinea('2 3.50'), null);
    assert.deepEqual(leerLineas('leche\n\n2 huevos').map(x => x.name), ['leche', 'huevos']);
    assert.deepEqual(SECCIONES_WEB.map(([id]) => id), SECCIONES.map(([id]) => id));   // pantalla y servidor, mismos pasillos
});

test('compras: lo que se dicta a Siri se separa en artículos con su cantidad', () => {
    assert.deepEqual(dictadoCompras('Agrega leche, huevos y 2 panes a la lista de compras.'),
        [{ name: 'Leche' }, { name: 'Huevos' }, { name: 'Panes', qty: '2' }]);
    assert.deepEqual(dictadoCompras('dos kilos de arroz e higos'), [{ name: 'Arroz', qty: '2 kilos' }, { name: 'Higos' }]);
    assert.deepEqual(dictadoCompras('un pan'), [{ name: 'Pan' }]);
    assert.deepEqual(dictadoCompras('café'), [{ name: 'Café' }]);
    assert.deepEqual(dictadoCompras('   '), []);
});

const fresh = () => openStore(':memory:');
// Una compra con «Pagué esto»: marca los artículos y paga en la fecha dada.
function comprar(s, lista, fecha, articulos) {
    for (const a of articulos) s.updateItem(s.addItem(lista, a), { done: true });
    return s.checkout(lista, { vendor: 'Súper', date: fecha, amount: 10 });
}

test('compras: cada artículo cae en su pasillo, con la coincidencia más larga', () => {
    assert.equal(seccionDe('Manzanas verdes'), 'frutas');
    assert.equal(seccionDe('Leche deslactosada'), 'lacteos');
    assert.equal(seccionDe('Pan de molde'), 'panaderia');
    assert.equal(seccionDe('Pañales'), 'higiene');            // no «pan»
    assert.equal(seccionDe('Papel higiénico'), 'higiene');
    assert.equal(seccionDe('Papel toalla'), 'limpieza');
    assert.equal(seccionDe('Jabón de platos'), 'limpieza');   // no «jabón» de higiene
    assert.equal(seccionDe('Crema dental'), 'higiene');       // no «crema» de lácteos
    assert.equal(seccionDe('Salsa de tomate'), 'despensa');   // no «tomate»
    assert.equal(seccionDe('Pechuga de pollo'), 'carnes');
    assert.equal(seccionDe('Pilas AA'), 'otros');
    assert.equal(normalizar('  Café   Molido! '), 'cafe molido');
});

test('compras: el pasillo se guarda al agregar, se respeta el elegido y se reclasifica al renombrar', () => {
    const s = fresh();
    const l = s.addList('Súper');
    const a = s.addItem(l, { name: 'Arroz' });
    const b = s.addItem(l, { name: 'Velas', section: 'limpieza' });
    const c = s.addItem(l, { name: 'Cosa', section: 'inventado' });
    const items = () => Object.fromEntries(s.lists()[0].items.map(i => [i.id, i.section]));
    assert.deepEqual([items()[a], items()[b], items()[c]], ['despensa', 'limpieza', 'otros']);
    s.updateItem(a, { name: 'Detergente' });                  // era automático: se vuelve a deducir
    s.updateItem(b, { name: 'Velas aromáticas' });            // elegido a mano: se conserva
    assert.deepEqual([items()[a], items()[b]], ['limpieza', 'limpieza']);
    s.updateItem(a, { section: 'otros' });
    assert.equal(items()[a], 'otros');
});

test('compras: varias líneas se agregan todas o ninguna', () => {
    const s = fresh();
    const l = s.addList('Súper');
    const ids = s.addItems(l, [{ name: 'Leche', qty: '2' }, { name: 'Huevos', price: 3.5 }]);
    assert.equal(ids.length, 2);
    assert.throws(() => s.addItems(l, [{ name: 'Pan' }, { name: '' }]), /qué hay que comprar/);
    assert.deepEqual(s.lists()[0].items.map(i => i.name).sort(), ['Huevos', 'Leche']);
});

test('compras: sugerencias con la última cantidad y precio, sin lo que ya está pendiente', () => {
    const s = fresh();
    const l = s.addList('Súper');
    comprar(s, l, '2026-11-01', [{ name: 'Leche', qty: '1', price: 2.1 }, { name: 'Lechuga', price: 1 }]);
    comprar(s, l, '2026-11-08', [{ name: 'leche', qty: '2', price: 2.25 }]);
    const sug = s.shopSuggestions({ q: 'lec' });
    assert.deepEqual(sug.map(x => x.name), ['leche', 'Lechuga']);   // la más comprada primero
    assert.equal(sug[0].qty, '2');
    assert.equal(sug[0].price, 2.25);
    assert.equal(sug[0].section, 'lacteos');
    s.addItem(l, { name: 'Leche' });
    assert.deepEqual(s.shopSuggestions({ q: 'lec', listId: l }).map(x => x.name), ['Lechuga']);
    assert.deepEqual(s.shopSuggestions({ q: '' }), []);
});

test('compras: «te toca» cuando pasó el intervalo habitual, y no antes', () => {
    const s = fresh();
    const l = s.addList('Súper');
    for (const fecha of ['2026-11-01', '2026-11-11', '2026-11-21']) comprar(s, l, fecha, [{ name: 'Huevos', qty: '30', price: 4.5 }]);
    comprar(s, l, '2026-11-21', [{ name: 'Café', price: 6 }]);        // una sola vez: no basta
    const dia = f => Date.parse(f + 'T12:00:00');
    assert.deepEqual(s.shopDue({ listId: l, hoy: dia('2026-11-25') }), []);
    const toca = s.shopDue({ listId: l, hoy: dia('2026-12-01') });
    assert.equal(toca.length, 1);
    assert.equal(toca[0].name, 'Huevos');
    assert.equal(toca[0].cada, 10);
    assert.equal(toca[0].desde, 10);
    assert.equal(toca[0].qty, '30');
    s.addItem(l, { name: 'huevos' });                                  // ya está en la lista
    assert.deepEqual(s.shopDue({ listId: l, hoy: dia('2026-12-01') }), []);
});
