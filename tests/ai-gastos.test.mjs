import test from 'node:test';
import assert from 'node:assert/strict';
import { amountsIn, expenseIntent, dateFrom, methodFrom, pickCategory, describe, splitByRules, validateExtracted, readExpenses } from '../server/ai-gastos.mjs';
import { openStore } from '../server/db.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';

const TODAY = '2026-12-12';   // sábado
const store = openStore(':memory:'), categories = store.categories();
const read = (text, chatJson = null) => readExpenses({ text, today: TODAY, categories, chatJson }).then(result => result.items);

test('reconoce montos con $, dólares o decimales, y números sueltos solo tras "por", "costó"…', () => {
    assert.deepEqual(amountsIn('me costó 6.99$').map(item => item.amount), [6.99]);
    assert.deepEqual(amountsIn('$45,30 en el super').map(item => item.amount), [45.3]);
    assert.deepEqual(amountsIn('compré 2 cafés por 5').map(item => item.amount), [5]);
    assert.deepEqual(amountsIn('a las 3 almorcé por 8 dólares').map(item => item.amount), [8]);
});

test('distingue un registro de una pregunta', () => {
    assert.equal(expenseIntent('Hoy salí y compré una hamburguesa en el trabajo, me costó 6.99$'), 'log');
    assert.equal(expenseIntent('¿Cuánto gasté este mes?'), null);
    assert.equal(expenseIntent('Cuanto gaste en 2025'), null);
    assert.equal(expenseIntent('Qué pagos están próximos a vencer'), null);
    assert.equal(expenseIntent('Registra un gasto'), 'missing');
    assert.equal(expenseIntent('Acabo de gastar 5.80$ en la supscripcion de Claude Code, registralo en los gastos'), 'log');
    assert.equal(expenseIntent('Anótalo: pagué 12 de Netflix'), 'log');
    assert.equal(expenseIntent('agrega leche a la lista por 3'), null);
});

test('calcula las fechas dichas en palabras', () => {
    assert.equal(dateFrom('ayer', TODAY), '2026-12-11');
    assert.equal(dateFrom('antier', TODAY), '2026-12-10');
    assert.equal(dateFrom('el lunes', TODAY), '2026-12-07');
    assert.equal(dateFrom('el sábado', TODAY), TODAY);
    assert.equal(dateFrom('el 20', TODAY), '2026-11-20');
    assert.equal(dateFrom('me costó 6.99', TODAY), null);
    assert.equal(methodFrom('con tarjeta de crédito'), 'Tarjeta de crédito');
    assert.equal(methodFrom('pagué con el teléfono'), 'Apple Pay');
});

test('sin IA separa varios gastos y les pone categoría', async () => {
    const items = await read('Hoy salí y realicé las siguientes compras: Compré una hamburguesa en el trabajo, me costó 6.99$ y ayer eché gasolina por 20 con yappy');
    assert.equal(items.length, 2);
    assert.deepEqual(items.map(item => [item.vendor, item.amount, item.category]), [['Hamburguesa en el trabajo', 6.99, 'Restaurantes y delivery'], ['Gasolina', 20, 'Transporte y gasolina']]);
    assert.equal(items[1].date, '2026-12-11');
    assert.equal(items[1].method, 'Yappy');
    assert.deepEqual(splitByRules('Compré pan por 3 y leche por 2.50').map(item => item.description), ['Pan', 'Leche']);
});

test('una suscripción dictada con "acabo de gastar… regístralo" se registra', async () => {
    const [item] = await read('Acabo de gastar 5.80$ en la supscripcion de Claude Code, registralo en los gastos');
    assert.deepEqual([item.amount, item.category, item.vendor], [5.8, 'Suscripciones', 'Supscripcion de Claude Code']);
});

