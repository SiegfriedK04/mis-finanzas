import { diaDelMes, sumarMeses, prepararAncla } from './fechas.mjs';
// Recordatorios del hogar que se repiten: filtro del aire, pago del agua, vacunas…
// Cada uno es de la casa (lo ven los dos) o de un solo perfil. Quien no quiera verlos los oculta en la Agenda.

export const UNITS = { dias: 'días', semanas: 'semanas', meses: 'meses', anios: 'años' };
export const SUGGESTIONS = [
    { title: 'Cambiar el filtro del aire', every: 3, unit: 'meses', icon: 'wind' },
    { title: 'Pagar el agua', every: 1, unit: 'meses', icon: 'droplet' },
    { title: 'Vacuna de la mascota', every: 1, unit: 'anios', icon: 'paw' },
    { title: 'Limpiar el filtro de la lavadora', every: 1, unit: 'meses', icon: 'washing' },
    { title: 'Revisar el extintor', every: 1, unit: 'anios', icon: 'shield' },
    { title: 'Fumigar la casa', every: 6, unit: 'meses', icon: 'bug' },
];
const ICONS = ['bell', 'wind', 'droplet', 'paw', 'washing', 'shield', 'bug', 'plant', 'car', 'heart', 'home', 'zap'];

const iso = /^\d{4}-\d{2}-\d{2}$/;
export function advance(date, every, unit, anchorDay) {
    const d = new Date(date + 'T12:00:00Z');
    if (unit === 'dias') d.setUTCDate(d.getUTCDate() + every);
    else if (unit === 'semanas') d.setUTCDate(d.getUTCDate() + every * 7);
    else return sumarMeses(date, unit === 'anios' ? every * 12 : every, anchorDay);
    return d.toISOString().slice(0, 10);
}

export function createReminders({ db }) {
    db.exec(`CREATE TABLE IF NOT EXISTS home_reminder (id INTEGER PRIMARY KEY, title TEXT NOT NULL, note TEXT, every INTEGER NOT NULL,
        unit TEXT NOT NULL, next_due TEXT NOT NULL, owner TEXT NOT NULL DEFAULT 'casa', notify INTEGER NOT NULL DEFAULT 1,
        icon TEXT NOT NULL DEFAULT 'bell', last_done TEXT, active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL)`);

    prepararAncla(db, 'home_reminder');

    function clean(b, partial = false) {
        const out = {};
        if (!partial || 'title' in b) { const t = String(b.title || '').trim(); if (!t || t.length > 80) throw new Error('Escribe un nombre de hasta 80 letras.'); out.title = t; }
        if ('note' in b) out.note = b.note ? String(b.note).trim().slice(0, 200) : null;
        if (!partial || 'every' in b) { const n = Number(b.every); if (!Number.isInteger(n) || n < 1 || n > 365) throw new Error('Cada cuánto: un número del 1 al 365.'); out.every = n; }
        if (!partial || 'unit' in b) { if (!UNITS[b.unit]) throw new Error('Unidad no válida.'); out.unit = b.unit; }
        if (!partial || 'next_due' in b) { if (!iso.test(b.next_due || '')) throw new Error('Elige la próxima fecha.'); out.next_due = b.next_due; }
        if ('owner' in b || !partial) { const o = b.owner || 'casa'; if (!['casa', 'propio'].includes(o)) throw new Error('Elige si es de la casa o solo tuyo.'); out.owner = o; }
        if ('notify' in b) out.notify = b.notify ? 1 : 0;
        if ('icon' in b) out.icon = ICONS.includes(b.icon) ? b.icon : 'bell';
        return out;
    }
    // owner en la base: 'casa' o el id del perfil ('owner' / 'member')
    const visible = profile => db.prepare("SELECT * FROM home_reminder WHERE active=1 AND (owner='casa' OR owner=?) ORDER BY next_due, title").all(profile);
    const mine = (id, profile) => {
        const row = db.prepare("SELECT * FROM home_reminder WHERE id=? AND active=1 AND (owner='casa' OR owner=?)").get(Number(id), profile);
        if (!row) throw new Error('Ese recordatorio no existe.');
        return row;
    };
    const shape = r => ({ ...r, notify: !!r.notify, shared: r.owner === 'casa', owner: undefined, active: undefined });

    return {
        list: profile => visible(profile).map(shape),
        suggestions: () => SUGGESTIONS,
        create(profile, b) {
            const v = clean(b);
            const owner = v.owner === 'propio' ? profile : 'casa';
            const r = db.prepare('INSERT INTO home_reminder(title,note,every,unit,next_due,anchor_day,owner,notify,icon,created) VALUES(?,?,?,?,?,?,?,?,?,?)')
                .run(v.title, v.note ?? null, v.every, v.unit, v.next_due, diaDelMes(v.next_due), owner, v.notify ?? 1, v.icon ?? 'bell', Date.now());
            return shape(db.prepare('SELECT * FROM home_reminder WHERE id=?').get(Number(r.lastInsertRowid)));
        },
        update(profile, id, b) {
            const old = mine(id, profile);
            const v = clean(b, true);
            if (v.next_due && v.next_due !== old.next_due) v.anchor_day = diaDelMes(v.next_due);
            if (v.owner) v.owner = v.owner === 'propio' ? profile : 'casa';
            const keys = Object.keys(v);
            if (keys.length) db.prepare(`UPDATE home_reminder SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).run(...keys.map(k => v[k]), Number(id));
            return shape(mine(id, profile));
        },
        remove(profile, id) { mine(id, profile); db.prepare('UPDATE home_reminder SET active=0 WHERE id=?').run(Number(id)); },
        // Hecho: la próxima fecha cuenta desde hoy si se hizo tarde, o desde la fecha prevista si se hizo antes.
        done(profile, id, today) {
            const r = mine(id, profile);
            const base = r.next_due < today ? today : r.next_due;
            const ancla = r.next_due < today ? diaDelMes(today) : r.anchor_day;
            db.prepare('UPDATE home_reminder SET last_done=?, next_due=?, anchor_day=? WHERE id=?')
                .run(today, advance(base, r.every, r.unit, ancla), ancla, r.id);
            return shape(mine(id, profile));
        },
        due: (profile, until) => visible(profile).filter(r => r.next_due <= until).map(shape),
    };
}
