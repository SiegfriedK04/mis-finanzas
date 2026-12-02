// Todo lo que se guarda: categorías con su presupuesto, gastos (manuales, de Gmail o de una foto), listas de compra,
// pagos recurrentes (facturas y suscripciones) y ajustes. SQLite de Node (node:sqlite): un solo archivo, nada que instalar.
// openStore(':memory:') da una base vacía para las pruebas.
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_CATEGORIES = [
    ['Supermercado', '🛒', '#34e89e'], ['Restaurantes y delivery', '🍽️', '#f59e0b'], ['Transporte y gasolina', '⛽', '#38bdf8'],
    ['Servicios de la casa', '💡', '#facc15'], ['Salud', '🩺', '#f87171'], ['Suscripciones', '🔁', '#a78bfa'],
    ['Compras', '🛍️', '#2ee6d6'], ['Entretenimiento', '🎮', '#f472b6'], ['Educación', '📚', '#60a5fa'],
    ['Bancos y comisiones', '🏦', '#94a3b8'], ['Otros', '•', '#a8a7a1'],
];
// what a receipt says it is (rules.mjs / Codex) → the category it lands in
export const KIND_CATEGORY = {
    electricity: 'Servicios de la casa', water: 'Servicios de la casa', gas: 'Servicios de la casa', internet: 'Servicios de la casa',
    phone: 'Servicios de la casa', garbage: 'Servicios de la casa', groceries: 'Supermercado', restaurant: 'Restaurantes y delivery',
    store: 'Compras', fuel: 'Transporte y gasolina', digital: 'Entretenimiento', subscription: 'Suscripciones', bank: 'Bancos y comisiones',
    health: 'Salud', other: 'Otros',
};
export const CADENCES = { weekly: 7, monthly: 1, quarterly: 3, yearly: 12 };

const today = () => new Date().toLocaleDateString('en-CA');            // YYYY-MM-DD in local time
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(s));
const round2 = (n) => Math.round(Number(n) * 100) / 100;
// the next due date after `day` for a cadence; the 31st of a month becomes the month's last day
export function advance(day, cadence) {
    const [y, m, d] = day.split('-').map(Number);
    if (cadence === 'weekly') { const t = new Date(y, m - 1, d + 7); return t.toLocaleDateString('en-CA'); }
    const add = CADENCES[cadence] ?? 1, last = new Date(y, m - 1 + add + 1, 0).getDate();
    return new Date(y, m - 1 + add, Math.min(d, last)).toLocaleDateString('en-CA');
}

