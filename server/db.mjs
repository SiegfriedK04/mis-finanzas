import { AsyncLocalStorage } from 'node:async_hooks';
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
export const CADENCES = { daily: 1, weekly: 7, biweekly: 14, monthly: 1, quarterly: 3, semiannual: 6, yearly: 12, custom: 0 };

const today = () => new Date().toLocaleDateString('en-CA');            // YYYY-MM-DD in local time
// solo días que existen (2026-02-30 no) y en un rango razonable
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && s >= '2000-01-01' && s <= '2099-12-31' && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const round2 = (n) => Math.round(Number(n) * 100) / 100;
// the next due date after `day` for a cadence; the 31st of a month becomes the month's last day
export function advance(day, cadence, customDays = null) {
    const [y, m, d] = day.split('-').map(Number);
    if (['daily', 'weekly', 'biweekly', 'custom'].includes(cadence)) {
        const days = cadence === 'daily' ? 1 : cadence === 'weekly' ? 7 : cadence === 'biweekly' ? 14 : Math.max(1, Number(customDays) || 1);
        return new Date(y, m - 1, d + days).toLocaleDateString('en-CA');
    }
    const add = CADENCES[cadence] ?? 1, last = new Date(y, m - 1 + add + 1, 0).getDate();
    return new Date(y, m - 1 + add, Math.min(d, last)).toLocaleDateString('en-CA');
}

