import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openStore } from '../server/db.mjs';
import { createApp } from '../server/api.mjs';
import { profilePatch, cards } from '../server/household.mjs';
import { SECTIONS, menuOf, pagesOf, sectionOf } from '../web/lib/secciones.js';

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

test('El menú tiene 9 secciones y cada página antigua cae en una', () => {
    assert.equal(SECTIONS.length, 9);
    const pages = SECTIONS.flatMap(s => s.pages);
    for (const page of ['resumen', 'ingresos', 'gastos', 'presupuesto', 'compras', 'proyectos', 'agenda', 'dispositivos', 'redes', 'asistente', 'equipo-ai', 'uso-ia', 'ajustes', 'administrador']) assert.ok(pages.includes(page), page);
    assert.equal(sectionOf('ingresos').id, 'finanzas');
    assert.deepEqual(menuOf({ admin: true }).slice(-2).map(s => s.id), ['ajustes', 'administrador']);
    // Stephany no ve Equipo AI ni Uso de IA; Inicio y Ajustes no se esconden
    assert.deepEqual(pagesOf(SECTIONS.find(s => s.id === 'ajustes'), { admin: false }), ['ajustes']);
    assert.deepEqual(menuOf({ menuHidden: ['compras', 'inicio', 'ajustes'] }).map(s => s.id), ['inicio', 'agenda', 'hogar', 'finanzas', 'entretenimiento', 'asistente', 'ajustes']);
    assert.deepEqual(pagesOf(SECTIONS.find(s => s.id === 'finanzas'), { tabsHidden: ['presupuesto'] }), ['gastos', 'ingresos']);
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