test('la IA no puede inventar montos: si no cuadran, mandan las reglas', async () => {
    assert.deepEqual(validateExtracted({ gastos: [{ descripcion: 'café', monto: 9.99, cuando: '', categoria: '', metodo: '' }] }, 'compré un café por 2.50'), []);
    const invented = await read('compré un café por 2.50', async () => ({ gastos: [{ descripcion: 'Café', monto: 25, cuando: '', categoria: '', metodo: '' }] }));
    assert.equal(invented[0].amount, 2.5);
    const good = await read('almorcé con Stephany 18.40 y pagué el estacionamiento 2', async () => ({ gastos: [
        { descripcion: 'Almuerzo con Stephany', monto: 18.4, cuando: 'hoy', categoria: 'Restaurantes y delivery', metodo: 'tarjeta' },
        { descripcion: 'Estacionamiento', monto: 2, cuando: '', categoria: 'Transporte y gasolina', metodo: '' }] }));
    assert.deepEqual(good.map(item => [item.vendor, item.amount, item.category, item.method]),
        [['Almuerzo con Stephany', 18.4, 'Restaurantes y delivery', null], ['Estacionamiento', 2, 'Transporte y gasolina', null]]);
});

test('el asistente guarda lo dictado a nombre de quien habla, con Deshacer', async () => {
    const db = openStore(':memory:'), stephany = db.people().find(person => person.scope === 'member') || { id: db.savePerson({ name: 'Stephany' }) };
    const assistant = createOllamaAssistant({ store: db, fetchImpl: async () => { throw new Error('Ollama apagado'); }, startService: null });
    const proposal = await assistant.local({ question: 'Compré una hamburguesa en el trabajo, me costó 6.99$ y un café por 2.50', personId: stephany.id });
    assert.equal(proposal.action.type, 'create_expenses');
    assert.equal(proposal.action.items.length, 2);
    assert.equal(db.expenses({ status: 'confirmed' }).length, 0);          // sin la preferencia, nada se guarda hasta confirmar
    const reply = await assistant.local({ question: 'Compré una hamburguesa en el trabajo, me costó 6.99$ y un café por 2.50', personId: stephany.id, direct: true });
    assert.equal(reply.action.type, 'undo_expenses');
    assert.equal(reply.action.ids.length, 2);
    const saved = reply.action.ids.map(id => db.getExpense(id));
    assert.ok(saved.every(item => item.status === 'confirmed' && item.source === 'assistant' && item.person_id === stephany.id));
    assert.match(reply.answer, /2 gastos por \$9\.49/);
    const again = await assistant.local({ question: 'compré un café por 2.50', personId: stephany.id, direct: true });
    assert.match(again.caveat, /repetido/);
    assert.match((await assistant.local({ question: 'registra un gasto' })).caveat, /monto/);
});

