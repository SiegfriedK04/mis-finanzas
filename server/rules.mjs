// Recibos que se leen sin IA (exactos, gratis, al instante):
//   dgi        la factura electrónica de la DGI de Panamá (el XML adjunto): total exacto, líneas y CUFE. Las notas de
//              crédito del mismo correo se restan (factura 78.56 − nota de crédito 1.12 = 77.44, lo que se cobró).
//   templates  remitentes con formato fijo: Google Play, Stripe, renovaciones de Microsoft, FastSpring, Cloudflare.
//   attachment qué adjunto es la factura cuando un correo trae varios (XML > "Receipt-*" de Stripe > estado de cuenta).
//   inbox      qué correos vale la pena leer (por el asunto).
// Todo es puro (sin base de datos ni red): tests/rules.test.mjs lo prueba directamente. Lo que no se reconoce aquí lo
// lee Codex (codex.mjs).

const money = (s) => { if (s == null) { return null; } const v = Number(String(s).replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return Number.isFinite(v) ? Math.round(v * 100) / 100 : null; };
const round = (v) => Math.round(v * 100) / 100;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
// "Nov 6, 2026", "November 14, 2026", "Saturday, September 26, 2026" → 2026-11-06
export function englishDate(s) {
    const m = /\b([A-Z][a-z]{2,8})\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(String(s || ''));
    const month = m && MONTHS[m[1].slice(0, 3).toLowerCase()];
    return month ? `${m[3]}-${pad(month)}-${pad(m[2])}` : null;
}
const dayOfTs = (t) => { const d = new Date(t); return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : null; };
const decode = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&').trim();
const tag = (xml, name) => { const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml); return m ? decode(m[1]) : null; };
const tags = (xml, name) => [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))].map(m => m[1]);
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/* ---------------- factura electrónica de la DGI (XML) ---------------- */

const CREDIT = ['04', '06'];
export function parseDgiXml(input) {
    const xml = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');
    if (!/<rFE[\s>]/.test(xml) || !/dgi-fep\.mef\.gob\.pa/.test(xml)) { return null; }
    const fe = xml.slice(xml.indexOf('<rFE'));
    const gen = tag(fe, 'gDGen') ?? '', emis = tag(gen, 'gEmis') ?? '', tot = tag(fe, 'gTot') ?? '';
    const total = money(tag(tot, 'dVTot'));
    if (total === null) { return null; }
    const items = tags(fe, 'gItem').map(it => {
        const name = clean(decode(tag(it, 'dDescProd'))).replace(/^\d{6,14}\s*-\s*/, '');
        const prices = tag(it, 'gPrecios') ?? '';
        return { name, qty: money(tag(it, 'dCantCodInt')), price: money(tag(prices, 'dValTotItem')) };
    }).filter(i => i.name);
    const iDoc = tag(gen, 'iDoc');
    return { cufe: tag(fe, 'dId'), iDoc, credit: CREDIT.includes(iDoc), number: tag(gen, 'dNroDF'), point: tag(gen, 'dPtoFacDF'),
             date: (tag(gen, 'dFechaEm') || '').slice(0, 10) || null, issuer: clean(tag(emis, 'dNombEm')), ruc: tag(tag(emis, 'gRucEmi') ?? '', 'dRuc'),
             total, net: money(tag(tot, 'dTotNeto')), tax: money(tag(tot, 'dTotITBMS')), items };
}
// los documentos de un correo → un recibo: las facturas suman, las notas de crédito restan (como línea negativa)
export function combineDgi(docs) {
    const list = docs.filter(Boolean);
    const invoices = list.filter(d => !d.credit), credits = list.filter(d => d.credit);
    if (!invoices.length) { return null; }
    const main = invoices[0];
    const total = round(invoices.reduce((s, d) => s + d.total, 0) - credits.reduce((s, d) => s + d.total, 0));
    const items = [...invoices.flatMap(d => d.items), ...credits.map(d => ({ name: `Nota de crédito ${d.point || ''}-${d.number || ''}`.replace(/\s-$/, ''), qty: 1, price: -d.total }))];
    return { ...main, total, items, credits: credits.map(d => ({ cufe: d.cufe, total: d.total })) };
}

/* ---------------- empresas conocidas de Panamá ---------------- */

