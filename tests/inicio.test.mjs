import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { household, profilePatch, cards } from '../server/household.mjs';
import { SECTIONS, WIDTHS, bottomOf, normalizeCards, menuOf, pagesOf, sectionOf } from '../web/lib/secciones.js';

test('El perfil acepta los bloques nuevos del Inicio y lo que se esconde del menú', () => {
    assert.doesNotThrow(() => profilePatch({ order: [...cards].reverse(), hidden: ['equipo', 'adguard'] }));
    assert.throws(() => profilePatch({ order: ['finanzas', 'agenda', 'hogar', 'red', 'pendientes', 'metas'] }));
    assert.throws(() => profilePatch({ hidden: cards }), /perfil/);
    assert.doesNotThrow(() => profilePatch({ menuHidden: ['compras', 'asistente'], tabsHidden: ['presupuesto', 'redes'] }));
    assert.throws(() => profilePatch({ menuHidden: ['ajustes'] }));
    assert.throws(() => profilePatch({ menuHidden: ['inicio'] }));
    assert.throws(() => profilePatch({ tabsHidden: ['gastos', 'ingresos', 'presupuesto'] }));
    assert.throws(() => profilePatch({ tabsHidden: ['ajustes'] }));
});

test('El menú tiene 10 secciones y cada página antigua cae en una', () => {
    assert.equal(SECTIONS.length, 10);
    const pages = SECTIONS.flatMap(s => s.pages);
    for (const page of ['resumen', 'gastos', 'compras', 'proyectos', 'agenda', 'dispositivos', 'redes', 'asistente', 'equipo-ai', 'uso-ia', 'ajustes', 'administrador']) assert.ok(pages.includes(page), page);
    // Ingresos y Presupuesto ya no son pestañas: las direcciones y preferencias viejas caen en Finanzas
    for (const viejo of ['ingresos', 'presupuesto', 'pagos']) assert.equal(sectionOf(viejo).id, 'finanzas', viejo);
    assert.deepEqual(SECTIONS.find(s => s.id === 'finanzas').pages, ['gastos']);
    assert.deepEqual(menuOf({ admin: true }).slice(-2).map(s => s.id), ['ajustes', 'administrador']);
    // Stephany no ve Equipo AI ni Uso de IA; Inicio y Ajustes no se esconden
    assert.deepEqual(pagesOf(SECTIONS.find(s => s.id === 'ajustes'), { admin: false }), ['ajustes']);
    assert.deepEqual(menuOf({ menuHidden: ['compras', 'inicio', 'ajustes'] }).map(s => s.id), ['inicio', 'agenda', 'hogar', 'finanzas', 'entretenimiento', 'asistente', 'ajustes']);
    assert.deepEqual(pagesOf(SECTIONS.find(s => s.id === 'finanzas'), { tabsHidden: ['presupuesto', 'ingresos'] }), ['gastos']);
});

