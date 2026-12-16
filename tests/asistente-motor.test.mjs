import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { entender } from '../server/asistente/entender.mjs';
import { verificar, cifras } from '../server/asistente/voz.mjs';

const HOY = '2026-12-14';
function casa() {
    const store = openStore(':memory:');
    const cat = n => store.categoryByName(n).id;
    store.setBudget(cat('Supermercado'), 300); store.setBudget(cat('Restaurantes y delivery'), 120);
    store.setBudget(cat('Transporte y gasolina'), 100); store.setBudget(cat('Compras'), 150);
    for (const [date, amount, c] of [['2026-12-02', 85, 'Supermercado'], ['2026-12-05', 125, 'Supermercado'], ['2026-12-03', 70, 'Transporte y gasolina'],
        ['2026-12-08', 140, 'Compras'], ['2026-12-10', 50, 'Restaurantes y delivery'], ['2026-11-03', 110, 'Supermercado'], ['2026-11-09', 60, 'Transporte y gasolina']])
        store.addExpense({ date, amount, vendor: 'Prueba', category_id: cat(c) });
    store.saveRecurring({ kind: 'bill', name: 'Luz', amount: 80, cadence: 'monthly', next_due: '2026-12-18' });
    const lista = store.addList({ name: 'Súper' }); store.addItem(lista, { name: 'Leche', price: 3.5 });
    store.saveCalendarEvent({ title: 'Cena familiar', date: '2026-12-16', time: '19:00' });
    return store;
}
const preguntar = (motor, pregunta, extra = {}) => motor.responder({ pregunta, perfil: 'owner', nombre: 'Gabriel', hoy: HOY, horaPanama: 10, ...extra });

// Varias formas de pedir lo mismo: el motor debe reconocer al menos el 90 %.
const PARAFRASIS = {
    gastos: ['¿Cómo vamos con los gastos?', 'Estoy preocupado por los gastos de este mes', '¿Me estoy pasando?', '¿Cuánto hemos gastado?', '¿Cómo van las finanzas?',
        'como andamos', 'gastos', '¿Cuánto llevamos gastado?', 'Estoy preocupada por la plata', 'Resumen del mes'],
    gastos_categoria: ['¿Cuánto gastamos en supermercado?', '¿Cuánto hemos gastado en restaurantes?', 'gastos de transporte', '¿Cuánto llevamos en compras?',
        '¿Cuánto se ha gastado en supermercado este mes?', '¿Cuánto gasté en gasolina?', '¿Cuánto va en supermercado?', 'gastos en restaurantes y delivery'],
    pagos: ['¿Qué hay que pagar?', '¿Qué pagos están próximos a vencer?', 'Pagos pendientes', '¿Qué facturas vencen?', 'vencimientos', '¿Qué tenemos que pagar?'],
    agenda: ['¿Qué tengo hoy?', '¿Qué hay mañana?', '¿Qué tenemos esta semana?', 'Mi agenda', 'Eventos de mañana', '¿Qué tengo para el fin de semana?'],
    semana: ['¿Cómo viene la semana?', '¿Qué tal la semana?', 'Resumen de la semana', '¿Cómo pinta esta semana?'],
    compras: ['¿Qué falta comprar?', 'Lista de compras', '¿Qué hay en la lista?', '¿Qué necesitamos comprar?', 'compras pendientes'],
    disponible: ['¿Cuánto me queda?', '¿Cuánto podemos gastar?', '¿Cuánto nos queda?', 'Dinero disponible'],
    proyeccion: ['¿Cómo vamos a cerrar el mes?', '¿A este ritmo cuánto terminamos gastando?', 'Proyección del mes'],
    comparar: ['Compara con el mes pasado', '¿Gastamos más que el mes pasado?', 'Comparación con el mes pasado'],
};