// nombre del emisor / RUC → cómo se muestra y de qué tipo es (agrega las tuyas aquí)
export const VENDORS = [
    { re: /delivery hero dmart|pedidosya/i, vendor: 'PedidosYa', kind: 'groceries' },
    { re: /banco general/i, vendor: 'Banco General', kind: 'bank' },
    { re: /aseo capital/i, vendor: 'Aseo Capital', kind: 'garbage' },
    { re: /cable\s*&\s*wireless|cwpanama|\+m[oó]vil/i, vendor: 'Cable & Wireless Panamá', kind: 'internet' },
    { re: /naturgy|edemet|edechi|distribucion electrica/i, vendor: 'Naturgy', kind: 'electricity' },
    { re: /ensa\b|elektra noreste/i, vendor: 'ENSA', kind: 'electricity' },
    { re: /idaan/i, vendor: 'IDAAN', kind: 'water' },
    { re: /\b(tigo|digicel)\b|claro panam/i, vendor: null, kind: 'phone' },
    { re: /super\s*99|riba smith|supermercados? el rey|super xtra|machetazo|pricesmart/i, vendor: null, kind: 'groceries' },
    { re: /terpel|petr[oó]leos delta|puma energy|texaco|\bshell\b/i, vendor: null, kind: 'fuel' },
    { re: /banisi|banistmo|bac |caja de ahorros|multibank|global bank/i, vendor: null, kind: 'bank' },
];
export function knownVendor(name) {
    const v = VENDORS.find(x => x.re.test(String(name || '')));
    return v ? { vendor: v.vendor || clean(name), kind: v.kind } : null;
}

/* ---------------- adjuntos ---------------- */

const isPdfBytes = (a) => a.bytes?.subarray(0, 1024).includes(Buffer.from('%PDF-'));
const isXml = (a) => /xml/i.test(a.type || '') || /\.xml$/i.test(a.name || '');
// adjuntos por tipo; los PDF se reconocen también por su contenido (hay quien los manda como text/plain)
export function sortAttachments(message) {
    const files = (message.attachments || []).filter(a => !a.inline && a.bytes?.length);
    const xml = files.filter(isXml);
    const pdf = files.filter(a => !isXml(a) && isPdfBytes(a)).map(a => ({ ...a, type: 'application/pdf' }));
    const images = files.filter(a => ['image/jpeg', 'image/png', 'image/webp'].includes(a.type) && !/logo|banner|header|footer|spacer/i.test(a.name || '') && a.bytes.length > 15000);
    return { xml, pdf, images };
}
// el PDF a leer cuando el correo trae varios; null = no se sabe
export function pickPdf(pdfs) {
    if (pdfs.length <= 1) { return pdfs[0] || null; }
    const notCredit = pdfs.filter(a => !/nota.?de.?cr[eé]dito|credit.?note|_0[46]\.pdf$/i.test(a.name || ''));
    for (const re of [/^receipt[-_ ]/i, /recibo/i, /factura|invoice|statement|estado/i]) {
        const hit = notCredit.filter(a => re.test(a.name || ''));
        if (hit.length === 1) { return hit[0]; }
    }
    return notCredit.length === 1 ? notCredit[0] : null;
}

/* ---------------- texto del correo ---------------- */