export function openStore(file) {
    const db = new DatabaseSync(file);
    db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS category (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, icon TEXT, color TEXT, budget REAL, sort INTEGER DEFAULT 0, archived INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS person (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL DEFAULT '#007aff', scope TEXT NOT NULL DEFAULT 'member', archived INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS expense (id INTEGER PRIMARY KEY, date TEXT NOT NULL, amount REAL, vendor TEXT, category_id INTEGER REFERENCES category(id),
            note TEXT, method TEXT, source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'confirmed', source_key TEXT UNIQUE, data TEXT,
            created INTEGER NOT NULL, updated INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS expense_date ON expense(date);
        CREATE TABLE IF NOT EXISTS budget_month (month TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES category(id) ON DELETE CASCADE, amount REAL, PRIMARY KEY (month, category_id));
        CREATE TABLE IF NOT EXISTS personal_budget (person_id INTEGER NOT NULL REFERENCES person(id), month TEXT NOT NULL DEFAULT '*', category_id INTEGER NOT NULL REFERENCES category(id) ON DELETE CASCADE, amount REAL, PRIMARY KEY (person_id, month, category_id));
        CREATE TABLE IF NOT EXISTS shop_list (id INTEGER PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL, archived INTEGER DEFAULT 0, repeatable INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS shop_item (id INTEGER PRIMARY KEY, list_id INTEGER NOT NULL REFERENCES shop_list(id) ON DELETE CASCADE, name TEXT NOT NULL, qty TEXT,
            price REAL, done INTEGER DEFAULT 0, created INTEGER NOT NULL, done_at INTEGER, url TEXT, note TEXT);
        CREATE TABLE IF NOT EXISTS recurring (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, amount REAL, cadence TEXT NOT NULL DEFAULT 'monthly',
            next_due TEXT NOT NULL, category_id INTEGER REFERENCES category(id), match TEXT, note TEXT, active INTEGER DEFAULT 1, last_paid TEXT);
        CREATE TABLE IF NOT EXISTS project (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, target_amount REAL NOT NULL DEFAULT 0,
            deadline TEXT, priority TEXT NOT NULL DEFAULT 'medium', status TEXT NOT NULL DEFAULT 'active', color TEXT DEFAULT '#5b8cff',
            archived INTEGER DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS project_contribution (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES project(id) ON DELETE CASCADE,
            amount REAL NOT NULL, date TEXT NOT NULL, note TEXT, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS project_task (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES project(id) ON DELETE CASCADE,
            title TEXT NOT NULL, description TEXT, due_date TEXT, reminder_days INTEGER NOT NULL DEFAULT 0, priority TEXT NOT NULL DEFAULT 'medium',
            status TEXT NOT NULL DEFAULT 'pending', estimated_cost REAL, sort INTEGER DEFAULT 0, completed_at INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS project_task_due ON project_task(due_date, status);
        CREATE TABLE IF NOT EXISTS calendar_event (id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT, date TEXT NOT NULL, time TEXT,
            color TEXT NOT NULL DEFAULT '#007aff', created INTEGER NOT NULL, updated INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS calendar_event_date ON calendar_event(date, time);
        CREATE TABLE IF NOT EXISTS income_source (id INTEGER PRIMARY KEY, name TEXT NOT NULL, person_id INTEGER NOT NULL REFERENCES person(id), amount REAL NOT NULL,
            cadence TEXT NOT NULL DEFAULT 'monthly', start_date TEXT NOT NULL, active INTEGER DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS income_entry (id INTEGER PRIMARY KEY, source_id INTEGER REFERENCES income_source(id) ON DELETE SET NULL,
            person_id INTEGER NOT NULL REFERENCES person(id), name TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL, note TEXT, created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS income_entry_date ON income_entry(date, person_id);
        CREATE TABLE IF NOT EXISTS income_exception (source_id INTEGER NOT NULL REFERENCES income_source(id) ON DELETE CASCADE, date TEXT NOT NULL,
            created INTEGER NOT NULL, PRIMARY KEY (source_id, date));
        CREATE TABLE IF NOT EXISTS mail_seen (msg_id TEXT PRIMARY KEY, ts INTEGER NOT NULL, result TEXT);
        CREATE TABLE IF NOT EXISTS net_event (
            id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT, duration_ms INTEGER
        );
        CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT);`);
    // Existing installations gain the optional project link without replacing their database.
    const actor=new AsyncLocalStorage();
    const asProfile=(id,fn)=>actor.run(id,fn);
    db.function('hub_profile',()=>actor.getStore()||null);
    for(const [table,column,type] of [['calendar_event','private_for','TEXT'],['project_task','private_for','TEXT'],['expense','recurring_id','INTEGER'],['expense','created_by','TEXT'],['expense','updated_by','TEXT'],['income_entry','created_by','TEXT']]){
        if(!db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name===column))
            db.exec('ALTER TABLE '+table+' ADD COLUMN '+column+' '+type);
    }
    db.exec(`
        CREATE TEMP TRIGGER expense_actor AFTER INSERT ON expense WHEN hub_profile() IS NOT NULL
        BEGIN UPDATE expense SET created_by=hub_profile() WHERE id=NEW.id; END;
        CREATE TEMP TRIGGER expense_editor AFTER UPDATE OF amount,date,category_id,note,vendor,person_id,status ON expense WHEN hub_profile() IS NOT NULL
        BEGIN UPDATE expense SET updated_by=hub_profile() WHERE id=NEW.id; END;
        CREATE TEMP TRIGGER income_actor AFTER INSERT ON income_entry WHEN NEW.source_id IS NULL
        BEGIN UPDATE income_entry SET created_by=hub_profile() WHERE id=NEW.id; END;
    `);
    function privacy(input,existing=null){
        if(input.isPrivate===undefined)return existing;
        if(input.isPrivate && !actor.getStore())throw Error('Falta el perfil');
        return input.isPrivate?actor.getStore():null;
    }
    if (!db.prepare('PRAGMA table_info(expense)').all().some(c => c.name === 'project_id')) { db.exec('ALTER TABLE expense ADD COLUMN project_id INTEGER'); }
    if (!db.prepare('PRAGMA table_info(shop_list)').all().some(c => c.name === 'repeatable')) { db.exec('ALTER TABLE shop_list ADD COLUMN repeatable INTEGER DEFAULT 0'); }
    if (!db.prepare('PRAGMA table_info(shop_item)').all().some(c => c.name === 'url')) { db.exec('ALTER TABLE shop_item ADD COLUMN url TEXT'); }
    if (!db.prepare('PRAGMA table_info(shop_item)').all().some(c => c.name === 'note')) { db.exec('ALTER TABLE shop_item ADD COLUMN note TEXT'); }
    if (!db.prepare('PRAGMA table_info(expense)').all().some(c => c.name === 'person_id')) { db.exec('ALTER TABLE expense ADD COLUMN person_id INTEGER'); }
    if (!db.prepare('PRAGMA table_info(recurring)').all().some(c => c.name === 'person_id')) { db.exec('ALTER TABLE recurring ADD COLUMN person_id INTEGER'); }
    if (!db.prepare('PRAGMA table_info(recurring)').all().some(c => c.name === 'custom_days')) { db.exec('ALTER TABLE recurring ADD COLUMN custom_days INTEGER'); }
    if (!db.prepare('PRAGMA table_info(recurring)').all().some(c => c.name === 'auto')) { db.exec('ALTER TABLE recurring ADD COLUMN auto INTEGER NOT NULL DEFAULT 0'); }
    if (!db.prepare('PRAGMA table_info(project)').all().some(c => c.name === 'person_id')) { db.exec('ALTER TABLE project ADD COLUMN person_id INTEGER'); }
    if (!db.prepare('PRAGMA table_info(project)').all().some(c => c.name === 'monthly_commitment')) { db.exec('ALTER TABLE project ADD COLUMN monthly_commitment REAL'); }
    const seedPerson = db.prepare('INSERT OR IGNORE INTO person (name, color, scope) VALUES (?, ?, ?)');
    seedPerson.run('Familia', '#007aff', 'household');
    seedPerson.run('Gabriel', '#34c759', 'member');
    seedPerson.run('Stephany', '#af52de', 'member');
    const householdId = () => Number(db.prepare("SELECT id FROM person WHERE scope = 'household' AND archived = 0 ORDER BY id LIMIT 1").get()?.id || 1);
    db.prepare('UPDATE expense SET person_id = ? WHERE person_id IS NULL').run(householdId());
    db.prepare('UPDATE recurring SET person_id = ? WHERE person_id IS NULL').run(householdId());
    db.prepare('UPDATE project SET person_id = ? WHERE person_id IS NULL').run(householdId());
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

    /* ---------- people and income ---------- */
    const people = () => db.prepare('SELECT * FROM person WHERE archived = 0 ORDER BY CASE scope WHEN \'household\' THEN 0 ELSE 1 END, name').all();
    function savePerson(input) {
        const name = String(input.name || '').trim().slice(0, 50);
        if (!name) { throw new Error('Escribe el nombre de la persona'); }
        const color = /^#[0-9a-f]{6}$/i.test(input.color || '') ? input.color : '#007aff';
        if (input.id) { db.prepare("UPDATE person SET name = ?, color = ? WHERE id = ? AND scope != 'household'").run(name, color, Number(input.id)); return Number(input.id); }
        return Number(db.prepare("INSERT INTO person (name, color, scope) VALUES (?, ?, 'member')").run(name, color).lastInsertRowid);
    }
    function archivePerson(id) {
        const target = db.prepare('SELECT * FROM person WHERE id = ?').get(Number(id));
        if (!target || target.scope === 'household') { throw new Error('La vista Familia no se puede eliminar'); }
        const family = householdId();
        db.prepare('UPDATE expense SET person_id = ? WHERE person_id = ?').run(family, target.id);
        db.prepare('UPDATE income_entry SET person_id = ? WHERE person_id = ?').run(family, target.id);
        db.prepare('UPDATE income_source SET person_id = ? WHERE person_id = ?').run(family, target.id);
        db.prepare('UPDATE person SET archived = 1 WHERE id = ?').run(target.id);
    }
    function nextIncomeDate(source, after = today()) {
        let due = source.start_date, guard = 0;
        while (due < after && guard++ < 2000) { due = advance(due, source.cadence); }
        return due;
    }
    const incomeSources = () => db.prepare(`SELECT s.*, p.name person_name, p.color person_color FROM income_source s JOIN person p ON p.id=s.person_id
        WHERE s.active=1 ORDER BY p.scope DESC, p.name, s.name`).all().map(s => ({ ...s, next_due: nextIncomeDate(s) }));
    function saveIncomeSource(input) {
        const name = String(input.name || '').trim().slice(0, 80), amount = round2(input.amount), personId = Number(input.person_id || householdId());
        const cadence = ['weekly', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'yearly'].includes(input.cadence) ? input.cadence : 'monthly';
        const startDate = isDay(input.start_date) ? input.start_date : today();
        if (!name) { throw new Error('Escribe el nombre del ingreso'); }
        if (!(amount > 0)) { throw new Error('El ingreso debe ser mayor que cero'); }
        if (!db.prepare('SELECT 1 FROM person WHERE id=? AND archived=0').get(personId)) { throw new Error('Selecciona una persona válida'); }
        if (input.id) {
            db.prepare('UPDATE income_source SET name=?, person_id=?, amount=?, cadence=?, start_date=?, updated=? WHERE id=?')
                .run(name, personId, amount, cadence, startDate, now(), Number(input.id));
            syncDueIncomes(today(), Number(input.id));
            return Number(input.id);
        }
        const t = now();
        const id = Number(db.prepare('INSERT INTO income_source (name, person_id, amount, cadence, start_date, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(name, personId, amount, cadence, startDate, t, t).lastInsertRowid);
        syncDueIncomes(today(), id);
        return id;
    }
    const stopIncomeSource = (id) => db.prepare('UPDATE income_source SET active=0, updated=? WHERE id=?').run(now(), Number(id));
    function addIncome(input) {
        const source = input.source_id ? db.prepare('SELECT * FROM income_source WHERE id=?').get(Number(input.source_id)) : null;
        const personId = Number(input.person_id || source?.person_id || householdId()), amount = round2(input.amount ?? source?.amount);
        const name = String(input.name || source?.name || '').trim().slice(0, 80), date = isDay(input.date) ? input.date : today();
        if (!name) { throw new Error('Escribe el nombre del ingreso'); }
        if (!(amount > 0)) { throw new Error('El ingreso debe ser mayor que cero'); }
        if (source?.id) {
            const existing = db.prepare('SELECT id FROM income_entry WHERE source_id=? AND date=?').get(source.id, date);
            if (existing) { return Number(existing.id); }
        }
        return Number(db.prepare('INSERT INTO income_entry (source_id, person_id, name, amount, date, note, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(source?.id || null, personId, name, amount, date, String(input.note || '').trim().slice(0, 300) || null, now()).lastInsertRowid);
    }
    function incomeSchedule({ from, to, person_id = null } = {}) {
        if (!isDay(from) || !isDay(to)) { return []; }
        const personal = person_id && Number(person_id) !== householdId(), result = [];
        for (const source of incomeSources().filter(s => !personal || s.person_id === Number(person_id))) {
            let due = source.start_date, guard = 0;
            while (due < from && guard++ < 2000) { due = advance(due, source.cadence); }
            while (due <= to && guard++ < 2000) {
                const excluded = db.prepare('SELECT 1 FROM income_exception WHERE source_id=? AND date=?').get(source.id, due);
                if (!excluded) { result.push({ ...source, due }); }
                due = advance(due, source.cadence);
            }
        }
        return result.sort((a, b) => a.due.localeCompare(b.due) || a.person_name.localeCompare(b.person_name));
    }
    function syncDueIncomes(until = today(), onlySourceId = null) {
        if (!isDay(until)) { return 0; }
        let added = 0;
        const sources = incomeSources().filter(s => s.cadence === 'biweekly' && (!onlySourceId || s.id === Number(onlySourceId)));
        for (const source of sources) {
            let due = source.start_date, guard = 0;
            while (due <= until && guard++ < 2000) {
                const exists = db.prepare('SELECT 1 FROM income_entry WHERE source_id=? AND date=?').get(source.id, due);
                const excluded = db.prepare('SELECT 1 FROM income_exception WHERE source_id=? AND date=?').get(source.id, due);
                if (!exists && !excluded) {
                    db.prepare('INSERT INTO income_entry (source_id, person_id, name, amount, date, note, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
                        .run(source.id, source.person_id, source.name, source.amount, due, 'Depósito bisemanal programado', now());
                    added++;
                }
                due = advance(due, source.cadence);
            }
        }
        return added;
    }
    function incomes({ month = null, person_id = null } = {}) {
        syncDueIncomes();
        const where = [], args = [];
        if (month) { where.push("substr(i.date,1,7)=?"); args.push(month); }
        if (person_id && Number(person_id) !== householdId()) { where.push('i.person_id=?'); args.push(Number(person_id)); }
        return db.prepare(`SELECT i.*, p.name person_name, p.color person_color FROM income_entry i JOIN person p ON p.id=i.person_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.date DESC, i.id DESC`).all(...args);
    }
    function deleteIncome(id) {
        const entry = db.prepare('SELECT * FROM income_entry WHERE id=?').get(Number(id));
        if (!entry) { return; }
        if (entry.source_id) {
            db.prepare('INSERT OR IGNORE INTO income_exception (source_id,date,created) VALUES (?,?,?)').run(entry.source_id, entry.date, now());
        }
        db.prepare('DELETE FROM income_entry WHERE id=?').run(entry.id);
    }
    function expectedIncome(month, person_id = null) {
        const [year, mon] = month.split('-').map(Number), endDay = new Date(year, mon, 0).getDate();
        return round2(incomeSchedule({ from: `${month}-01`, to: `${month}-${String(endDay).padStart(2, '0')}`, person_id }).reduce((sum, s) => sum + s.amount, 0));
    }

    /* ---------- expenses ---------- */
    const rowOut = (r) => r && { ...r, data: r.data ? JSON.parse(r.data) : null };
    function cleanExpense(e, { draft = false } = {}) {
        const date = isDay(e.date) ? e.date : today();
        const amount = e.amount === '' || e.amount == null ? null : round2(e.amount);
        if (!draft && (amount === null || !Number.isFinite(amount))) { throw new Error('Falta el monto'); }
        if (amount !== null && (!Number.isFinite(amount) || Math.abs(amount) > 1e7)) { throw new Error('El monto no es válido'); }
        const category_id = e.category_id ? Number(e.category_id) : otherId();
        return { date, amount, vendor: String(e.vendor || '').trim().slice(0, 120) || null, category_id, project_id: e.project_id ? Number(e.project_id) : null, person_id: Number(e.person_id || householdId()),
            note: String(e.note || '').trim().slice(0, 500) || null, method: String(e.method || '').trim().slice(0, 40) || null };
    }
    function addExpense(e) {
        const x = cleanExpense(e, { draft: e.status === 'draft' });
        const data = e.status !== 'draft' && e.data && Object.hasOwn(e.data, 'raw')
            ? { ...e.data, raw: undefined } : e.data;
        const t = now();
        const r = db.prepare(`INSERT INTO expense (date, amount, vendor, category_id, project_id, person_id, note, method, source, status, source_key, data, created, updated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(source_key) DO NOTHING`)
            .run(x.date, x.amount, x.vendor, x.category_id, x.project_id, x.person_id, x.note, x.method, e.source || 'manual', e.status === 'draft' ? 'draft' : 'confirmed',
                 e.source_key || null, data ? JSON.stringify(data) : null, t, t);
        return r.changes ? Number(r.lastInsertRowid) : null;          // null: that email/document was saved before
    }
    const getExpense = (id) => rowOut(db.prepare('SELECT * FROM expense WHERE id = ?').get(Number(id)));
    function updateExpense(id, e) {
        const old = getExpense(id);
        if (!old) { throw new Error('Ese gasto ya no existe'); }
        const x = cleanExpense({ ...old, ...e }, { draft: (e.status ?? old.status) === 'draft' });
        const status = e.status === 'confirmed' || e.status === 'draft' ? e.status : old.status;
        db.prepare(`UPDATE expense SET date = ?, amount = ?, vendor = ?, category_id = ?, project_id = ?, person_id = ?, note = ?, method = ?, status = ?, updated = ?,
            data = json_remove(data, '$.raw') WHERE id = ?`)
            .run(x.date, x.amount, x.vendor, x.category_id, x.project_id, x.person_id, x.note, x.method, status, now(), Number(id));
        const got = getExpense(id);
        if (old.status === 'draft' && status === 'confirmed') { markRecurringPaid(got); return getExpense(id); }
        return got;
    }
    function purgeReceiptRaw({ olderThanDays = 60 } = {}) {
        if (!Number.isFinite(olderThanDays) || olderThanDays < 0) throw new Error('La antigüedad en días no es válida');
        return db.prepare(`UPDATE expense SET data = json_remove(data, '$.raw')
            WHERE status = 'draft' AND created < ? AND json_type(data, '$.raw') IS NOT NULL`)
            .run(now() - olderThanDays * 86400e3).changes;
    }
    const deleteExpense = (id) => db.prepare('DELETE FROM expense WHERE id = ?').run(Number(id));
    function expenses({ month = null, from = null, to = null, category_id = null, person_id = null, status = 'confirmed', q = '' } = {}) {
        const where = ['status = ?'], args = [status];
        if (month) { where.push("substr(date, 1, 7) = ?"); args.push(month); }
        else {
            if (isDay(from)) { where.push('date >= ?'); args.push(from); }
            if (isDay(to)) { where.push('date <= ?'); args.push(to); }
        }
        if (category_id) { where.push('category_id = ?'); args.push(Number(category_id)); }
        if (person_id && Number(person_id) !== householdId()) { where.push('person_id = ?'); args.push(Number(person_id)); }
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
    function setBudget(category_id, amount, month = null, person_id = null) {
        const v = amount === '' || amount == null ? null : round2(amount);
        if (v !== null && !(v >= 0)) { throw new Error('El presupuesto tiene que ser un número'); }
        const personId = Number(person_id || householdId());
        if (personId !== householdId()) {
            const scope = month || '*';
            db.prepare('INSERT INTO personal_budget (person_id, month, category_id, amount) VALUES (?, ?, ?, ?) ON CONFLICT(person_id, month, category_id) DO UPDATE SET amount=excluded.amount')
                .run(personId, scope, Number(category_id), v);
        } else if (month) { db.prepare('INSERT INTO budget_month (month, category_id, amount) VALUES (?, ?, ?) ON CONFLICT(month, category_id) DO UPDATE SET amount = excluded.amount').run(month, Number(category_id), v); }
        else { db.prepare('UPDATE category SET budget = ? WHERE id = ?').run(v, Number(category_id)); }
    }
    function summary(month, person_id = null) {
        const personal = person_id && Number(person_id) !== householdId(), personSql = personal ? ' AND person_id = ?' : '', personArgs = personal ? [Number(person_id)] : [];
        const spent = new Map(db.prepare(`SELECT category_id id, SUM(amount) s, COUNT(*) n FROM expense WHERE status = 'confirmed' AND substr(date, 1, 7) = ?${personSql} GROUP BY category_id`).all(month, ...personArgs).map(r => [r.id, r]));
        const defaults = personal ? new Map(db.prepare("SELECT category_id id, amount FROM personal_budget WHERE person_id=? AND month='*'").all(Number(person_id)).map(r => [r.id, r.amount])) : null;
        const override = new Map((personal ? db.prepare("SELECT category_id id, amount FROM personal_budget WHERE person_id=? AND month=?").all(Number(person_id), month) : db.prepare('SELECT category_id id, amount FROM budget_month WHERE month = ?').all(month)).map(r => [r.id, r.amount]));
        const rows = categories().map(c => {
            const s = spent.get(c.id);
            const budget = override.has(c.id) ? override.get(c.id) : personal ? defaults.get(c.id) : c.budget;
            return { ...c, budget, monthBudget: override.has(c.id), spent: round2(s?.s || 0), count: s?.n || 0 };
        });
        const total = round2(rows.reduce((a, r) => a + r.spent, 0)), budget = round2(rows.reduce((a, r) => a + (r.budget || 0), 0));
        // the last 6 months, for the trend line
        const [y, m] = month.split('-').map(Number);
        const months = Array.from({ length: 6 }, (_, i) => new Date(y, m - 6 + i, 1).toLocaleDateString('en-CA').slice(0, 7));
        const byMonth = new Map(db.prepare(`SELECT substr(date, 1, 7) m, SUM(amount) s FROM expense WHERE status = 'confirmed' AND substr(date, 1, 7) >= ?${personSql} GROUP BY m`).all(months[0], ...personArgs).map(r => [r.m, r.s]));
        const entries=incomes({month,person_id});
        const received=round2(entries.reduce((sum,row)=>sum+row.amount,0));
        const extraIncome=round2(entries.filter(row=>!row.source_id).reduce((sum,row)=>sum+row.amount,0));
        const expected=round2(expectedIncome(month,person_id)+extraIncome);
        const scheduled = scheduledRecurring(month, person_id);
        const fixedPaid = round2(db.prepare(`SELECT coalesce(SUM(amount),0) total FROM expense WHERE status='confirmed' AND (source='recurring' OR recurring_id IS NOT NULL) AND substr(date,1,7)=?${personSql}`).get(month, ...personArgs).total);
        const fixedByCategory = new Map(db.prepare(`SELECT category_id id, coalesce(SUM(amount),0) total FROM expense WHERE status='confirmed' AND (source='recurring' OR recurring_id IS NOT NULL) AND substr(date,1,7)=?${personSql} GROUP BY category_id`).all(month, ...personArgs).map(r => [r.id, r.total]));
        const variableSpent = round2(Math.max(0, total - fixedPaid));
        const scheduledTotal = round2(scheduled.reduce((a, r) => a + (r.amount || 0), 0));
        const plannedVariable = budget;
        const projectedVariable = round2(rows.reduce((sum, r) => sum + Math.max(r.budget || 0, Math.max(0, r.spent - (fixedByCategory.get(r.id) || 0))), 0));
        const projectedExpenses = round2(fixedPaid + scheduledTotal + projectedVariable);
        const unplanned = round2(rows.reduce((sum, r) => sum + Math.max(0, Math.max(0, r.spent - (fixedByCategory.get(r.id) || 0)) - (r.budget || 0)), 0));
        const applicableProjects = projects().filter(p => p.status === 'active' && (!personal || p.person_id === Number(person_id)));
        const goalCommitment = round2(applicableProjects.reduce((a, p) => a + (p.monthly_commitment ?? p.monthly_needed), 0));
        const goalSaved = round2(db.prepare(`SELECT coalesce(sum(c.amount),0) total FROM project_contribution c JOIN project p ON p.id=c.project_id WHERE substr(c.date,1,7)=? AND p.archived=0${personal ? ' AND p.person_id=?' : ''}`).get(month, ...personArgs).total);
        const goalReserve=Math.max(goalCommitment,goalSaved);
        const cashCommitted = round2(total + scheduledTotal + goalReserve), cashAvailable = round2(expected - cashCommitted);
        return { month, total, budget, budgetScope: personal ? 'personal' : 'household', incomesExpected: expected, incomesReceived: received,
            projectedExpenses, scheduledRecurring: scheduledTotal, scheduledPayments: scheduled, fixedPaid, variableSpent, plannedVariable,
            variableRemaining: round2(rows.reduce((sum, r) => sum + Math.max(0, (r.budget || 0) - Math.max(0, r.spent - (fixedByCategory.get(r.id) || 0))), 0)), goalCommitment, goalSaved,
            extraIncome, goalReserve, cashCommitted, cashAvailable, projectedBalance: round2(expected - plannedVariable), realBalance: round2(received - total - goalSaved), adjustedProjectedBalance: round2(expected - projectedExpenses - goalCommitment), unplanned,
            categories: rows, trend: months.map(mm => ({ month: mm, total: round2(byMonth.get(mm) || 0) })) };
    }

    /* ---------- shopping lists ---------- */
    const lists = () => db.prepare('SELECT * FROM shop_list WHERE archived = 0 ORDER BY id').all().map(l => ({ ...l, items: db.prepare('SELECT * FROM shop_item WHERE list_id = ? ORDER BY done, id').all(l.id) }));
    function cleanList(input) {
        const value = typeof input === 'string' ? { name: input } : input || {};
        return { name: String(value.name || 'Lista').trim().slice(0, 60) || 'Lista', repeatable: value.repeatable ? 1 : 0 };
    }
    function addList(input) { const x = cleanList(input); return Number(db.prepare('INSERT INTO shop_list (name, created, repeatable) VALUES (?, ?, ?)').run(x.name, now(), x.repeatable).lastInsertRowid); }
    function updateList(id, input) {
        const old = db.prepare('SELECT * FROM shop_list WHERE id = ?').get(Number(id));
        if (!old) { throw new Error('Esa lista ya no existe'); }
        const x = cleanList({ ...old, ...input });
        db.prepare('UPDATE shop_list SET name = ?, repeatable = ? WHERE id = ?').run(x.name, x.repeatable, old.id);
    }
    const renameList = (id, name) => updateList(id, { name });
    const deleteList = (id) => db.prepare('DELETE FROM shop_list WHERE id = ?').run(Number(id));
    function cleanLink(url) {
        const value = String(url || '').trim().slice(0, 500);
        if (!value) { return null; }
        try { const parsed = new URL(value); if (!['http:', 'https:'].includes(parsed.protocol)) { throw new Error(); } return parsed.toString(); }
        catch { throw new Error('El enlace debe comenzar con http:// o https://'); }
    }
    function addItem(list_id, it) {
        const name = String(it.name || '').trim().slice(0, 120);
        if (!name) { throw new Error('Escribe qué hay que comprar'); }
        const price = it.price === '' || it.price == null ? null : round2(it.price);
        return Number(db.prepare('INSERT INTO shop_item (list_id, name, qty, price, created, url, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(Number(list_id), name, String(it.qty || '').trim().slice(0, 20) || null, Number.isFinite(price) ? price : null, now(), cleanLink(it.url), String(it.note || '').trim().slice(0, 300) || null).lastInsertRowid);
    }
    function updateItem(id, it) {
        const old = db.prepare('SELECT * FROM shop_item WHERE id = ?').get(Number(id));
        if (!old) { throw new Error('Ese artículo ya no existe'); }
        const done = it.done === undefined ? old.done : it.done ? 1 : 0;
        const price = it.price === undefined ? old.price : it.price === '' || it.price == null ? null : round2(it.price);
        db.prepare('UPDATE shop_item SET name = ?, qty = ?, price = ?, done = ?, done_at = ?, url = ?, note = ? WHERE id = ?')
            .run(String(it.name ?? old.name).trim().slice(0, 120) || old.name, it.qty === undefined ? old.qty : String(it.qty || '').slice(0, 20) || null,
                 Number.isFinite(price) ? price : null, done, done ? (old.done_at || now()) : null,
                 it.url === undefined ? old.url : cleanLink(it.url), it.note === undefined ? old.note : String(it.note || '').trim().slice(0, 300) || null, Number(id));
    }
    const deleteItem = (id) => db.prepare('DELETE FROM shop_item WHERE id = ?').run(Number(id));
    const clearDone = (list_id) => db.prepare('DELETE FROM shop_item WHERE list_id = ? AND done = 1').run(Number(list_id));
    const resetList = (list_id) => db.prepare('UPDATE shop_item SET done = 0, done_at = NULL WHERE list_id = ?').run(Number(list_id));
    function duplicateList(id, input = {}) {
        const source = db.prepare('SELECT * FROM shop_list WHERE id = ?').get(Number(id));
        if (!source) { throw new Error('Esa lista ya no existe'); }
        return tx(() => {
            const copy = addList({ name: input.name || `${source.name} - copia`, repeatable: input.repeatable ?? source.repeatable });
            const insert = db.prepare('INSERT INTO shop_item (list_id, name, qty, price, done, created, url, note) VALUES (?, ?, ?, ?, 0, ?, ?, ?)');
            for (const item of db.prepare('SELECT * FROM shop_item WHERE list_id = ? ORDER BY id').all(source.id)) { insert.run(copy, item.name, item.qty, item.price, now(), item.url, item.note); }
            return copy;
        });
    }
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
            if (list.repeatable) { resetList(list.id); } else { clearDone(list.id); }
            return id;
        });
    }

    /* ---------- recurring payments: bills and subscriptions ---------- */
    function cleanRecurring(r) {
        const name = String(r.name || '').trim().slice(0, 80);
        if (!name) { throw new Error('Ponle un nombre'); }
        if (!(r.cadence in CADENCES)) { throw new Error('Elige cada cuánto se paga'); }
        if (!isDay(r.next_due)) { throw new Error('Elige la próxima fecha de pago'); }
        const amount = r.amount === '' || r.amount == null ? null : round2(r.amount);
        const custom_days = r.cadence === 'custom' ? Number(r.custom_days) : null;
        if (r.cadence === 'custom' && (!Number.isInteger(custom_days) || custom_days < 1 || custom_days > 365)) { throw new Error('La frecuencia personalizada debe ser de 1 a 365 días'); }
        return { kind: r.kind === 'subscription' ? 'subscription' : 'bill', name, amount: Number.isFinite(amount) ? amount : null, cadence: r.cadence, custom_days, next_due: r.next_due,
            auto: r.auto === undefined ? null : Number(r.auto === true || r.auto === 1 || r.auto === '1'),
            person_id: Number(r.person_id || householdId()),
            category_id: r.category_id ? Number(r.category_id) : categoryByName(r.kind === 'subscription' ? 'Suscripciones' : 'Servicios de la casa')?.id ?? otherId(),
            match: String(r.match || '').trim().slice(0, 80) || null, note: String(r.note || '').trim().slice(0, 300) || null };
    }
    const recurring = (includeInactive = false) => db.prepare(`SELECT r.*, p.name person_name, p.color person_color FROM recurring r JOIN person p ON p.id=r.person_id ${includeInactive ? '' : 'WHERE r.active = 1'} ORDER BY r.active DESC, r.next_due, r.name`).all();
    function scheduledRecurring(month, person_id = null) {
        const start = `${month}-01`, [y, m] = month.split('-').map(Number), end = new Date(y, m, 0).toLocaleDateString('en-CA');
        const personal = person_id && Number(person_id) !== householdId();
        const result = [];
        for (const r of recurring().filter(x => !personal || x.person_id === Number(person_id))) {
            if (!(r.amount > 0)) { continue; }
            let due = r.next_due, guard = 0;
            while (due < start && guard++ < 400) { due = advance(due, r.cadence, r.custom_days); }
            while (due <= end && guard++ < 400) { result.push({ ...r, due }); due = advance(due, r.cadence, r.custom_days); }
        }
        return result;
    }
    // La API espera el id numérico. Con includeAuto se devuelve también el valor guardado.
    function saveRecurring(r, { includeAuto = false } = {}) {
        const x = cleanRecurring(r);
        const values = [x.kind, x.name, x.amount, x.cadence, x.custom_days, x.next_due, x.category_id, x.person_id, x.match, x.note];
        const saved = r.id
            ? db.prepare(`UPDATE recurring SET kind=?, name=?, amount=?, cadence=?, custom_days=?, next_due=?, category_id=?, person_id=?, match=?, note=?,
                auto=coalesce(?, auto) WHERE id=? RETURNING id, auto`).get(...values, x.auto, Number(r.id))
            : db.prepare(`INSERT INTO recurring (kind, name, amount, cadence, custom_days, next_due, category_id, person_id, match, note, auto)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, auto`).get(...values, x.auto ?? 0);
        if (!saved) { throw new Error('Ese pago ya no existe'); }
        return includeAuto ? { ...saved } : saved.id;
    }
    const stopRecurring = (id) => db.prepare('UPDATE recurring SET active = 0 WHERE id = ?').run(Number(id));
    const resumeRecurring = (id) => db.prepare('UPDATE recurring SET active = 1 WHERE id = ?').run(Number(id));
    // «Pagado» y el cobro automático comparten este paso dentro de la transacción de quien los llama.
    function recordRecurringPayment(r, { amount, date, automatic = false }) {
        const expenseId = addExpense({
            date, amount, vendor: r.name, category_id: r.category_id, person_id: r.person_id, source: 'recurring',
            note: automatic ? 'Cobro automático' : r.kind === 'subscription' ? 'Suscripción' : 'Pago recurrente',
            method: automatic ? r.method || 'Cobro automático' : null,
            source_key: automatic ? `auto:${r.id}:${r.next_due}` : null,
        });
        // Si se volvió a elegir una fecha ya registrada, solo hay que avanzar el vencimiento.
        if (expenseId !== null) { db.prepare('UPDATE expense SET recurring_id=? WHERE id=?').run(r.id, expenseId); }
        const nextDue = advance(r.next_due, r.cadence, r.custom_days);
        db.prepare('UPDATE recurring SET next_due = ?, last_paid = ? WHERE id = ?').run(nextDue, date, r.id);
        return { expenseId, nextDue };
    }
    function payRecurring(id, { amount, date, due } = {}) {
        const r = db.prepare('SELECT * FROM recurring WHERE id = ?').get(Number(id));
        if (!r) { throw new Error('Ese pago ya no existe'); }
        if(!r.active || (due && due!==r.next_due))throw new Error('El vencimiento cambió. Actualiza los pagos.');
        const paid = amount != null && amount !== '' ? round2(amount) : r.amount;
        if (!(paid > 0)) { throw new Error('Escribe cuánto pagaste'); }
        return tx(() => recordRecurringPayment(r, { amount: paid, date: isDay(date) ? date : today() }).expenseId);
    }
    function chargeDueAutomatically(day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' })) {
        if (!isDay(day)) { throw new Error('La fecha de cobro no es válida'); }
        return tx(() => {
            const due = db.prepare(`SELECT r.* FROM recurring r
                JOIN person p ON p.id = r.person_id AND p.archived = 0
                LEFT JOIN category c ON c.id = r.category_id
                WHERE r.active = 1 AND r.auto = 1 AND r.amount > 0 AND r.next_due <= ?
                AND (r.category_id IS NULL OR c.archived = 0) ORDER BY r.next_due, r.id`).all(day);
            const items = [];
            // solo se ponen al día los ciclos de los últimos tres meses (la PC apagada un tiempo); los más viejos se saltan
            // sin cobrar, para que activar «Se cobra solo» en un pago olvidado no cree años de gastos
            const oldest = new Date(Date.parse(day + 'T00:00:00Z') - 93 * 864e5).toISOString().slice(0, 10);
            for (const r of due) {
                const { id, name, amount } = r;
                let skip = 0;
                while (r.next_due < oldest && skip++ < 1000) { r.next_due = advance(r.next_due, r.cadence, r.custom_days); }
                if (skip) { db.prepare('UPDATE recurring SET next_due = ? WHERE id = ?').run(r.next_due, id); }
                for (let cycle = 0; cycle < 12 && r.next_due <= day; cycle++) {
                    const date = r.next_due;
                    const { expenseId, nextDue } = recordRecurringPayment(r, { amount, date, automatic: true });
                    r.next_due = nextDue;
                    if (expenseId !== null) { items.push({ id, name, amount, date }); }
                }
            }
            return { day, count: items.length, total: round2(items.reduce((sum, item) => sum + item.amount, 0)), items };
        });
    }
    function payRecurringToday() {
        const due = recurring().filter(r => r.next_due === today() && r.amount > 0);
        const paid = due.map(r => ({ id: r.id, name: r.name, amount: r.amount, expense_id: payRecurring(r.id, { amount: r.amount, date: today() }) }));
        return { date: today(), count: paid.length, total: round2(paid.reduce((sum, r) => sum + (r.amount || 0), 0)), payments: paid };
    }
    // a confirmed email receipt that is one of these payments moves its due date on by itself
    function markRecurringPaid(e) {
        const hay = `${e.vendor || ''} ${e.data?.summary || ''} ${e.data?.subject || ''}`.toLowerCase();
        for (const r of recurring()) {
            const key = String(r.match || r.name).toLowerCase().trim();
            if (!key || !hay.includes(key)) { continue; }
            if (r.amount && e.amount && Math.abs(e.amount - r.amount) > Math.max(1, r.amount * 0.35)) { continue; }
            if (r.last_paid && r.last_paid >= e.date) { continue; }
            // con cobro automático, un recibo de un ciclo ya cobrado solo se asocia: no adelanta otro mes
            const early = new Date(Date.parse(r.next_due + 'T00:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
            if (r.auto === 1 && e.date < early) { db.prepare('UPDATE expense SET recurring_id=? WHERE id=?').run(r.id, e.id); return r.id; }
            tx(()=>{
                db.prepare('UPDATE expense SET recurring_id=? WHERE id=?').run(r.id,e.id);
                db.prepare('UPDATE recurring SET next_due = ?, last_paid = ? WHERE id = ?').run(e.date >= r.next_due ? advance(e.date, r.cadence, r.custom_days) : advance(r.next_due, r.cadence, r.custom_days), e.date, r.id);
            });
            return r.id;
        }
        return null;
    }

    /* ---------- projects, contributions, tasks and in-app agenda ---------- */
    const projectRows = () => db.prepare(`SELECT p.*,
        coalesce((SELECT SUM(amount) FROM project_contribution c WHERE c.project_id = p.id), 0) saved,
        coalesce((SELECT SUM(amount) FROM expense e WHERE e.project_id = p.id AND e.status = 'confirmed'), 0) spent,
        (SELECT COUNT(*) FROM project_task t WHERE (t.private_for IS NULL OR t.private_for=hub_profile()) AND t.project_id = p.id) task_count,
        (SELECT COUNT(*) FROM project_task t WHERE (t.private_for IS NULL OR t.private_for=hub_profile()) AND t.project_id = p.id AND t.status = 'done') task_done,
        (SELECT COUNT(*) FROM project_task t WHERE (t.private_for IS NULL OR t.private_for=hub_profile()) AND t.project_id = p.id AND t.status != 'done' AND t.due_date < ?) task_overdue
        FROM project p WHERE p.archived = 0 ORDER BY CASE p.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,
        coalesce(p.deadline, '9999-12-31'), p.id DESC`).all(today());
    function projectOut(p) {
        if (!p) { return null; }
        const remaining = round2(Math.max(0, p.target_amount - p.saved));
        let monthly_needed = 0;
        if (remaining && p.deadline && p.deadline >= today()) {
            const [cy, cm] = today().split('-').map(Number), [dy, dm] = p.deadline.split('-').map(Number);
            monthly_needed = round2(remaining / Math.max(1, (dy - cy) * 12 + dm - cm + 1));
        }
        return { ...p, saved: round2(p.saved), spent: round2(p.spent), remaining, progress: p.target_amount > 0 ? Math.min(100, round2(p.saved * 100 / p.target_amount)) : 0, monthly_needed };
    }
    const projects = () => projectRows().map(projectOut);
    function getProject(id) {
        const project = projectOut(projectRows().find(p => p.id === Number(id)));
        if (!project) { return null; }
        return { ...project,
            contributions: db.prepare('SELECT * FROM project_contribution WHERE project_id = ? ORDER BY date DESC, id DESC').all(project.id),
            tasks: db.prepare("SELECT * FROM project_task WHERE (private_for IS NULL OR private_for=hub_profile()) AND project_id = ? ORDER BY status = 'done', coalesce(due_date, '9999-12-31'), sort, id").all(project.id) };
    }
    function cleanProject(p) {
        const name = String(p.name || '').trim().slice(0, 100);
        if (!name) { throw new Error('Ponle un nombre al proyecto'); }
        const target_amount = round2(p.target_amount);
        if (!(target_amount > 0)) { throw new Error('La meta debe ser mayor que cero'); }
        const deadline = p.deadline ? (isDay(p.deadline) ? p.deadline : null) : null;
        if (p.deadline && !deadline) { throw new Error('Elige una fecha límite válida'); }
        const priority = ['low', 'medium', 'high'].includes(p.priority) ? p.priority : 'medium';
        const status = ['active', 'paused', 'completed'].includes(p.status) ? p.status : 'active';
        const color = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#5b8cff';
        const monthly_commitment = p.monthly_commitment === '' || p.monthly_commitment == null ? null : round2(p.monthly_commitment);
        if (monthly_commitment !== null && !(monthly_commitment >= 0)) { throw new Error('La reserva mensual no es válida'); }
        return { name, description: String(p.description || '').trim().slice(0, 800) || null, target_amount, deadline, priority, status, color,
            person_id: Number(p.person_id || householdId()), monthly_commitment };
    }
    function saveProject(p) {
        const x = cleanProject(p), t = now();
        if (p.id) {
            db.prepare('UPDATE project SET name=?, description=?, target_amount=?, deadline=?, priority=?, status=?, color=?, person_id=?, monthly_commitment=?, updated=? WHERE id=? AND archived=0')
                .run(x.name, x.description, x.target_amount, x.deadline, x.priority, x.status, x.color, x.person_id, x.monthly_commitment, t, Number(p.id));
            return Number(p.id);
        }
        return Number(db.prepare('INSERT INTO project (name, description, target_amount, deadline, priority, status, color, person_id, monthly_commitment, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(x.name, x.description, x.target_amount, x.deadline, x.priority, x.status, x.color, x.person_id, x.monthly_commitment, t, t).lastInsertRowid);
    }
    const archiveProject = (id) => db.prepare('UPDATE project SET archived=1, updated=? WHERE id=?').run(now(), Number(id));
    function addContribution(project_id, c) {
        if (!getProject(project_id)) { throw new Error('Ese proyecto ya no existe'); }
        const amount = round2(c.amount);
        if (!(amount > 0)) { throw new Error('El aporte debe ser mayor que cero'); }
        const date = isDay(c.date) ? c.date : today();
        return Number(db.prepare('INSERT INTO project_contribution (project_id, amount, date, note, created) VALUES (?, ?, ?, ?, ?)')
            .run(Number(project_id), amount, date, String(c.note || '').trim().slice(0, 300) || null, now()).lastInsertRowid);
    }
    const deleteContribution = (id) => db.prepare('DELETE FROM project_contribution WHERE id=?').run(Number(id));
    function cleanTask(t) {
        const title = String(t.title || '').trim().slice(0, 140);
        if (!title) { throw new Error('Escribe la tarea'); }
        const due_date = t.due_date ? (isDay(t.due_date) ? t.due_date : null) : null;
        if (t.due_date && !due_date) { throw new Error('Elige una fecha límite válida'); }
        const reminder_days = [0, 1, 3, 7].includes(Number(t.reminder_days)) ? Number(t.reminder_days) : 0;
        const priority = ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium';
        const status = ['pending', 'doing', 'done'].includes(t.status) ? t.status : 'pending';
        const estimated_cost = t.estimated_cost === '' || t.estimated_cost == null ? null : round2(t.estimated_cost);
        if (estimated_cost !== null && !(estimated_cost >= 0)) { throw new Error('El costo estimado no es válido'); }
        return { title, description: String(t.description || '').trim().slice(0, 600) || null, due_date, reminder_days, priority, status, estimated_cost };
    }
    function saveTask(t) {
        if (!getProject(t.project_id)) { throw new Error('Ese proyecto ya no existe'); }
        const x = cleanTask(t), stamp = now();
        if (t.id) {
            const old = db.prepare('SELECT * FROM project_task WHERE id=? AND (private_for IS NULL OR private_for=hub_profile())').get(Number(t.id));
            if (!old) { throw new Error('Esa tarea ya no existe'); }
            db.prepare('UPDATE project_task SET private_for=?, title=?, description=?, due_date=?, reminder_days=?, priority=?, status=?, estimated_cost=?, completed_at=?, updated=? WHERE id=?')
                .run(privacy(t,old.private_for), x.title, x.description, x.due_date, x.reminder_days, x.priority, x.status, x.estimated_cost, x.status === 'done' ? (old.completed_at || stamp) : null, stamp, old.id);
            return old.id;
        }
        const sort = (db.prepare('SELECT MAX(sort) m FROM project_task WHERE project_id=?').get(Number(t.project_id)).m ?? 0) + 1;
        return Number(db.prepare('INSERT INTO project_task (private_for,project_id,title,description,due_date,reminder_days,priority,status,estimated_cost,sort,completed_at,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(privacy(t), Number(t.project_id), x.title, x.description, x.due_date, x.reminder_days, x.priority, x.status, x.estimated_cost, sort, x.status === 'done' ? stamp : null, stamp, stamp).lastInsertRowid);
    }
    const deleteTask = (id) => db.prepare('DELETE FROM project_task WHERE id=? AND (private_for IS NULL OR private_for=hub_profile())').run(Number(id));
    const openTasks = () => db.prepare(`SELECT t.*, p.name project_name, p.color FROM project_task t JOIN project p ON p.id=t.project_id
        WHERE (t.private_for IS NULL OR t.private_for=hub_profile()) AND p.archived=0 AND t.status!='done' ORDER BY t.due_date IS NULL, t.due_date, t.id`).all();
    function cleanCalendarEntry(e) {
        const title = String(e.title || '').trim().slice(0, 140);
        if (!title) { throw new Error('Escribe un título para el evento'); }
        if (!isDay(e.date)) { throw new Error('Elige una fecha válida'); }
        const time = e.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(e.time)) ? String(e.time) : null;
        if (e.time && !time) { throw new Error('Elige una hora válida'); }
        const color = /^#[0-9a-f]{6}$/i.test(e.color || '') ? e.color : '#007aff';
        return { title, description: String(e.description || '').trim().slice(0, 600) || null, date: e.date, time, color };
    }
    function saveCalendarEvent(e) {
        const x = cleanCalendarEntry(e), stamp = now();
        if (e.id) {
            const old=db.prepare('SELECT private_for FROM calendar_event WHERE id=? AND (private_for IS NULL OR private_for=hub_profile())').get(Number(e.id));
            if(!old)throw Error('Ese evento ya no existe');
            const found = db.prepare('UPDATE calendar_event SET private_for=?,title=?,description=?,date=?,time=?,color=?,updated=? WHERE id=?')
                .run(privacy(e,old.private_for), x.title, x.description, x.date, x.time, x.color, stamp, Number(e.id));
            if (!found.changes) { throw new Error('Ese evento ya no existe'); }
            return Number(e.id);
        }
        return Number(db.prepare('INSERT INTO calendar_event (private_for,title,description,date,time,color,created,updated) VALUES (?,?,?,?,?,?,?,?)')
            .run(privacy(e), x.title, x.description, x.date, x.time, x.color, stamp, stamp).lastInsertRowid);
    }
    function updateAgendaEntry(type, id, e) {
        if (type === 'event') { return saveCalendarEvent({ ...e, id: Number(id) }); }
        const title = String(e.title || '').trim().slice(0, 140), description = String(e.description || '').trim().slice(0, 600) || null;
        if (!title) { throw new Error('Escribe un título para el evento'); }
        if (!isDay(e.date)) { throw new Error('Elige una fecha válida'); }
        const table = { task: ['project_task', 'due_date'], project: ['project', 'deadline'], payment: ['recurring', 'next_due'] }[type];
        if (!table) { throw new Error('Ese tipo de evento no se puede editar'); }
        const nameColumn = type === 'task' ? 'title' : 'name', descriptionColumn = type === 'payment' ? 'note' : 'description';
        const result = db.prepare(`UPDATE ${table[0]} SET ${nameColumn}=?, ${descriptionColumn}=?, ${table[1]}=?${type === 'task' || type === 'project' ? ', updated=?' : ''} WHERE id=?${type==='task'?' AND (private_for IS NULL OR private_for=hub_profile())':''}`)
            .run(...(type === 'task' || type === 'project' ? [title, description, e.date, now(), Number(id)] : [title, description, e.date, Number(id)]));
        if (!result.changes) { throw new Error('Ese evento ya no existe'); }
        return Number(id);
    }
    const deleteCalendarEvent = (id) => db.prepare('DELETE FROM calendar_event WHERE id=? AND (private_for IS NULL OR private_for=hub_profile())').run(Number(id));
    function agenda({ from = '0000-01-01', to = '9999-12-31' } = {}) {
        const tasks = db.prepare(`SELECT t.id, t.private_for,t.project_id, t.title, t.description, t.due_date date, t.reminder_days, t.priority, t.status, p.name project_name, p.color
            FROM project_task t JOIN project p ON p.id=t.project_id WHERE (t.private_for IS NULL OR t.private_for=hub_profile()) AND p.archived=0 AND t.status!='done' AND t.due_date BETWEEN ? AND ?`).all(from, to)
            .map(x => ({ ...x, time: null, type: 'task' }));
        const deadlines = db.prepare(`SELECT id, name title, description, deadline date, priority, status, color FROM project WHERE archived=0 AND status!='completed' AND deadline BETWEEN ? AND ?`).all(from, to)
            .map(x => ({ ...x, time: null, type: 'project' }));
        const payments = db.prepare(`SELECT id, name title, note description, next_due date, kind, amount FROM recurring WHERE active=1 AND next_due BETWEEN ? AND ?`).all(from, to)
            .map(x => ({ ...x, time: null, type: 'payment', priority: 'medium', color: '#a78bfa' }));
        const incomeDates = incomeSchedule({ from, to }).map(x => ({ id: x.id, title: `${x.person_name}: ${x.name}`, description: 'Depósito bisemanal programado', date: x.due,
            time: null, type: 'income', priority: 'medium', color: x.person_color, amount: x.amount }));
        const personal = db.prepare('SELECT id,title,description,date,time,color,private_for FROM calendar_event WHERE (private_for IS NULL OR private_for=hub_profile()) AND date BETWEEN ? AND ?').all(from, to)
            .map(x => ({ ...x, type: 'event', priority: 'medium' }));
        return [...tasks, ...deadlines, ...payments, ...incomeDates, ...personal].sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '99:99').localeCompare(String(b.time || '99:99')) || a.title.localeCompare(b.title));
    }
    function alerts() {
        const start = today(), next = new Date(Date.now() + 7 * 86400e3).toLocaleDateString('en-CA');
        const open = db.prepare(`SELECT t.*, p.name project_name, p.color FROM project_task t JOIN project p ON p.id=t.project_id
            WHERE (t.private_for IS NULL OR t.private_for=hub_profile()) AND p.archived=0 AND t.status!='done' AND t.due_date IS NOT NULL ORDER BY t.due_date, t.id`).all();
        const upcoming = open.filter(t => t.due_date > start && t.due_date <= next);
        const reminders = upcoming.filter(t => Math.round((Date.parse(`${t.due_date}T12:00:00`) - Date.parse(`${start}T12:00:00`)) / 86400e3) <= t.reminder_days);
        const overdue = open.filter(t => t.due_date < start), dueToday = open.filter(t => t.due_date === start);
        return { overdue, today: dueToday, upcoming, reminders, count: overdue.length + dueToday.length + reminders.length };
    }

    /* ---------- Gmail bookkeeping ---------- */
    const seen = (msgId) => !!db.prepare('SELECT 1 FROM mail_seen WHERE msg_id = ?').get(msgId);
    const markSeen = (msgId, result) => db.prepare('INSERT OR REPLACE INTO mail_seen (msg_id, ts, result) VALUES (?, ?, ?)').run(msgId, now(), String(result || '').slice(0, 200));

    return { db, asProfile, getSetting, setSetting, categories, categoryByName, saveCategory, archiveCategory, people, savePerson, archivePerson, incomeSources, saveIncomeSource, stopIncomeSource,
        addIncome, incomes, deleteIncome, expectedIncome, incomeSchedule, syncDueIncomes, addExpense, getExpense, updateExpense, deleteExpense, expenses, drafts,
        purgeReceiptRaw, possibleDuplicate, setBudget, summary, lists, addList, updateList, renameList, deleteList, addItem, updateItem, deleteItem, clearDone, resetList, duplicateList, checkout, recurring, saveRecurring,
        stopRecurring, resumeRecurring, payRecurring, payRecurringToday, chargeDueAutomatically, markRecurringPaid, projects, getProject, saveProject, archiveProject, addContribution, deleteContribution, saveTask, deleteTask, openTasks,
        saveCalendarEvent, updateAgendaEntry, deleteCalendarEvent, agenda, alerts, seen, markSeen };
}