const REST = 'Restaurantes y delivery', SUPER = 'Supermercado', CASA = 'Servicios de la casa', VIAJE = 'Transporte y gasolina';
// Frase, monto (null si no hay que registrar), descripción, categoría, fecha y forma de pago.
const dictados = [
    ['Me gasté cinco dólares en café', 5, 'Café', REST],
    ['Pagué cinco con noventa y nueve por una pizza', 5.99, 'Pizza', REST],
    ['Gasté seis con cincuenta centavos en el taxi', 6.5, 'Taxi', VIAJE],
    ['Pagué veinte dólares con cincuenta de luz', 20.5, 'Luz', CASA],
    ['Compré una hamburguesa por doce cincuenta', 12.5, 'Hamburguesa', REST],
    ['Compré pan por un dólar', 1, 'Pan', SUPER],
    ['Pagué mil doscientos de matrícula', 1200, 'Matrícula', 'Educación'],
    ['Me costó medio dólar el pan', 0.5, 'Pan', SUPER],
    ['Di cincuenta centavos de propina', 0.5, 'Propina', REST],
    ['Gasté dos palos en un café', 2, 'Café', REST],
    ['Me cobraron veinte balboas por el internet', 20, 'Internet', CASA],
    ['Me gasté 5 en un helado', 5, 'Helado', REST],
    ['Se me fueron 20 en el chino', 20, 'Chino', SUPER],
    ['Salió en 8', 8, 'Gasto dictado', 'Otros'],
    ['Me salió en 8 el taxi', 8, 'Taxi', VIAJE],
    ['Eché 30 de gasolina', 30, 'Gasolina', VIAJE],
    ['Di 5 de propina', 5, 'Propina', REST],
    ['Pagué la luz, 45', 45, 'Luz', CASA],
    ['Fueron 12 del taxi', 12, 'Taxi', VIAJE],
    ['Le pagué 15 a la señora de la limpieza', 15, 'Señora de la limpieza', CASA],
    ['Compré en el chino 7.50', 7.5, 'Chino', SUPER],
    ['Acabo de pagar diez de Netflix', 10, 'Netflix', 'Suscripciones'],
    ['Anótame ocho de taxi por Yappy', 8, 'Taxi', VIAJE, TODAY, 'Yappy'],
    ['Ponme un gasto de 30 de gasolina en efectivo', 30, 'Gasolina', VIAJE, TODAY, 'Efectivo'],
    ['Pagué dos hamburguesas por diez', 10, 'Dos hamburguesas', REST],
    ['Compré 2 cafés por cinco', 5, '2 cafés', REST],
    ['Pagué el estacionamiento 2', 2, 'Estacionamiento', VIAJE],
    ['Anoche pagué cuatro dólares de taxi', 4, 'Taxi', VIAJE, '2026-12-11'],
    ['Esta mañana compré leche por tres', 3, 'Leche', SUPER],
    ['Hoy temprano pagué la luz, 45', 45, 'Luz', CASA],
    ['El sábado pasado pagué 10 de gasolina', 10, 'Gasolina', VIAJE, '2026-12-05'],
    ['El viernes gasté tres en café', 3, 'Café', REST, '2026-12-11'],
    ['Hace dos días di cinco de propina', 5, 'Propina', REST, '2026-12-10'],
    ['Pagué el agua por 11 hace 3 días', 11, 'Agua', CASA, '2026-12-09'],
    ['La semana pasada gasté 15 en el cine', 15, 'Cine', 'Entretenimiento'],
    ['El 3 de diciembre pagué $20 por internet', 20, 'Internet', CASA, '2026-12-03'],
    ['Compré pan por dos el 28 de noviembre', 2, 'Pan', SUPER, '2026-11-28'],
    ['Pagué 20 de luz el 3 de diciembre de 2025', 20, 'Luz', CASA, '2025-12-03'],
    ['Pagué 6 de Uber el 30 de diciembre', 6, 'Uber', VIAJE, '2025-12-30'],
    ['Compré en Super 99 por quince', 15, 'Super 99', SUPER],
    ['Me gasté $45,30 en el Rey', 45.3, 'Rey', SUPER],
    ['Compré en Riba Smith por 9.75', 9.75, 'Riba Smith', SUPER],
    ['Pagué 13 en Xtra', 13, 'Xtra', SUPER],
    ['Compré en el Machetazo por 22', 22, 'Machetazo', SUPER],
    ['Pagué 15 en PriceSmart', 15, 'PriceSmart', SUPER],
    ['Gasté 35 en Felipe Motta', 35, 'Felipe Motta', REST],
    ['Compré en Mr. Pollo por 6,99', 6.99, 'Mr. Pollo', REST],
    ['Me gasté nueve en Pío Pío', 9, 'Pío Pío', REST],
    ["Gasté 10 en Niko's", 10, "Niko's", REST],
    ['Compré en Arrocha por ocho', 8, 'Arrocha', 'Salud'],
    ['Gasté doce cincuenta en Metro Plus', 12.5, 'Metro Plus', 'Salud'],
    ['Pagué 31 a Naturgy con tarjeta de crédito', 31, 'Naturgy', CASA, TODAY, 'Tarjeta de crédito'],
    ['Pagué ENSA, 29', 29, 'ENSA', CASA],
    ['Pagué el IDAAN, diez', 10, 'IDAAN', CASA],
    ['Pagué 20 de +Móvil con tarjeta de débito', 20, '+Móvil', CASA, TODAY, 'Tarjeta de débito'],
    ['Pagué 30 de Tigo con Apple Pay', 30, 'Tigo', CASA, TODAY, 'Apple Pay'],
    ['Pagué 25 de Cable Onda', 25, 'Cable Onda', CASA],
    ['Pagué 7 de Digicel', 7, 'Digicel', CASA],
    ['Gasté 3.50 en Uber', 3.5, 'Uber', VIAJE],
    ['Me cobraron $7 de InDrive', 7, 'InDrive', VIAJE],
    ['Anótame 10 de Panapass', 10, 'Panapass', VIAJE],
    ['Pagué medio dólar en el Metro', 0.5, 'Metro', VIAJE],
    ['Compré un metro de tela por dos palos', 2, 'Metro de tela', 'Otros'],
    ['Gasté $20 en Monterrey', 20, 'Monterrey', 'Otros'],
    ['Pagué café por 5 con una tarjeta de crédito', 5, 'Café', REST, TODAY, 'Tarjeta de crédito'],
    ['Pagué la luz, cuarenta y cinco con veinticinco centavos', 45.25, 'Luz', CASA],
    ['Gasté B/. 6.25 en un taxi con Yappy', 6.25, 'Taxi', VIAJE, TODAY, 'Yappy'],
    ['Me costó veintidós dólares la pizza', 22, 'Pizza', REST],
    ['Pagué el agua por cinco dólares y ocho centavos', 5.08, 'Agua', CASA],
    ['Compré en Super 99 $10', 10, 'Super 99', SUPER],
    ['Pagué 2 cafés por cinco el 3 de diciembre a las 3:30', 5, '2 cafés', REST, '2026-12-03'],
    ['Pagué una pizza por cinco con dos sodas', 5, 'Pizza con dos sodas', REST],
    ['Me gasté cinco con cincuenta en pan', 5.5, 'Pan', SUPER],
    ['cuanto gaste ayer', null],
    ['cuánto me queda', null],
    ['¿Gasté cinco dólares en taxi?', null],
    ['Dime cuánto gasté de los 20 dólares', null],
    ['recuérdame pagar 20 mañana', null],
    ['tengo que pagar la luz de 45', null],
    ['me deben 20', null],
    ['me pagaron 500', null],
    ['transferí 100 a Stephany', null],
    ['agrega pan a la lista', null],
    ['Agrega pan a la lista de compras por 3 dólares', null],
    ['Recuérdame que pague cinco dólares de la luz', null],
    ['No pagué los 15 dólares de internet', null],
    ['Mañana pagaré diez dólares de luz', null],
    ['Compré dos hamburguesas', null],
    ['Compré en Super 99', null],
    ['Compré en el Rey hace 3 días', null],
    ['El 3 de diciembre compré pan', null],
    ['A las 3 compré un café', null],
    ['Compré un metro de tela', null],
    ['Compré el iPhone 17', null],
    ['Compré el Galaxy S24', null],
    ['Pagué $-5 por café', null],
    ['Fueron dos en el equipo', null],
    ['Compré 2.5 kilos de arroz', null],
    ['Pagué $100000', null],
    ['Pagué 5.999 de taxi', null],
    ['Pagué dos cafés de cinco dólares cada uno', null],
    ['Pagué más de 50 en el Rey', null],
    ['Pagué 5 de café y 3 de pan, 8 en total', null],
    ['Pagué el 3 de diciembre de 2025', null],
    ['Me gasté cinco y cincuenta en pan', null],
    ['Pagué veinte y cinco dólares por el taxi', null],
];