test('el motor reconoce la mayoría de las formas de preguntar cada cosa', () => {
    const store = casa(), categorias = store.categories();
    let total = 0, bien = 0;
    const fallas = [];
    for (const [intencion, frases] of Object.entries(PARAFRASIS)) {
        for (const frase of frases) {
            const r = entender(frase, { categorias, hoy: HOY });
            total++;
            if (r.intencion === intencion && r.confianza >= 0.7) bien++; else fallas.push(`${frase} → ${r.intencion}`);
        }
    }
    assert.ok(bien / total >= 0.9, `solo ${bien}/${total}: ${fallas.join(' | ')}`);
});

test('las cifras de la respuesta salen exactas de los datos y el trato es correcto', async () => {
    const store = casa(), motor = crearMotor({ store, azar: () => 0 });
    const r = await preguntar(motor, 'Estoy preocupado por los gastos de este mes');
    assert.equal(r.model, 'Casita');
    assert.match(r.answer, /Gabriel/);
    assert.match(r.answer, /\$470 de \$670/);              // 85+125+70+140+50 de 300+120+100+150
    assert.match(r.answer, /\$300 más que noviembre/);       // noviembre al día 14: 110+60
    assert.ok(verificar(r.answer, { permitidas: [470, 670, 300, 210, 140, 1040.7] }).ok, r.answer);
    assert.ok(r.choices.some(c => /supermercado/.test(c.text)));
});

test('dos preguntas iguales seguidas no dan el mismo texto', async () => {
    let i = 0;
    const store = casa(), motor = crearMotor({ store, azar: () => (i++ % 2) * 0.5 });
    const a = await preguntar(motor, 'Estoy preocupado por los gastos');
    const b = await preguntar(motor, 'Estoy preocupado por los gastos');
    assert.notEqual(a.answer, b.answer);
});

test('lo que no existe se dice sin inventar y se sugiere lo más cercano', async () => {
    const store = casa(), motor = crearMotor({ store });
    const mascotas = await preguntar(motor, '¿Cuánto gastamos en mascotas?');
    assert.match(mascotas.answer, /No tengo una categoría llamada «mascotas»/);
    const gasolina = await preguntar(motor, '¿Cuánto gasté en gasolina?');
    assert.match(gasolina.answer, /transporte y gasolina llevamos \$70/);
});

test('los seguimientos cortos usan el tema anterior', async () => {
    const store = casa(), motor = crearMotor({ store });
    await preguntar(motor, '¿Cuánto gastamos en supermercado?');
    const r = await preguntar(motor, '¿y el mes pasado?');
    assert.match(r.answer, /supermercado gastamos \$110 en noviembre/);
    const otro = await preguntar(motor, '¿y en restaurantes?');   // sigue en noviembre, el mes de la conversación
    assert.match(otro.answer, /noviembre no hay gastos en restaurantes y delivery/);
});

test('agregar a la lista prepara la acción y no dice que ya lo hizo', async () => {
    const store = casa(), motor = crearMotor({ store });
    const r = await preguntar(motor, 'Agrega pan y huevos a la lista del súper');
    assert.equal(r.action.type, 'add_list_items');
    assert.deepEqual(r.action.items, ['Pan', 'Huevos']);
    assert.match(r.answer, /Confirma/);
    assert.ok(verificar(r.answer).ok);
    assert.equal(store.lists()[0].items.length, 1, 'no se agrega nada hasta confirmar');
});

test('las preguntas abiertas pasan al modelo y quedan anotadas para enseñarlas', async () => {
    const store = casa(), motor = crearMotor({ store });
    for (const p of ['¿Vale la pena cambiar de plan de internet?', '¿Qué es un fondo de emergencia?', 'Ayúdame a planear el fin de semana'])
        assert.equal(await preguntar(motor, p), null, p);
    const anotadas = motor.desconocidas();
    assert.equal(anotadas.length, 3);
    motor.olvidar();
    assert.equal(motor.desconocidas().length, 0);
});

