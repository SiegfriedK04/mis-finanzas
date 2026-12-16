import { panamaToday } from './fechas.mjs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { pickCategory } from './ai-gastos.mjs';

// hora del pago en Panamá: la automatización de Wallet corre al momento, así que la hora de llegada es la del cobro
const hour = stamp => new Date(stamp).toLocaleTimeString('es-PA', { timeZone: 'America/Panama', hour: 'numeric', minute: '2-digit' });
const sha256 = value => createHash('sha256').update(value).digest('hex');
const clean = value => typeof value === 'string' ? value.normalize('NFC').replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';

function paymentDay(date, stamp) {
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const day = new Date(date);
        if (Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === date) return date;
    }
    return panamaToday(stamp);
}

function parseAmount(text) {
    if (typeof text !== 'string' && typeof text !== 'number') return null;
    const raw = String(text).trim();
    if (!raw || raw.length > 64) return null;

    // El signo puede venir antes o después de la moneda. No juntar cifras de dos montos.
    const match = /^([-−])?\s*(USD|US\$|B\/\.?|\$)?\s*([-−])?\s*([\d.,]+)\s*(USD|US\$|B\/\.?|\$)?$/i.exec(raw);
    if (!match) return null;
    const [, sign, prefix, otherSign, digits, suffix] = match;
    if ((sign && otherSign) || (prefix && suffix)) return null;

    // Solo interpretar separadores de miles cuando la parte decimal es inequívoca.
    let value = digits;
    if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(value)) value = value.replaceAll(',', '');
    else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(value)) value = value.replaceAll('.', '');
    else if (!/^(?:\d+|\d*[.,]\d{1,2})$/.test(value)) return null;
    const amount = Number(value.replace(',', '.'));
    return amount > 0 && Number.isSafeInteger(Math.round(amount * 100)) ? amount : null;
}