for (const [text, amount, vendor, category, date = TODAY, method = null] of dictados) {
    test('Dictado · ' + text, async () => {
        assert.equal(expenseIntent(text), amount === null ? null : 'log');
        const items = await read(text);
        if (amount === null) return assert.deepEqual(items, []);
        assert.deepEqual(amountsIn(text).map(item => item.amount), [amount]);
        assert.deepEqual(items, [{ date, amount, vendor, category, category_id: categories.find(c => c.name === category).id, method }]);
    });
}

test('los límites en el texto original incluyen la moneda y los centavos, sin comerse los separadores', () => {
    const prices = [
        ['cinco dólares', 5], ['cinco con noventa y nueve', 5.99], ['seis con cincuenta centavos', 6.5],
        ['veinte dólares con cincuenta', 20.5], ['doce cincuenta', 12.5], ['un dólar', 1], ['mil doscientos', 1200],
        ['medio dólar', 0.5], ['cincuenta centavos', 0.5], ['dos palos', 2], ['veinte balboas', 20],
        ['1 dólar con 5 centavos', 1.05], ['B/. 12,30', 12.3], ['$4.80', 4.8], ['2.50$', 2.5],
        ['veintiún dólares', 21], ['noventa y nueve mil novecientos noventa y nueve con noventa y nueve', 99999.99],
    ];
    for (const [price, amount] of prices) {
        const intro = '☕ Ayer pagué ', text = intro + price + ' por el café.';
        assert.deepEqual(amountsIn(text), [{ amount, index: intro.length, end: intro.length + price.length }], price);
        assert.deepEqual(amountsIn(price), [{ amount, index: 0, end: price.length }], price);
        assert.equal(validateExtracted({ gastos: [{ monto: amount, descripcion: 'Café' }] }, text)[0]?.amount, amount, price);
    }
    assert.deepEqual(amountsIn('dos hamburguesas por diez'), [{ amount: 10, index: 21, end: 25 }]);
});