test('Gastos de la semana: total, semana anterior y las categorías principales', async () => {
    const store = openStore(':memory:');
    const app = createApp({ store, ai: { name: 'x', ask: async () => ({}) }, gmail: {}, pdfText: async () => '', env: { APP_SECRET: 'x' }, log: { error() {} } });
    const srv = createServer((req, res) => app.handle(req, res));
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    try {
        const r = await fetch(base + '/api/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: 'gabriel', password: 'una-clave-larga' }) });
        const cookie = r.headers.get('set-cookie').split(';')[0];
        const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Panama' }));
        const iso = d => new Date(now.getFullYear(), now.getMonth(), now.getDate() + d).toLocaleDateString('en-CA');
        const monday = -((now.getDay() + 6) % 7);
        const food = store.categories()[0].id;
        store.addExpense({ date: iso(monday), amount: 10, vendor: 'A', category_id: food, status: 'confirmed' });
        store.addExpense({ date: iso(monday), amount: 5.5, vendor: 'B', status: 'confirmed' });
        store.addExpense({ date: iso(monday), amount: 99, vendor: 'Borrador', status: 'draft' });
        store.addExpense({ date: iso(monday - 3), amount: 40, vendor: 'C', status: 'confirmed' });
        const week = await (await fetch(base + '/api/home/week', { headers: { Cookie: cookie } })).json();
        assert.equal(week.total, 15.5);
        assert.equal(week.count, 2);
        assert.equal(week.previous, 40);
        assert.equal(week.categories.reduce((s, c) => s + c.total, 0), 15.5);
    } finally { srv.close(); store.db.close(); }
});

test('Inicio conserva el orden anterior, añade bloques y respeta los pagos ocultos', () => {
    const anterior = ['lista','casa','hoy','equipo','semana','proximo','meta','adguard','atender'];
    assert.doesNotThrow(() => profilePatch({ order: anterior }));
    const { order, hidden } = normalizeCards(anterior, ['atender','antiguo'], false);
    assert.deepEqual(order.slice(0, anterior.length), anterior);
    assert.deepEqual(new Set(order), new Set(cards));
    assert.deepEqual(hidden, ['atender','pagos']);
    assert.deepEqual(normalizeCards(order, ['atender'], true).hidden, ['atender']);
    assert.ok(!normalizeCards(order, cards.filter(x => x !== 'equipo'), false).hidden.includes('proximo'));
    assert.doesNotThrow(() => profilePatch({ order, hidden, widths: WIDTHS, compact: true, menuHidden: ['entretenimiento'] }));
    for (const widths of [{ casa: 5 }, { casa: 1.5 }, { otro: 2 }, [], null]) assert.throws(() => profilePatch({ widths }));
    assert.throws(() => profilePatch({ compact: 1 }));
});

test('Cuatro accesos móviles independientes del menú, sin duplicados ni permisos adicionales', () => {
    // sin «Más»: el menú completo se abre con el botón de arriba a la izquierda
    assert.deepEqual(bottomOf().map(s => s.id), ['inicio','finanzas','agenda','hogar']);
    assert.deepEqual(bottomOf(['inicio','finanzas','agenda','mas']).map(s => s.id), ['inicio','finanzas','agenda','hogar']);
    const bottom = ['administrador','entretenimiento','hogar','compras'];
    assert.doesNotThrow(() => profilePatch({ bottom }));
    const visible = bottomOf(bottom, { admin:false, menuHidden:['hogar'], tabsHidden:['dispositivos'] });
    assert.deepEqual(visible.map(s => s.id), ['entretenimiento','hogar','compras','inicio']);
    assert.deepEqual(visible[1].visible, ['redes']);
    for (const id of ['asistente','compras','otro']) assert.throws(() => profilePatch({ bottom: [...bottom.slice(1), id] }));
    assert.throws(() => profilePatch({ bottom: ['mas'] }));
});

test('Personalizar persiste por perfil sin mezclar bloques, menú, barra ni tema', () => {
    const store = openStore(':memory:');
    try {
        const home = household(store, {}, {});
        const owner = { id:'owner' }, member = { id:'member' };
        const first = { order:[...cards].reverse(), hidden:['pagos'], widths:{casa:4}, compact:true,
            bottom:['mas','compras','agenda','hogar'], menuHidden:['entretenimiento'] };
        const second = { hidden:['sonando'], compact:false, widths:{casa:1}, mode:'light' };
        home.save(owner, {mode:'dark'});
        home.save(owner, first);
        home.save(member, second);
        assert.throws(() => home.save(member, {widths:{casa:0}, compact:true}), /perfil/);
        const reopened = household(store, {}, {});
        assert.deepEqual(reopened.describe(owner).preferences, {...first,mode:'dark'});
        assert.deepEqual(reopened.describe(member).preferences, second);
    } finally { store.db.close(); }
});

test('el teléfono puede guardar su propia vista del menú y del Inicio', () => {
    assert.doesNotThrow(() => profilePatch({ phone: { menuHidden: ['compras'], tabsHidden: ['proyectos'], order: [...cards], hidden: ['meta'], start: 'agenda' } }));
    assert.doesNotThrow(() => profilePatch({ phone: null }));
    assert.throws(() => profilePatch({ phone: { mode: 'light' } }), 'solo campos del menú y del Inicio');
    assert.throws(() => profilePatch({ phone: { menuHidden: ['no-existe'] } }));
    assert.throws(() => profilePatch({ phone: { tabsHidden: ['gastos', 'ingresos', 'presupuesto'] } }), 'una sección sin pestañas');
    assert.throws(() => profilePatch({ phone: [] }));
});