export function plainText(text) {
    const t = String(text || '');
    if (!/<(html|body|table|div|p)[\s>]/i.test(t.slice(0, 4000))) { return t; }
    return t.replace(/<(style|head|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
const fromOf = (m) => (m.from || []).map(p => String(p.address || '').toLowerCase()).join(' ');

/* ---------------- remitentes con formato fijo ---------------- */

// → { skip, reason } | { fields, docKey } | null (formato desconocido: lo lee Codex)
export function templateReceipt(message) {
    const from = fromOf(message), subject = String(message.subject || ''), text = plainText(message.text), flat = clean(text);
    const received = dayOfTs(message.date);
    const out = (fields, docKey) => ({ docKey, fields: { currency: 'USD', ...fields } });

    if (/googleplay-noreply@google\.com/.test(from) && /order receipt|recibo de (tu )?pedido/i.test(subject)) {
        const order = /(?:Order number|N[uú]mero de pedido):\s*([A-Z]{3}\.[\d.-]+)/.exec(text)?.[1] || null;
        const total = money(/Total:\s*(?:US)?\$\s*([\d.,]+)/.exec(text)?.[1]);
        if (total === null || !order) { return null; }
        if (total === 0) { return { skip: true, reason: 'Pedido de Google Play de $0 (puntos o prueba gratis).' }; }
        const date = englishDate(/Order date:\s*([^\n]+)/.exec(text)?.[1]) || received;
        const seller = clean(/(?:purchase|subscription) from (.+?) on Google Play/.exec(flat)?.[1] || '');
        const block = /Item Price\s*\n([\s\S]*?)\n\s*Tax:/.exec(text)?.[1] || '';
        const items = [...block.matchAll(/^\s*(.+?)\s+\$([\d.,]+)(\/(month|year|week))?\s*$/gm)].map(m => ({ name: clean(m[1]), qty: 1, price: money(m[2]), per: m[4] || null }));
        const recurring = items.some(i => i.per) || /Auto-renewing subscription|has renewed/i.test(text);
        const app = /\(([^()]+?)(?: by [^()]+)?\)\s*$/.exec(items[0]?.name || '')?.[1] || seller || 'Google Play';
        return out({ kind: recurring ? 'subscription' : 'digital', vendor: `${app} (Google Play)`, date, total,
            items: items.map(({ per, ...i }) => i), summary: `${items.map(i => i.name).join(', ') || 'Pedido de Google Play'} · ${order}` }, `gp:${order}`);
    }
    if (/@stripe\.com/.test(from) && /receipt|recibo/i.test(subject) && !/failed|unsuccessful/i.test(from + subject)) {
        const number = /Receipt\s*#\s*([\d-]{6,})/.exec(flat)?.[1] || /#([\d-]{6,})/.exec(subject)?.[1];
        const vendor = clean(/Your receipt from (.+?)\s*#/.exec(subject)?.[1] || /Your (.+?) receipt/.exec(subject)?.[1] || /Receipt from (.+?)(?: Receipt| \$)/.exec(flat)?.[1] || '');
        const total = money(/Amount paid\s*:?\s*\$\s*([\d.,]+)/.exec(flat)?.[1]) ?? money(/Total\s*\$\s*([\d.,]+)/.exec(flat)?.[1]);
        if (!number || !vendor || total === null) { return null; }
        const date = englishDate(/Paid on ([A-Za-z]+ \d{1,2}, \d{4})/.exec(flat)?.[1]) || englishDate(/Date paid\s*([A-Za-z]+ \d{1,2}, \d{4})/.exec(flat)?.[1]) || received;
        const recurring = /([A-Z][a-z]{2} \d{1,2})\s*[–-]\s*([A-Z][a-z]{2} \d{1,2}, \d{4})/.test(flat) || /per subscription|subscription|\/month/i.test(flat);
        const name = vendor.replace(/ Inc\.?$/i, '');
        return out({ kind: recurring ? 'subscription' : 'digital', vendor: name, date, total, items: [{ name, qty: 1, price: total }], summary: `Recibo de ${name} #${number}` }, `stripe:${number}`);
    }
    if (/microsoft-noreply@microsoft\.com/.test(from) && /has been renewed|se ha renovado/i.test(subject)) {
        const sub = clean(/Subscription:\s*([^\n]+)/.exec(text)?.[1] || /subscription to (.+?) has been renewed/i.exec(subject)?.[1] || '');
        const price = money(/Plan Price:\s*(?:USD)?\s*([\d.,]+)/.exec(text)?.[1]);
        if (!sub || price === null) { return null; }
        const date = englishDate(/On ([A-Za-z]+, [A-Za-z]+ \d{1,2}, \d{4}), you were charged/.exec(flat)?.[1]) || received;
        return out({ kind: 'subscription', vendor: 'Microsoft', date, total: price, items: [{ name: sub, qty: 1, price }], summary: `${sub} renovado` }, `ms:${sub.toLowerCase()}:${date}`);
    }
    if (/@fastspring\.com/.test(from) && /receipt/i.test(subject)) {
        const order = /Order Reference:\s*(\S+)/.exec(text)?.[1], total = money(/Total:\s*\$\s*([\d.,]+)/.exec(text)?.[1]);
        if (!order || total === null) { return null; }
        const vendor = clean(/^(\S+) support:/m.exec(text)?.[1] || /^([A-Za-z]+)/.exec(order)?.[1] || 'FastSpring');
        return out({ kind: /renews every|subscription/i.test(text) ? 'subscription' : 'digital', vendor, date: received, total, items: [{ name: vendor, qty: 1, price: total }], summary: `Pedido ${order}` }, `fs:${order}`);
    }
    if (/@notify\.cloudflare\.com/.test(from) && /invoice is available/i.test(subject)) {
        const id = /Invoice ID:\s*(\S+)/.exec(text)?.[1], total = money(/Amount:\s*\$\s*([\d.,]+)/.exec(text)?.[1]);
        if (!id || total === null) { return null; }
        return out({ kind: 'subscription', vendor: 'Cloudflare', date: received, total, items: [{ name: `Factura ${id}`, qty: 1, price: total }], summary: `Factura de Cloudflare ${id}` }, `cf:${id}`);
    }
    return null;
}

/* ---------------- qué correos leer ---------------- */

const RECEIPT_SUBJECT = /factura|invoice|receipt|recibo|comprobante|documento fiscal|has been renewed|se ha renovado|order receipt|confirmaci[oó]n de (tu )?(pago|compra|pedido|orden)|gracias por tu (compra|pedido)|tu (compra|pedido|orden)\b|pago (recibido|realizado|exitoso|aplicado)|payment (received|confirmation)|order confirm|your order|^ordered \d+ items?\b/i;
const NOT_RECEIPT = /recordatorio|reminder|vence|vencid|pronta|pendiente|declined|rechaz|failed|unsuccessful|trouble|problem|constancia de lectura|confirmaci[oó]n de tr[aá]mite|verif|c[oó]digo|\bcode\b|sign.?in|password|contrase|terms|privacy|newsletter|ofertas?\b|\bsale\b|promo|update your payment|disponible pronto|ha sido enviad|has shipped|en camino|out for delivery|entregad|delivered/i;
export const notReceipt = (subject) => NOT_RECEIPT.test(String(subject || ''));
export function receiptHeader(m) {
    const subject = String(m.subject || '');
    return RECEIPT_SUBJECT.test(subject) && !notReceipt(subject);
}
