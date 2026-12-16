// Gmail por IMAP con una "contraseña de aplicación" (Google → Seguridad → Verificación en 2 pasos → Contraseñas de
// aplicaciones). Solo LEE: busca en "Todos los correos" los de la categoría Compras de Gmail y los que por el asunto
// parecen un recibo, y baja solo los que no se han leído antes. Nunca borra, mueve ni marca nada.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { notReceipt, receiptHeader } from './rules.mjs';

const client = ({ user, appPassword }) => new ImapFlow({
    host: 'imap.gmail.com', port: 993, secure: true, logger: false,
    auth: { user, pass: String(appPassword || '').replace(/\s+/g, '') },          // Google shows it as "abcd efgh ijkl mnop"
    connectionTimeout: 20000, greetingTimeout: 15000, socketTimeout: 120000,
});
const nice = (e) => /auth|credentials|invalid/i.test(`${e?.responseText || ''} ${e?.message}`)
    ? new Error('Gmail no aceptó el correo o la contraseña de aplicación. Revisa que sea una contraseña de APLICACIÓN (16 letras), no tu contraseña normal.')
    : new Error('No se pudo completar la conexión con Gmail. Inténtalo de nuevo.');

function closeClient(c) {
    try { c?.close(); } catch { /* ya cerrado */ }
}

async function connect(cfg, createClient) {
    let c;
    // ImapFlow también emite errores fuera de las promesas. Cerrar sin registrar
    // la respuesta del servidor, que podría incluir datos de autenticación.
    try {
        c = createClient(cfg);
        c.on('error', () => closeClient(c));
        await c.connect();
        return c;
    } catch (e) { closeClient(c); throw nice(e); }
}

export async function testGmail(cfg, createClient = client) {
    const c = await connect(cfg, createClient);
    try { await c.logout(); return { ok: true }; } catch (e) { closeClient(c); throw nice(e); }
}

// the mailbox that holds everything ("[Gmail]/All Mail", "[Gmail]/Todos" in Spanish): found by its special use
async function allMail(c) {
    const boxes = await c.list();
    return boxes.find(b => b.specialUse === '\\All')?.path || 'INBOX';
}

// → [{ msgId, message }] for the receipt-looking emails of the last `days` days that `seen(msgId)` doesn't know yet
export async function fetchReceiptEmails(cfg, { days = 30, seen = () => false, max = 80, createClient = client } = {}) {
    const c = await connect(cfg, createClient);
    const out = [];
    try {
        const box = await allMail(c);
        const lock = await c.getMailboxLock(box);
        try {
            const since = `newer_than:${Math.max(1, Math.min(365, Math.round(days)))}d`;
            const purchases = new Set(await c.search({ gmraw: `${since} category:purchases` }, { uid: true }) || []);
            const bySubject = await c.search({ gmraw: `${since} subject:(factura OR recibo OR receipt OR invoice OR comprobante OR pedido OR compra OR pago OR orden OR order OR renovado OR renewed)` }, { uid: true }) || [];
            const uids = [...new Set([...purchases, ...bySubject])].sort((a, b) => a - b);
            if (!uids.length) { return out; }
            const pick = [];
            for (let i = 0; i < uids.length && pick.length < max; i += 400) {
                for await (const m of c.fetch(uids.slice(i, i + 400), { envelope: true }, { uid: true })) {
                    const subject = m.envelope?.subject || '', msgId = m.envelope?.messageId || `uid:${box}:${m.uid}`;
                    if (seen(msgId)) { continue; }
                    // Gmail's Purchases category counts too, unless the subject says it's a notice (shipped, reminder, promo…)
                    if (receiptHeader({ subject }) || (purchases.has(m.uid) && !notReceipt(subject))) { pick.push({ uid: m.uid, msgId }); }
                }
            }
            for (const { uid, msgId } of pick.slice(0, max)) {
                const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
                if (!msg?.source) throw new Error('No se pudo descargar el recibo');
                const p = await simpleParser(msg.source);
                out.push({ msgId, message: {
                    subject: p.subject || '', date: p.date || null, from: p.from?.value || [],
                    text: p.text || '', html: typeof p.html === 'string' ? p.html : '',
                    attachments: (p.attachments || []).map(a => ({ name: a.filename || '', type: a.contentType || '', bytes: a.content, inline: a.contentDisposition === 'inline' && !!a.cid })),
                } });
            }
        } finally { lock.release(); }
    } catch (e) { throw nice(e); }
    finally { await c.logout().catch(() => closeClient(c)); }
    return out;
}
