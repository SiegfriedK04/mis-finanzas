const calendario = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Panama' });
export const panamaToday = (instante = Date.now()) => calendario.format(instante);

export const diaDelMes = fecha => Number(fecha.slice(-2));

export function sumarMeses(fecha, meses, ancla = diaDelMes(fecha)) {
    const [anio, mes] = fecha.split('-').map(Number);
    const ultimo = new Date(Date.UTC(anio, mes + meses, 0));
    ultimo.setUTCDate(Math.min(ancla, ultimo.getUTCDate()));
    return ultimo.toISOString().slice(0, 10);
}

export function prepararAncla(db, tabla) {
    if (!db.prepare(`PRAGMA table_info(${tabla})`).all().some(c => c.name === 'anchor_day')) {
        db.exec(`ALTER TABLE ${tabla} ADD COLUMN anchor_day INTEGER NOT NULL DEFAULT 0`);
    }
    db.exec(`UPDATE ${tabla} SET anchor_day=CAST(substr(next_due,9,2) AS INTEGER) WHERE anchor_day=0`);
}