export function openStore(file) {
    const db = new DatabaseSync(file);
    db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS category (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, icon TEXT, color TEXT, budget REAL, sort INTEGER DEFAULT 0, archived INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS expense (id INTEGER PRIMARY KEY, date TEXT NOT NULL, amount REAL, vendor TEXT, category_id INTEGER REFERENCES category(id),
            note TEXT, method TEXT, source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'confirmed', source_key TEXT UNIQUE, data TEXT,
            created INTEGER NOT NULL, updated INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS expense_date ON expense(date);
        CREATE TABLE IF NOT EXISTS budget_month (month TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES category(id) ON DELETE CASCADE, amount REAL, PRIMARY KEY (month, category_id));
        CREATE TABLE IF NOT EXISTS shop_list (id INTEGER PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL, archived INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS shop_item (id INTEGER PRIMARY KEY, list_id INTEGER NOT NULL REFERENCES shop_list(id) ON DELETE CASCADE, name TEXT NOT NULL, qty TEXT,
            price REAL, done INTEGER DEFAULT 0, created INTEGER NOT NULL, done_at INTEGER);
        CREATE TABLE IF NOT EXISTS recurring (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, amount REAL, cadence TEXT NOT NULL DEFAULT 'monthly',
            next_due TEXT NOT NULL, category_id INTEGER REFERENCES category(id), match TEXT, note TEXT, active INTEGER DEFAULT 1, last_paid TEXT);
        CREATE TABLE IF NOT EXISTS mail_seen (msg_id TEXT PRIMARY KEY, ts INTEGER NOT NULL, result TEXT);
        CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT);`);
    if (!db.prepare('SELECT COUNT(*) n FROM category').get().n) {
        const ins = db.prepare('INSERT INTO category (name, icon, color, sort) VALUES (?, ?, ?, ?)');
        DEFAULT_CATEGORIES.forEach(([n, i, c], k) => ins.run(n, i, c, k));
    }
    const now = () => Date.now();
    const tx = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

    /* ---------- settings ---------- */
    const getSetting = (k, dflt = null) => { const r = db.prepare('SELECT value FROM setting WHERE key = ?').get(k); return r ? JSON.parse(r.value) : dflt; };
    const setSetting = (k, v) => db.prepare('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, JSON.stringify(v));

    /* ---------- categories ---------- */
    const categories = () => db.prepare('SELECT * FROM category WHERE archived = 0 ORDER BY sort, name').all();
    const categoryByName = (name) => db.prepare('SELECT * FROM category WHERE name = ? AND archived = 0').get(name) || null;
    const otherId = () => categoryByName('Otros')?.id ?? categories().at(-1)?.id ?? null;
    function saveCategory(c) {
        const name = String(c.name || '').trim().slice(0, 60);
        if (!name) { throw new Error('Ponle un nombre a la categoría'); }
        const budget = c.budget === '' || c.budget == null ? null : round2(c.budget);
        if (budget !== null && !(budget >= 0)) { throw new Error('El presupuesto tiene que ser un número'); }
        if (c.id) { db.prepare('UPDATE category SET name = ?, icon = ?, color = ?, budget = ? WHERE id = ?').run(name, c.icon || null, c.color || null, budget, Number(c.id)); return Number(c.id); }
        const sort = (db.prepare('SELECT MAX(sort) m FROM category').get().m ?? 0) + 1;
        return Number(db.prepare('INSERT INTO category (name, icon, color, budget, sort) VALUES (?, ?, ?, ?, ?)').run(name, c.icon || '•', c.color || '#a8a7a1', budget, sort).lastInsertRowid);
    }
    // archived, not deleted: its old expenses keep their category
    const archiveCategory = (id) => db.prepare('UPDATE category SET archived = 1 WHERE id = ?').run(Number(id));

    /* ---------- expenses ---------- */
    const rowOut = (r) => r && { ...r, data: r.data ? JSON.parse(r.data) : null };
    function cleanExpense(e, { draft = false } = {}) {
        const date = isDay(e.date) ? e.date : today();
        const amount = e.amount === '' || e.amount == null ? null : round2(e.amount);
        if (!draft && (amount === null || !Number.isFinite(amount))) { throw new Error('Falta el monto'); }
        if (amount !== null && (!Number.isFinite(amount) || Math.abs(amount) > 1e7)) { throw new Error('El monto no es válido'); }
        const category_id = e.category_id ? Number(e.category_id) : otherId();
        return { date, amount, vendor: String(e.vendor || '').trim().slice(0, 120) || null, category_id, note: String(e.note || '').trim().slice(0, 500) || null,
            method: String(e.method || '').trim().slice(0, 40) || null };
    }
    function addExpense(e) {
        const x = cleanExpense(e, { draft: e.status === 'draft' });
        const t = now();
        const r = db.prepare(`INSERT INTO expense (date, amount, vendor, category_id, note, method, source, status, source_key, data, created, updated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(source_key) DO NOTHING`)
            .run(x.date, x.amount, x.vendor, x.category_id, x.note, x.method, e.source || 'manual', e.status === 'draft' ? 'draft' : 'confirmed',
                 e.source_key || null, e.data ? JSON.stringify(e.data) : null, t, t);
        return r.changes ? Number(r.lastInsertRowid) : null;          // null: that email/document was saved before
    }
    const getExpense = (id) => rowOut(db.prepare('SELECT * FROM expense WHERE id = ?').get(Number(id)));
    function updateExpense(id, e) {
        const old = getExpense(id);
        if (!old) { throw new Error('Ese gasto ya no existe'); }
        const x = cleanExpense({ ...old, ...e }, { draft: (e.status ?? old.status) === 'draft' });
        const status = e.status === 'confirmed' || e.status === 'draft' ? e.status : old.status;
        db.prepare('UPDATE expense SET date = ?, amount = ?, vendor = ?, category_id = ?, note = ?, method = ?, status = ?, updated = ? WHERE id = ?')
            .run(x.date, x.amount, x.vendor, x.category_id, x.note, x.method, status, now(), Number(id));
        const got = getExpense(id);
        if (old.status === 'draft' && status === 'confirmed') { markRecurringPaid(got); }
        return got;
    }
    const deleteExpense = (id) => db.prepare('DELETE FROM expense WHERE id = ?').run(Number(id));
    function expenses({ month = null, category_id = null, status = 'confirmed', q = '' } = {}) {
        const where = ['status = ?'], args = [status];
        if (month) { where.push("substr(date, 1, 7) = ?"); args.push(month); }
        if (category_id) { where.push('category_id = ?'); args.push(Number(category_id)); }
        if (q) { where.push('(vendor LIKE ? OR note LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
        return db.prepare(`SELECT * FROM expense WHERE ${where.join(' AND ')} ORDER BY date DESC, id DESC LIMIT 1000`).all(...args).map(rowOut);
    }
    // a confirmed expense that looks like this one (same amount, vendor's first word, within 3 days): shown on a draft
    function possibleDuplicate(e) {
        if (e.amount == null) { return null; }
        const word = String(e.vendor || '').toLowerCase().split(/\s+/)[0] || '';
        return db.prepare(`SELECT id, date, amount, vendor FROM expense WHERE status = 'confirmed' AND id != ? AND abs(amount - ?) < 0.005
            AND abs(julianday(date) - julianday(?)) <= 3 AND lower(coalesce(vendor, '')) LIKE ? LIMIT 1`).get(e.id || 0, e.amount, e.date, `${word}%`) || null;
    }
    const drafts = () => expenses({ status: 'draft' }).map(d => ({ ...d, duplicate: possibleDuplicate(d) }));

    /* ---------- budget: the month's spending against each category's budget ---------- */
    function setBudget(category_id, amount, month = null) {
        const v = amount === '' || amount == null ? null : round2(amount);
        if (v !== null && !(v >= 0)) { throw new Error('El presupuesto tiene que ser un número'); }
        if (month) { db.prepare('INSERT INTO budget_month (month, category_id, amount) VALUES (?, ?, ?) ON CONFLICT(month, category_id) DO UPDATE SET amount = excluded.amount').run(month, Number(category_id), v); }
        else { db.prepare('UPDATE category SET budget = ? WHERE id = ?').run(v, Number(category_id)); }
    }
    function summary(month) {
        const spent = new Map(db.prepare(`SELECT category_id id, SUM(amount) s, COUNT(*) n FROM expense WHERE status = 'confirmed' AND substr(date, 1, 7) = ? GROUP BY category_id`).all(month).map(r => [r.id, r]));
        const override = new Map(db.prepare('SELECT category_id id, amount FROM budget_month WHERE month = ?').all(month).map(r => [r.id, r.amount]));
        const rows = categories().map(c => {
            const s = spent.get(c.id);
            const budget = override.has(c.id) ? override.get(c.id) : c.budget;
            return { ...c, budget, monthBudget: override.has(c.id), spent: round2(s?.s || 0), count: s?.n || 0 };
        });
        const total = round2(rows.reduce((a, r) => a + r.spent, 0)), budget = round2(rows.reduce((a, r) => a + (r.budget || 0), 0));
        // the last 6 months, for the trend line
        const [y, m] = month.split('-').map(Number);
        const months = Array.from({ length: 6 }, (_, i) => new Date(y, m - 6 + i, 1).toLocaleDateString('en-CA').slice(0, 7));
        const byMonth = new Map(db.prepare(`SELECT substr(date, 1, 7) m, SUM(amount) s FROM expense WHERE status = 'confirmed' AND substr(date, 1, 7) >= ? GROUP BY m`).all(months[0]).map(r => [r.m, r.s]));
        return { month, total, budget, categories: rows, trend: months.map(mm => ({ month: mm, total: round2(byMonth.get(mm) || 0) })) };
    }

    /* ---------- shopping lists ---------- */
    const lists = () => db.prepare('SELECT * FROM shop_list WHERE archived = 0 ORDER BY id').all().map(l => ({ ...l, items: db.prepare('SELECT * FROM shop_item WHERE list_id = ? ORDER BY done, id').all(l.id) }));
    const addList = (name) => Number(db.prepare('INSERT INTO shop_list (name, created) VALUES (?, ?)').run(String(name || 'Lista').trim().slice(0, 60) || 'Lista', now()).lastInsertRowid);
    const renameList = (id, name) => db.prepare('UPDATE shop_list SET name = ? WHERE id = ?').run(String(name || '').trim().slice(0, 60) || 'Lista', Number(id));
    const deleteList = (id) => db.prepare('DELETE FROM shop_list WHERE id = ?').run(Number(id));
    function addItem(list_id, it) {
        const name = String(it.name || '').trim().slice(0, 120);
        if (!name) { throw new Error('Escribe qué hay que comprar'); }
        const price = it.price === '' || it.price == null ? null : round2(it.price);
        return Number(db.prepare('INSERT INTO shop_item (list_id, name, qty, price, created) VALUES (?, ?, ?, ?, ?)').run(Number(list_id), name, String(it.qty || '').slice(0, 20) || null, Number.isFinite(price) ? price : null, now()).lastInsertRowid);
    }
    function updateItem(id, it) {
        const old = db.prepare('SELECT * FROM shop_item WHERE id = ?').get(Number(id));
        if (!old) { throw new Error('Ese artículo ya no existe'); }
        const done = it.done === undefined ? old.done : it.done ? 1 : 0;
        const price = it.price === undefined ? old.price : it.price === '' || it.price == null ? null : round2(it.price);
        db.prepare('UPDATE shop_item SET name = ?, qty = ?, price = ?, done = ?, done_at = ? WHERE id = ?')
            .run(String(it.name ?? old.name).trim().slice(0, 120) || old.name, it.qty === undefined ? old.qty : String(it.qty || '').slice(0, 20) || null,
                 Number.isFinite(price) ? price : null, done, done ? (old.done_at || now()) : null, Number(id));
    }
    const deleteItem = (id) => db.prepare('DELETE FROM shop_item WHERE id = ?').run(Number(id));
    const clearDone = (list_id) => db.prepare('DELETE FROM shop_item WHERE list_id = ? AND done = 1').run(Number(list_id));
    // "Pagué esto": the ticked items with a price become one expense, and leave the list
    function checkout(list_id, { vendor, category_id, date, amount } = {}) {
        const list = db.prepare('SELECT * FROM shop_list WHERE id = ?').get(Number(list_id));
        if (!list) { throw new Error('Esa lista ya no existe'); }
        const done = db.prepare('SELECT * FROM shop_item WHERE list_id = ? AND done = 1').all(list.id);
        if (!done.length) { throw new Error('Marca primero lo que compraste'); }
        const total = amount != null && amount !== '' ? round2(amount) : round2(done.reduce((s, i) => s + (i.price || 0), 0));
        if (!(total > 0)) { throw new Error('Escribe el total que pagaste'); }
        return tx(() => {
            const id = addExpense({ date, amount: total, vendor: vendor || list.name, category_id: category_id || categoryByName('Supermercado')?.id, note: done.map(i => i.name).join(', ').slice(0, 500),
                source: 'list', data: { items: done.map(i => ({ name: i.name, qty: i.qty, price: i.price })) } });
            clearDone(list.id);
            return id;
        });
    }

    /* ---------- recurring payments: bills and subscriptions ---------- */
    function cleanRecurring(r) {
        const name = String(r.name || '').trim().slice(0, 80);
        if (!name) { throw new Error('Ponle un nombre'); }
        if (!CADENCES[r.cadence]) { throw new Error('Elige cada cuánto se paga'); }
        if (!isDay(r.next_due)) { throw new Error('Elige la próxima fecha de pago'); }
        const amount = r.amount === '' || r.amount == null ? null : round2(r.amount);
        return { kind: r.kind === 'subscription' ? 'subscription' : 'bill', name, amount: Number.isFinite(amount) ? amount : null, cadence: r.cadence, next_due: r.next_due,
            category_id: r.category_id ? Number(r.category_id) : categoryByName(r.kind === 'subscription' ? 'Suscripciones' : 'Servicios de la casa')?.id ?? otherId(),
            match: String(r.match || '').trim().slice(0, 80) || null, note: String(r.note || '').trim().slice(0, 300) || null };
    }
    const recurring = () => db.prepare('SELECT * FROM recurring WHERE active = 1 ORDER BY next_due, name').all();
    function saveRecurring(r) {
        const x = cleanRecurring(r);
        if (r.id) { db.prepare('UPDATE recurring SET kind = ?, name = ?, amount = ?, cadence = ?, next_due = ?, category_id = ?, match = ?, note = ? WHERE id = ?')
            .run(x.kind, x.name, x.amount, x.cadence, x.next_due, x.category_id, x.match, x.note, Number(r.id)); return Number(r.id); }
        return Number(db.prepare('INSERT INTO recurring (kind, name, amount, cadence, next_due, category_id, match, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .run(x.kind, x.name, x.amount, x.cadence, x.next_due, x.category_id, x.match, x.note).lastInsertRowid);
    }
    const stopRecurring = (id) => db.prepare('UPDATE recurring SET active = 0 WHERE id = ?').run(Number(id));
    // "Pagado": the expense (amount = what was paid, the usual one by default) and the next due date
    function payRecurring(id, { amount, date } = {}) {
        const r = db.prepare('SELECT * FROM recurring WHERE id = ?').get(Number(id));
        if (!r) { throw new Error('Ese pago ya no existe'); }
        const paid = amount != null && amount !== '' ? round2(amount) : r.amount;
        if (!(paid > 0)) { throw new Error('Escribe cuánto pagaste'); }
        return tx(() => {
            const eid = addExpense({ date: isDay(date) ? date : today(), amount: paid, vendor: r.name, category_id: r.category_id, source: 'recurring', note: r.kind === 'subscription' ? 'Suscripción' : 'Pago recurrente' });
            db.prepare('UPDATE recurring SET next_due = ?, last_paid = ? WHERE id = ?').run(advance(r.next_due, r.cadence), isDay(date) ? date : today(), r.id);
            return eid;
        });
    }
    // a confirmed email receipt that is one of these payments moves its due date on by itself
    function markRecurringPaid(e) {
        const hay = `${e.vendor || ''} ${e.data?.summary || ''} ${e.data?.subject || ''}`.toLowerCase();
        for (const r of recurring()) {
            const key = String(r.match || r.name).toLowerCase().trim();
            if (!key || !hay.includes(key)) { continue; }
            if (r.amount && e.amount && Math.abs(e.amount - r.amount) > Math.max(1, r.amount * 0.35)) { continue; }
            if (r.last_paid && r.last_paid >= e.date) { continue; }
            db.prepare('UPDATE recurring SET next_due = ?, last_paid = ? WHERE id = ?').run(e.date >= r.next_due ? advance(e.date, r.cadence) : advance(r.next_due, r.cadence), e.date, r.id);
            return r.id;
        }
        return null;
    }

    /* ---------- Gmail bookkeeping ---------- */
    const seen = (msgId) => !!db.prepare('SELECT 1 FROM mail_seen WHERE msg_id = ?').get(msgId);
    const markSeen = (msgId, result) => db.prepare('INSERT OR REPLACE INTO mail_seen (msg_id, ts, result) VALUES (?, ?, ?)').run(msgId, now(), String(result || '').slice(0, 200));

    return { db, getSetting, setSetting, categories, categoryByName, saveCategory, archiveCategory, addExpense, getExpense, updateExpense, deleteExpense, expenses, drafts,
        possibleDuplicate, setBudget, summary, lists, addList, renameList, deleteList, addItem, updateItem, deleteItem, clearDone, checkout, recurring, saveRecurring,
        stopRecurring, payRecurring, markRecurringPaid, seen, markSeen };
}
