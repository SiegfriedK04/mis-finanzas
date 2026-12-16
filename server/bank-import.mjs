import { round2 } from './dinero.mjs';
// El estado de cuenta llega como texto. Solo importMissing escribe, siempre en borradores.
import { createHash } from 'node:crypto';
import { pickCategory } from './ai-gastos.mjs';

const fold = text => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const words = text => fold(text).replace(/[^\p{L}\d]+/gu, ' ').trim();
const cents = amount => Math.round(round2(amount) * 100);
const lastFour = card => String(card ?? '').replace(/\D/g, '').match(/\d{4}$/)?.[0] ?? null;
const billable = movement => movement.kind === 'charge' || movement.kind === 'fee';

const MONTHS = {
    ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6,
    jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};
const DATE_START = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}([/.\s-])(?:\d{1,2}|[a-z]{3,10}\.?)\1(?:\d{4}|\d{2}))(?=\s|$)/i;

function readDate(value) {
    const text = fold(value).trim().replace(/\s+/g, ' ');
    if (text.match(DATE_START)?.[0] !== text) return null;
    let [day, month, year] = text.split(/[/.\s-]+/);
    if (day.length === 4) [year, day] = [day, year];
    if (year.length === 2) year = '20' + year;
    month = MONTHS[month.slice(0, 3)] ?? Number(month);
    const iso = `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
    // Date.parse por sí solo convierte, por ejemplo, el 31 de abril en 1 de mayo.
    const time = Date.parse(iso);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso ? iso : null;
}

// El mismo patrón sirve para una celda completa o el importe al final de una línea de PDF.
const MONEY_END = /(?:^|\s)(\(?[+-]?\s*(?:B\/\.?|\$|USD)?\s*[+-]?\s*[\d.,]+-?\)?)(?:\s*(CR|DR))?$/i;
function readMoney(value, atEnd = false) {
    const match = value.match(MONEY_END);
    if (!match || (!atEnd && match.index !== 0)) return null;
    const raw = match[1].replace(/\s|B\/\.?|\$|USD/gi, '');
    const number = raw.replace(/^\((.+)\)$/, '$1').replace(/^[+-]|-$/g, '');
    let normalized;
    if (/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(number)) normalized = number.replaceAll(',', '');
    else if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(number)) normalized = number.replaceAll('.', '').replace(',', '.');
    else return null;
    const amount = Number(normalized);
    if (amount > 1e7) return null; // Límite de addExpense.
    return { amount, credit: /^cr$/i.test(match[2]), negative: /^\(.*\)$|^-|-$/.test(raw.replace(/^\+/, '')), index: match.index };
}

function classify(text, credit) {
    const key = words(text);
    if (/\b(devolucion|reverso|reversion|refund|reversal)\b/.test(key)) return 'refund';
    if (/^(?:su )?(?:pago|abono|payment)\b/.test(key)) return 'payment';
    if (/\b(interes(?:es)?|interest)\b/.test(key)) return 'interest';
    // «Cargo por pago tardío» es una comisión. Con CR sería un reembolso de esa comisión.
    if (/\b(comision|cargo por|itbms|membresia|seguro|fee)\b/.test(key)) return credit ? 'refund' : 'fee';
    if (/\b(pago|abono|payment)\b/.test(key)) return 'payment';
    if (credit || /\b(credito|credit)\b/.test(key)) return 'refund';
    return 'charge';
}

const AUTH = /\b(?:c[oó]d(?:igo)?\.?\s*(?:de\s+)?)?aut(?:orizaci[oó]n|oriz|or|h(?:orization)?)?(?:\s+code)?[.:\s#-]*([a-z\d-]*\d[a-z\d-]*)\b/i;
function movementOf(date, raw, money, card, reference) {
    if (!date || !money?.amount) return null;
    const auth = raw.match(AUTH);
    const description = raw.replace(AUTH, ' ').replace(/\*/g, ' ')
        .replace(/\b(?:ciudad de )?(?:panam[aá][,\s]+)+pa\b/gi, ' ')
        .replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s"(-])\p{L}/gu, c => c.toUpperCase());
    if (!words(description)) return null;
    return {
        date, description, amount: money.amount, kind: classify(description, money.credit), negative: !!money.negative,
        card: lastFour(card), reference: reference?.trim() || auth?.[1] || null,
    };
}

const summary = text => /^(?:(?:sub ?)?total(?:es)?|saldos?|balance|avisos?|pago minimo|fecha (?:limite|de corte)|limite de credito|estado de cuenta|page|pagina)\b/.test(words(text));

// ---------- CSV ----------
function* csvRows(lines, separator, start) {
    let fields = [], field = '', quoted = false, first = start;
    for (let i = start; i < lines.length; i++) {
        const line = lines[i];
        for (let j = 0; j < line.length; j++) {
            const ch = line[j];
            if (ch === '"' && quoted && line[j + 1] === '"') { field += '"'; j++; }
            else if (ch === '"' && (quoted || !field.trim())) quoted = !quoted;
            else if (ch === separator && !quoted) { fields.push(field.trim()); field = ''; }
            else field += ch;
        }
        if (quoted) { field += '\n'; continue; }
        fields.push(field.trim());
        yield { fields, line: first + 1 };
        fields = [];
        field = '';
        first = i + 1;
    }
    if (quoted) yield { line: first + 1, error: 'comillas sin cerrar' };
}

function columns(fields) {
    const names = fields.map(words);
    const find = pattern => names.findIndex(name => pattern.test(name));
    const transaction = find(/^(?:fecha (?:de )?(?:transaccion|compra|movimiento|operacion)|transaction date)\b/);
    const date = find(/^(fecha|date)$/);
    const posted = find(/^(?:fecha (?:de )?(?:proceso|posteo|registro|procesamiento)|post(?:ing|ed)? date|date posted)\b/);
    const description = find(/^(?:descripcion|concepto|comercio|detalle|description|merchant|transaction description)\b/);
    const debit = find(/^(?:debitos?|cargos?|debits?)\b(?! card)/);
    const credit = find(/^(?:creditos?|abonos?|credits?)\b(?! card)/);
    const amount = find(/^(?:monto|importe|valor|amount|transaction amount)\b/);
    if (Math.max(transaction, date, posted) < 0 || description < 0 || Math.max(debit, credit, amount) < 0) return null;
    return {
        transaction, date, posted, description, debit, credit, amount,
        reference: find(/^(?:referencia|ref|reference|autorizacion)\b/),
        card: find(/^(?:(?:n|no|numero)(?: de)? )?(?:tarjeta|(?:(?:credit|debit) )?card)\b/),
    };
}

function findHeader(lines) {
    for (const [i, line] of lines.entries()) {
        if (!/fecha|date/i.test(line)) continue;
        for (const separator of [',', ';', '\t']) {
            if (!line.includes(separator)) continue;
            const { fields } = csvRows([line], separator, 0).next().value;
            const col = fields && columns(fields);
            if (col) return { col, separator, start: i + 1, width: fields.length };
        }
    }
    return null;
}

function csvMoney(fields, col) {
    // En Monto el signo depende de la cuenta. Solo CR o la columna Crédito indican un abono inequívoco.
    const cell = index => /^[-–—]$/.test(fields[index]) ? '' : fields[index];
    const debit = cell(col.debit), credit = cell(col.credit);
    if (!debit && !credit) return readMoney(fields[col.amount] || '');
    const d = debit && readMoney(debit), c = credit && readMoney(credit);
    if ((debit && !d) || (credit && !c) || (d?.amount && c?.amount)) return null;
    if (c?.amount) return { ...c, credit: true };
    return d;
}

function csvStatement(lines, header) {
    const movements = [], warnings = [];
    if (!header) return { movements, warnings: ['No se encontró un encabezado con fecha, descripción y monto o débito/crédito.'] };
    const { col, separator, start, width } = header;
    for (const { fields, line, error } of csvRows(lines, separator, start)) {
        if (error) { warnings.push(`Línea ${line}: ${error}.`); continue; }
        const raw = fields[col.description] || '';
        const day = fields[col.transaction] || fields[col.date] || fields[col.posted] || '';
        const first = fields.find(Boolean);
        if (!first || summary(raw) || summary(first) || (/fecha|date/i.test(day) && columns(fields))) continue;
        const movement = !fields.slice(width).some(Boolean) &&
            movementOf(readDate(day), raw, csvMoney(fields, col), fields[col.card], fields[col.reference]);
        if (movement) movements.push(movement);
        else warnings.push(`Línea ${line}: revisa la fecha, la descripción y el monto.`);
    }
    return { movements, warnings };
}

const linesOf = text => String(text ?? '').replace(/^\uFEFF/, '').split(/\r\n?|\n/);
export function parseCsv(text) {
    const lines = linesOf(text);
    return bySign(csvStatement(lines, findHeader(lines)));
}

// ---------- Texto ya extraído del PDF ----------
const looksLikeDate = text => /^\d{1,4}([/-])\S{1,10}\1\S{1,4}(?=\s|$)/.test(text);

export const parsePdfText = text => bySign(pdfText(text));
function pdfText(text) {
    const movements = [], warnings = [];
    let card = null;
    for (const [i, original] of linesOf(text).entries()) {
        const line = original.trim().replace(/\s+/g, ' ');
        const heading = line.match(/^(?:tarjeta|card)\b[^\d]*([\dx*•· -]*\d{4})$/i);
        if (heading) { card = lastFour(heading[1]); continue; }
        const first = line.match(DATE_START)?.[0];
        if (!first && !looksLikeDate(line)) continue;
        let rest = line.slice(first?.length || 0).trim();
        const second = rest.match(DATE_START)?.[0];
        const validPosting = second ? readDate(second) : !looksLikeDate(rest);
        if (second) rest = rest.slice(second.length).trim();
        if (summary(rest)) continue;
        const money = readMoney(rest, true);
        // «SUPER 99 45.00 1,234.56»: el último número suele ser el saldo; mejor avisar que adivinar
        const twoAmounts = money && /(?:^|\s)\(?[+-]?\$?\s*\d[\d.,]*[.,]\d{2}-?\)?\s*$/.test(rest.slice(0, money.index));
        // Si falta el monto, el último número puede pertenecer a la autorización.
        const auth = rest.match(AUTH);
        const movement = first && validPosting && money && !twoAmounts && (!auth || auth.index + auth[0].length <= money.index) &&
            movementOf(readDate(first), rest.slice(0, money.index), money, card);
        if (movement) movements.push(movement);
        else {
            const detail = line.replace(/(?:\d[ -]?){12,19}/g, digits => '····' + lastFour(digits));
            warnings.push(`Línea ${i + 1}: ${detail}`);
        }
    }
    return { movements, warnings };
}

export function parseStatement({ name = '', text }) {
    return bySign(readStatement({ name, text }));
}
function readStatement({ name, text }) {
    if (/\.pdf$/i.test(name)) return pdfText(text);
    const lines = linesOf(text), header = findHeader(lines);
    if (header || /\.(csv|tsv)$/i.test(name)) return csvStatement(lines, header);
    return pdfText(text);
}
// Con montos de los dos signos, el signo que aparece menos es el de los abonos: no se importan como gastos.
// Si todos traen el mismo signo, el banco exporta así los cargos y no se toca nada.
function bySign(result) {
    const list = result.movements || [], negatives = list.filter(m => m.negative).length;
    if (negatives && negatives < list.length) {
        const minority = negatives <= list.length - negatives;
        for (const m of list) if (m.negative === minority && m.kind === 'charge') m.kind = 'refund';
    }
    for (const m of list) delete m.negative;
    return result;
}

// ---------- Cuadre ----------
function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 3;
    const left = a.split(' '), right = b.split(' ');
    const shared = left.filter(word => right.includes(word)).length;
    return Number(left[0] === right[0]) + shared / Math.max(left.length, right.length);
}

const compare = (a, b) => b.score - a.score || a.distance - b.distance || a.difference - b.difference;

export function reconcile({ movements, expenses, days = 3 }) {
    const available = [];
    const seen = new Set();
    for (const expense of expenses) {
        const key = expense.id ?? expense;
        if (seen.has(key) || (expense.status && !['confirmed', 'draft'].includes(expense.status))) continue;
        seen.add(key);
        available.push({ expense, amount: cents(expense.amount), time: Date.parse(expense.date),
            vendor: words(expense.vendor ?? expense.description), owner: null });
    }

    const rows = movements.filter(m => billable(m) || m.kind === 'refund').map(movement => {
        const options = [];
        if (billable(movement)) {
            const amount = cents(movement.amount), time = Date.parse(movement.date), vendor = words(movement.description);
            for (const item of available) {
                const difference = Math.abs(amount - item.amount), distance = Math.abs(time - item.time) / 86400000;
                if (item.amount > 0 && difference <= 1 && distance <= days) {
                    options.push({ item, difference, distance, score: similarity(vendor, item.vendor) });
                }
            }
        }
        return { movement, options: options.sort(compare), expense: null };
    });

    // Si todos los candidatos están ocupados, busca una alternativa para su dueño
    // antes de declarar que falta un gasto. No se modifica ningún objeto de entrada.
    function assign(row, visited) {
        for (const { item } of row.options) {
            if (visited.has(item)) continue;
            visited.add(item);
            if (item.owner && !assign(item.owner, visited)) continue;
            item.owner = row;
            row.expense = item.expense;
            return true;
        }
        return false;
    }
    const pending = rows.filter(row => row.options.length);
    pending.sort((a, b) => compare(a.options[0], b.options[0]) || a.options.length - b.options.length);
    for (const row of pending) {
        const free = row.options.find(({ item }) => !item.owner);
        if (free) { free.item.owner = row; row.expense = free.item.expense; }
        else assign(row, new Set());
    }
    const matched = [], missing = [];
    for (const { movement, expense } of rows) {
        if (expense) matched.push({ movement, expense });
        else missing.push(movement);
    }
    return { matched, missing, extra: available.filter(item => !item.owner).map(item => item.expense) };
}

export function conciliarGuardados(store, movements) {
    const dates = movements.map(item => item.date).sort();
    const expenses = dates.length ? store.db.prepare(`SELECT id, date, vendor, amount, status FROM expense
        WHERE status IN ('confirmed', 'draft') AND date BETWEEN date(?, '-3 days') AND date(?, '+3 days')`)
        .all(dates[0], dates.at(-1)) : [];
    return reconcile({ movements, expenses, days: 3 });
}

// ---------- Borradores ----------
export function importMissing(store, { movements, personId = null, file = '' }) {
    const categories = store.categories();
    const fees = categories.find(category => category.name === 'Bancos y comisiones');
    const history = new Map();
    const confirmed = store.db.prepare(`SELECT vendor, category_id FROM expense
        WHERE status = 'confirmed' AND vendor IS NOT NULL ORDER BY date DESC, id DESC`);
    for (const row of confirmed.iterate()) {
        const key = words(row.vendor);
        if (!history.has(key)) history.set(key, row.category_id);
    }

    let created = 0;
    const seen = new Map();
    store.db.exec('SAVEPOINT importar_banco');
    try {
        const validos = movements.filter(m => billable(m) && m.date && readDate(m.date) === m.date && words(m.description)
            && Number.isFinite(m.amount) && cents(m.amount) > 0 && m.amount <= 1e7).map(m => ({ ...m }));
        const { missing } = conciliarGuardados(store, validos);
        const pendientes = new Set(missing);
        for (const movement of validos) {
            const { date, description, amount, kind, reference = null } = movement;
            // dos cafés iguales el mismo día son dos gastos: el número de aparición los distingue y reimportar sigue sin duplicar
            const base = JSON.stringify([date, cents(amount), description, reference]);
            const nth = (seen.get(base) || 0) + 1; seen.set(base, nth);
            if (!pendientes.has(movement)) continue;
            const card = lastFour(movement.card);
            const category = kind === 'fee' ? fees : pickCategory({ description, categories, remembered: history.get(words(description)) });
            const key = nth === 1 ? base : base + '#' + nth;
            const id = store.addExpense({
                date, amount, vendor: description, category_id: category?.id, person_id: personId,
                source: 'bank', status: 'draft', source_key: 'bank:' + createHash('sha256').update(key).digest('hex'),
                method: card ? `Tarjeta ····${card}` : null, data: { file, reference, card, kind },
            });
            if (id != null) created++;
        }
        store.db.exec('RELEASE importar_banco');
    } catch (error) {
        store.db.exec('ROLLBACK TO importar_banco; RELEASE importar_banco');
        throw error;
    }
    return { created, skipped: movements.length - created };
}