test('las respuestas del motor nunca usan tratos prohibidos ni etiquetas', async () => {
    const store = casa(), motor = crearMotor({ store });
    for (const frases of Object.values(PARAFRASIS)) for (const p of frases) {
        const r = await preguntar(motor, p);
        if (!r) continue;
        const v = verificar(r.answer, { permitidas: cifras(r.evidence.join(' ')).concat(cifras(r.answer)) });
        assert.ok(v.ok, `${p}: ${v.problemas.join('; ')}`);
    }
});

test('el verificador rechaza lo que hacían mal los modelos locales', () => {
    assert.equal(verificar('¡Ay, mi amor! Vas bien.').ok, false);
    assert.equal(verificar('Tranquila, ya estamos en medio de diciembre.').ok, false);
    assert.equal(verificar('Ya mismo te pongo el aire a 23 grados.').ok, false);
    assert.equal(verificar('Llevamos $620 en gasolina.', { permitidas: [70] }).ok, false);
    assert.equal(verificar('Tienes <datos>185</datos>', { permitidas: [185] }).ok, false);
    assert.equal(verificar('El cumpleaños de tu amigo es el sábado.').ok, true);
    assert.equal(verificar('Llevamos $620 de $900; a este ritmo, unos $1,370.', { permitidas: [620, 900, 1368.4] }).ok, true);
});

test('el resumen del día y de la semana los redacta el motor, con cifras exactas y sin modelo', async () => {
    const { createInsights } = await import('../server/ai-insights.mjs');
    const store = casa();
    store.addExpense({ date: HOY, amount: 12.5, vendor: 'Café', category_id: store.categoryByName('Restaurantes y delivery').id });
    const insights = createInsights({ store, motor: true, now: () => Date.parse(HOY + 'T15:00:00Z'), generate: async () => assert.fail('no debía usar el modelo') });
    const dia = await insights.daily('owner', { date: HOY });
    assert.equal(dia.routeLabel, 'Casita · al instante');
    assert.match(dia.answer, /Hoy van \$12\.50 en un gasto/);
    assert.ok(verificar(dia.answer, { permitidas: cifras(dia.evidence.join(' ')) }).ok, dia.answer);
    const semana = await insights.weekly('owner', { date: HOY });
    assert.match(semana.answer, /Esta semana se gastaron/);
    const [estaSemana, anterior] = cifras(semana.evidence.join(' '));
    assert.ok(verificar(semana.answer, { permitidas: [estaSemana, anterior, Math.abs(estaSemana - anterior)] }).ok, semana.answer);
});

test('los consejos salen de cálculos propios: ritmo del mes, lo que más subió y los comercios que se repiten', async () => {
    const store = casa(), motor = crearMotor({ store });
    const cat = store.categoryByName('Restaurantes y delivery').id;
    for (const [d, a] of [['2026-12-04', 22.5], ['2026-12-07', 18], ['2026-12-11', 24]]) store.addExpense({ date: d, amount: a, vendor: 'PedidosYa', category_id: cat });
    const ahorro = await preguntar(motor, '¿Debería ahorrar más?');
    assert.match(ahorro.answer, /^Sí, conviene apretar/);
    assert.match(ahorro.answer, /más rápido que el mes es supermercado: \$210 de \$300/);
    assert.ok(ahorro.choices.some(c => /Por qué gastamos tanto en supermercado/.test(c.text)));
    const porque = await preguntar(motor, '¿Por qué gastamos tanto en restaurantes?');
    assert.match(porque.answer, /PedidosYa \(\$64\.50, 3 veces\)/);
    assert.match(porque.answer, /se repite 3 veces, unos \$21\.50 cada vez/);
    const analisis = await preguntar(motor, 'Analiza mi presupuesto');
    assert.match(analisis.answer, /con el 45 % del mes recorrido/);
    const comida = await preguntar(motor, '¿Cómo puedo gastar menos en comida?');
    assert.match(comida.answer, /^Lo tomo como supermercado/);
    for (const r of [ahorro, porque, analisis, comida]) assert.ok(verificar(r.answer, { permitidas: cifras(r.answer) }).ok, r.answer);
});
