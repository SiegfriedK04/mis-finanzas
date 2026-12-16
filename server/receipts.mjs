import { round2 } from './dinero.mjs';
import { panamaToday } from './fechas.mjs';
// Un correo (o una foto) → un gasto en BORRADOR para revisar. En orden:
//   1. remitentes con formato fijo (rules.mjs templateReceipt): exacto, sin IA
//   2. la factura electrónica de la DGI adjunta (XML): exacto, sin IA
//   3. el PDF adjunto, si tiene texto, o el texto del correo: lo lee la IA (ai.mjs: Codex)
//   4. sin IA (o si falla): un borrador con lo que se sabe (remitente, fecha) para completarlo a mano
// Lo que leyeron las reglas puede confirmarse solo (Ajustes); lo que leyó la IA siempre espera tu revisión.
import { combineDgi, knownVendor, parseDgiXml, pickPdf, plainText, sortAttachments, templateReceipt } from './rules.mjs';

export const KINDS = ['electricity', 'water', 'gas', 'internet', 'phone', 'garbage', 'groceries', 'restaurant', 'store', 'fuel', 'digital', 'subscription', 'bank', 'health', 'other'];
export const RECEIPT_SCHEMA = {
    type: 'object', additionalProperties: false, required: ['is_receipt', 'kind', 'vendor', 'date', 'total', 'currency', 'items', 'summary'],
    properties: {
        is_receipt: { type: 'boolean' },
        kind: { type: 'string', enum: KINDS },
        vendor: { type: 'string' }, date: { type: ['string', 'null'] }, total: { type: ['number', 'null'] }, currency: { type: 'string' },
        items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'qty', 'price'],
            properties: { name: { type: 'string' }, qty: { type: ['number', 'null'] }, price: { type: ['number', 'null'] } } } },
        summary: { type: 'string' },
    },
};
export const RECEIPT_INSTRUCTIONS = `Lee un recibo, factura o comprobante de pago de Panamá (los precios están en USD; "B/." es el Balboa, igual al dólar).
"is_receipt": true solo si es un cobro o compra ya hecha con un monto; false si es publicidad, un aviso de envío, un recordatorio de pago o algo sin monto cobrado.
"kind": de qué es el gasto. "vendor": la empresa o tienda, con su nombre comercial corto. "date": la fecha de la compra o del cobro, YYYY-MM-DD.
"total": el monto total cobrado en esta compra (no el saldo de una cuenta, no un monto anterior), con impuestos. "currency": el código, normalmente USD.
"items": las líneas que se ven (nombre, cantidad, precio de la línea); vacío si no hay detalle. "summary": una frase corta en español de qué se compró.`;

const dayOf = (d) => { const t = new Date(d); return Number.isFinite(t.getTime()) ? (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : panamaToday(t)) : null; };
const senderName = (m) => String(m.from?.[0]?.name || m.from?.[0]?.address?.split('@')[1]?.split('.')[0] || 'Correo').slice(0, 80);
// a reading → the draft expense fields (category by kind; a known Panamanian company names itself)
export function draftOf(fields, { message = null, by, categoryFor }) {
    const known = knownVendor(fields.vendor);
    const kind = KINDS.includes(fields.kind) ? fields.kind : known?.kind || 'other';
    return {
        date: /^\d{4}-\d{2}-\d{2}$/.test(fields.date || '') ? fields.date : dayOf(message?.date) || panamaToday(),
        amount: Number.isFinite(fields.total) ? round2(fields.total) : null,
        vendor: (known?.vendor || fields.vendor || (message ? senderName(message) : '')).slice(0, 120),
        category_id: categoryFor(kind),
        data: { kind, by, summary: fields.summary || null, items: (fields.items || []).slice(0, 60), currency: fields.currency || 'USD',
                subject: message?.subject || null, from: message?.from?.[0]?.address || null },
    };
}