test('no confunde la coma decimal ni las conjunciones del precio con otro gasto', async () => {
    const text = 'Anoche pagué cinco con noventa y nueve por Mr. Pollo y hoy pagué el taxi por 3,50 con Yappy';
    assert.deepEqual(amountsIn(text).map(({ index, end }) => text.slice(index, end)), ['cinco con noventa y nueve', '3,50']);
    assert.deepEqual((await read(text)).map(i => [i.vendor, i.amount, i.date, i.category, i.method]), [
        ['Mr. Pollo', 5.99, '2026-12-11', REST, null], ['Taxi', 3.5, TODAY, VIAJE, 'Yappy'],
    ]);
    assert.deepEqual(splitByRules('Pagué la luz, 45 y el agua, 20').map(i => [i.description, i.amount]), [['Luz', 45], ['Agua', 20]]);
    assert.deepEqual(splitByRules('Compré pan por treinta y un café por dos').map(i => [i.description, i.amount]), [['Pan', 30], ['Café', 2]]);
    assert.deepEqual(splitByRules('Pagué el taxi por cinco y tres por el café').map(i => [i.description, i.amount]), [['Taxi', 5], ['Café', 3]]);
});

test('las fechas cruzan el año sin inventar días inexistentes', () => {
    assert.equal(dateFrom('el 28 de noviembre', '2026-01-04'), '2025-11-28');
    assert.equal(dateFrom('el 3 de diciembre', '2026-01-04'), '2025-12-03');
    assert.equal(dateFrom('hace dos días', '2026-01-01'), '2025-12-30');
    assert.equal(dateFrom('el sábado pasado', '2026-12-13'), '2026-12-12');
    assert.equal(dateFrom('el 31 de noviembre', TODAY), null);
    assert.equal(dateFrom('la semana pasada', TODAY), TODAY);
});

test('las pistas de comercios también funcionan con la descripción sin procesar y respetan el historial', () => {
    const category = (description, remembered) => pickCategory({ description, categories, remembered })?.name;
    assert.equal(category('El chino'), SUPER);
    assert.equal(category('Metro Plus'), 'Salud');
    assert.equal(category('Un metro de cable'), 'Otros');
    assert.equal(category('Virrey'), 'Otros');
    assert.equal(category('Niko’s'), REST);
    assert.equal(category('Metro', categories.find(c => c.name === REST).id), REST);
    assert.equal(describe('Ponme un gasto de cinco con noventa y nueve de taxi con tarjeta de crédito'), 'Taxi');
    assert.equal(describe('Se me fueron dos palos en una propina por Yappy'), 'Propina');
});