export function createIngest({ store, personFor = profile => null, now = Date.now }) {
    const { db } = store;
    store.asProfile(null, () => db.exec(`
        CREATE TABLE IF NOT EXISTS ingest_device (
            id INTEGER PRIMARY KEY, profile TEXT NOT NULL, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
            created INTEGER NOT NULL, last_used INTEGER, revoked INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS ingest_rate (
            device_id INTEGER NOT NULL REFERENCES ingest_device(id), stamp INTEGER NOT NULL
        );
    `));

    function devices(profile) {
        return db.prepare(`SELECT id, profile, name, created, last_used, revoked FROM ingest_device
            WHERE ? OR profile = ? ORDER BY id DESC`).all(Number(profile === null), profile ?? null);
    }

    function createDevice({ profile, name }) {
        if (typeof profile !== 'string' || !profile.trim()) throw Error('Falta el perfil del dispositivo.');
        name = clean(name).slice(0, 80);
        if (!name) throw Error('Ponle un nombre al dispositivo.');
        const token = 'casita_' + randomBytes(32).toString('base64url');
        const row = store.asProfile(profile, () => db.prepare(`INSERT INTO ingest_device(profile, name, token_hash, created)
            VALUES (?, ?, ?, ?)`).run(profile, name, sha256(token), now()));
        return { id: Number(row.lastInsertRowid), profile, name, token };
    }

    function revokeDevice({ id, profile, admin = false }) {
        const device = db.prepare('SELECT profile FROM ingest_device WHERE id = ? AND revoked = 0').get(Number(id));
        if (!device || (device.profile !== profile && admin !== true)) return false;
        return store.asProfile(device.profile, () =>
            db.prepare('UPDATE ingest_device SET revoked = 1 WHERE id = ? AND revoked = 0').run(Number(id)).changes === 1);
    }

    function verify(token) {
        if (typeof token !== 'string' || !/^casita_[\w-]{43}$/.test(token)) return null;
        const digest = Buffer.from(sha256(token), 'hex');
        let device = null;
        // Recorrer todas las llaves activas, incluso después de encontrar una coincidencia.
        for (const row of db.prepare('SELECT id, profile, name, token_hash FROM ingest_device WHERE revoked = 0').all()) {
            if (timingSafeEqual(digest, Buffer.from(row.token_hash, 'hex'))) {
                device = { id: row.id, profile: row.profile, name: row.name };
            }
        }
        if (!device) return null;
        const used = store.asProfile(device.profile, () =>
            db.prepare('UPDATE ingest_device SET last_used = ? WHERE id = ? AND revoked = 0').run(now(), device.id));
        return used.changes ? device : null;
    }

    function checkRate(device, stamp, limit = 30, text = 'Este dispositivo ya registró 30 pagos en la última hora.') {
        db.prepare('DELETE FROM ingest_rate WHERE device_id = ? AND stamp <= ?').run(device.id, stamp - 3_600_000);
        const count = db.prepare('SELECT COUNT(*) AS n FROM ingest_rate WHERE device_id = ?').get(device.id).n;
        if (count >= limit) throw Object.assign(Error(text), { code: 'rate_limited' });
    }
    // el dictado por Siri comparte el cupo por hora del dispositivo: un atajo en bucle no satura el modelo
    function allowDictation(device, stamp = now()) {
        checkRate(device, stamp, 30, 'Este dispositivo ya envió 30 registros en la última hora. Intenta más tarde.');
        db.prepare('INSERT INTO ingest_rate(device_id, stamp) VALUES (?, ?)').run(device.id, stamp);
    }

    // El prefijo identifica la compra y el sufijo permite buscar la ventana móvil con el índice existente.
    function walletKey(device, amount, vendor, date, stamp) {
        const hash = sha256(JSON.stringify([device.id, amount, vendor.toLowerCase(), date]));
        return 'wallet:' + hash + ':' + String(stamp).padStart(13, '0');
    }

    function register(device, expense, stamp) {
        const { vendor, amount, date, source_key } = expense;
        const active = db.prepare('SELECT 1 FROM ingest_device WHERE id = ? AND profile = ? AND revoked = 0')
            .get(device.id, device.profile);
        if (!active) throw Error('El dispositivo no está autorizado.');

        const detail = `${vendor} · $${amount.toFixed(2)}`;
        const prior = db.prepare("SELECT id FROM expense WHERE source='wallet' AND source_key BETWEEN ? AND ?")
            .get(walletKey(device, amount, vendor, date, stamp - 120_000), source_key);
        if (prior) return { id: prior.id, duplicate: true, similar: null, message: `Ya guardado: ${detail}` };

        // Ventana móvil de una hora. Un reintento tampoco consume cupo cuando ya hay 30 pagos.
        checkRate(device, stamp);

        const previous = db.prepare(`SELECT category_id FROM expense
            WHERE status = 'confirmed' AND lower(trim(vendor)) = lower(trim(?))
            ORDER BY date DESC, id DESC LIMIT 1`).get(vendor);
        const category = pickCategory({ description: vendor, categories: store.categories(), remembered: previous?.category_id });
        const twin = store.possibleDuplicate({ amount, date, vendor });
        const similar = twin ? { id: twin.id, date: twin.date, vendor: twin.vendor } : null;
        // addExpense asigna la persona de tipo household cuando el perfil no tiene una vinculada.
        const id = store.addExpense({ ...expense, category_id: category?.id, person_id: personFor(device.profile),
            source: 'wallet', status: 'confirmed', note: `Apple Pay a las ${hour(stamp)} · ${device.name}` });
        db.prepare('INSERT INTO ingest_rate(device_id, stamp) VALUES (?, ?)').run(device.id, stamp);
        return { id, duplicate: false, similar, message: `Guardado: ${detail}` };
    }

    // El servidor obtiene device con verify, nunca del JSON que envía el atajo.
    function wallet({ device, amount, merchant, card, name, date }) {
        if (!device?.id || !device.profile) throw Error('El dispositivo no está autorizado.');
        amount = parseAmount(amount);
        if (amount === null) throw Error('El monto no es válido. Usa un valor mayor que cero con hasta dos decimales.');
        if (amount > 10_000) throw Error('El monto no puede superar los $10 000.');
        const stamp = now();
        date = paymentDay(date, stamp);
        const vendor = (clean(merchant) || clean(name) || 'Pago con Apple Pay').slice(0, 120);
        const label = clean(card);
        const method = label ? `Apple Pay · ${label}`.slice(0, 40) : 'Apple Pay';
        const source_key = walletKey(device, amount, vendor, date, stamp);

        return store.asProfile(device.profile, () => {
            // El gasto y el uso del cupo se confirman juntos, incluso dentro de otra transacción.
            db.exec('SAVEPOINT ingest_wallet');
            try {
                const result = register(device, { amount, vendor, method, date, source_key }, stamp);
                db.exec('RELEASE ingest_wallet');
                return result;
            } catch (error) {
                db.exec('ROLLBACK TO ingest_wallet; RELEASE ingest_wallet');
                throw error;
            }
        });
    }

    return { devices, createDevice, revokeDevice, verify, wallet, parseAmount, allowDictation };
}