// pdfText(bytes) → string: unpdf's text (injected so the tests don't need a PDF library)
export async function readEmailReceipt(message, { ask, pdfText, categoryFor, by = 'IA' }) {
    const tpl = templateReceipt(message);
    if (tpl?.skip) { return { skip: tpl.reason }; }
    if (tpl?.fields) { return { exact: true, key: tpl.docKey, draft: draftOf(tpl.fields, { message, by: 'reglas', categoryFor }) }; }

    const { xml, pdf } = sortAttachments(message);
    const dgi = combineDgi(xml.map(a => parseDgiXml(a.bytes)));
    if (dgi) {
        const known = knownVendor(dgi.issuer);
        return { exact: true, key: dgi.cufe ? `dgi:${dgi.cufe}` : null, draft: draftOf({ kind: known?.kind || 'other', vendor: known?.vendor || dgi.issuer, date: dgi.date, total: dgi.total,
            currency: 'USD', items: dgi.items, summary: `Factura electrónica ${dgi.point || ''}-${dgi.number || ''}`.trim() }, { message, by: 'factura DGI', categoryFor }) };
    }

    let body = '';
    const doc = pickPdf(pdf);
    if (doc) { try { body = String(await pdfText(doc.bytes) || '').trim(); } catch { body = ''; } }
    const where = body.length >= 40 ? `PDF adjunto (${doc.name || 'factura.pdf'})` : 'texto del correo';
    if (body.length < 40) { body = plainText(message.text || message.html || ''); }
    body = body.replace(/\n{3,}/g, '\n\n').slice(0, 14000);
    const input = `Asunto: ${message.subject || ''}\nDe: ${message.from?.map(f => `${f.name || ''} <${f.address || ''}>`).join(', ')}\nFecha: ${message.date ? new Date(message.date).toISOString() : ''}\nLeído del ${where}:\n\n${body}`;
    try {
        const r = await ask({ instructions: RECEIPT_INSTRUCTIONS, schema: RECEIPT_SCHEMA, input });
        if (r.is_receipt === false) { return { skip: 'La IA dice que no es un cobro (publicidad, aviso o recordatorio)' }; }
        return { exact: false, key: null, draft: draftOf(r, { message, by, categoryFor }) };
    } catch (e) {
        // no Codex (not installed, signed out, plan limit): still a draft, so the email isn't lost. Its text is kept
        // (data.raw) for "Leer con Codex" later; meanwhile you can fill in the amount yourself.
        const d = draftOf({ vendor: senderName(message), summary: message.subject || '' }, { message, by: 'sin leer', categoryFor });
        return { exact: false, key: null, unread: true, draft: { ...d, note: `Sin leer: ${e.message}`.slice(0, 300), data: { ...d.data, raw: input } } };
    }
}
// "Leer con Codex" on a draft that couldn't be read when it arrived
export async function rereadDraft(draft, { ask, categoryFor, by = 'IA' }) {
    if (!draft?.data?.raw) { throw new Error('Este borrador no guardó el texto del correo'); }
    const r = await ask({ instructions: RECEIPT_INSTRUCTIONS, schema: RECEIPT_SCHEMA, input: draft.data.raw });
    const d = draftOf(r, { by, categoryFor });
    return { ...d, date: r.date ? d.date : draft.date, data: { ...draft.data, ...d.data, raw: undefined, subject: draft.data.subject, from: draft.data.from, notReceipt: r.is_receipt === false } };
}

// a photo of a paper receipt ({ data: base64, type }) → draft fields (the AI sees the image)
export async function readPhotoReceipt(photo, { ask, categoryFor, by = 'IA' }) {
    const r = await ask({ instructions: RECEIPT_INSTRUCTIONS, schema: RECEIPT_SCHEMA, input: 'Lee el recibo de la foto adjunta.', photo });
    return draftOf(r, { by: `${by} (foto)`, categoryFor });
}