test('la IA no puede cobrar productos, fechas, horas, números de comercios, fracciones ni repeticiones extra', async () => {
    const text = 'El 3 de diciembre a las 8 pagué 2 cafés en Super 99 por cinco con noventa y nueve';
    const gastos = [3, 8, 2, 99, 5, 0.99, 5.991, 5.99, 5.99].map(monto => ({ descripcion: 'Cafés', monto }));
    assert.deepEqual(validateExtracted({ gastos }, text).map(i => i.amount), [5.99]);
    const both = 'Pagué cinco de taxi y cinco de propina';
    const repeats = { gastos: [5, 5, 5].map(monto => ({ monto })) };
    assert.deepEqual(validateExtracted(repeats, both).map(i => i.amount), [5, 5]);
    const partial = await readExpenses({ text: both, today: TODAY, categories, chatJson: async () => ({ gastos: [{ monto: 5 }] }) });
    assert.equal(partial.via, 'reglas');
    assert.deepEqual(partial.items.map(i => [i.vendor, i.amount]), [['Taxi', 5], ['Propina', 5]]);
});

test('la IA puede describir el gasto en palabras, pero no cambiar la fecha ni el medio de pago dichos', async () => {
    const text = 'Anoche pagué cinco con noventa y nueve de taxi con tarjeta de débito';
    const chatJson = async () => ({ gastos: [{ monto: 5.99, descripcion: 'Taxi 5.99', cuando: 'hoy', metodo: 'yappy', categoria: 'Otros' }] });
    const { via, items } = await readExpenses({ text, today: TODAY, categories, chatJson });
    assert.equal(via, 'ia');
    assert.deepEqual(items.map(i => [i.vendor, i.amount, i.date, i.method, i.category]), [['Taxi', 5.99, '2026-12-11', 'Tarjeta de débito', VIAJE]]);
});

test('mantiene fechas y medios de pago por gasto aunque la IA invierta el orden', async () => {
    const text = 'Ayer pagué cinco de taxi con Yappy y hoy pagué la luz, 45 con mi teléfono';
    const chatJson = async () => ({ gastos: [{ monto: 45, descripcion: 'Luz' }, { monto: 5, descripcion: 'Taxi' }] });
    const items = await read(text, chatJson);
    assert.deepEqual(items.map(i => [i.vendor, i.amount, i.date, i.method]), [
        ['Taxi', 5, '2026-12-11', 'Yappy'], ['Luz', 45, TODAY, 'Apple Pay'],
    ]);
    const all = await read('Pagué 5 de taxi y dos de propina, todo con tarjeta');
    assert.deepEqual(all.map(i => [i.vendor, i.method]), [['Taxi', 'Tarjeta'], ['Propina', 'Tarjeta']]);
});

test('el asistente guarda solo los precios dictados y deja intacta la base ante preguntas y recordatorios', async () => {
    const db = openStore(':memory:');
    const assistant = createOllamaAssistant({ store: db, fetchImpl: async () => { throw new Error('Sin conexión'); }, startService: null });
    const reply = await assistant.local({ question: 'Pagué dos hamburguesas por diez y di cincuenta centavos de propina', direct: true });
    assert.equal(reply.action.type, 'undo_expenses');
    const saved = reply.action.ids.map(id => db.getExpense(id));
    assert.deepEqual(saved.map(item => [item.vendor, item.amount]), [['Dos hamburguesas', 10], ['Propina', 0.5]]);
    for (const question of ['Cuánto gasté en las dos hamburguesas de diez dólares', 'Recuérdame pagar 20 mañana', 'Me pagaron 500 dólares']) {
        const response = await assistant.local({ question, direct: true });
        assert.notEqual(response?.action?.type, 'undo_expenses');
        assert.notEqual((await assistant.local({ question }))?.action?.type, 'create_expenses');
    }
    assert.equal(db.db.prepare('SELECT count(*) AS n FROM expense').get().n, 2);
});
