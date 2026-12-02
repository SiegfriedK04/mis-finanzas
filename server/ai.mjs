// Quién lee los recibos que las reglas no reconocen (AI_PROVIDER en .env):
//   AI_PROVIDER=codex    (lo normal) Codex con tu cuenta de ChatGPT (codex.mjs): `npm i -g @openai/codex` y `codex login`.
//   AI_PROVIDER=none     sin IA: los correos que no reconocen las reglas quedan como borrador para completar a mano.
// Cada proveedor contesta el mismo JSON (RECEIPT_SCHEMA en receipts.mjs).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askCodex, codexStatus } from './codex.mjs';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function codex() {
    async function ask({ instructions, schema, input, photo = null }) {
        if (!photo) { return askCodex({ instructions, schema, input }); }
        const dir = join(tmpdir(), `mis-finanzas-foto-${Date.now()}`);
        mkdirSync(dir, { recursive: true });
        const file = join(dir, `recibo.${EXT[photo.type] || 'jpg'}`);
        try { writeFileSync(file, Buffer.from(photo.data, 'base64')); return await askCodex({ instructions, schema, input, photoPath: file }); }
        finally { rmSync(dir, { recursive: true, force: true }); }
    }
    async function status() { const s = await codexStatus(); return { ok: s.signedIn, detail: s.detail }; }
    return { name: 'Codex', ask, status };
}

const none = { name: 'Sin IA', ask: async () => { throw new Error('No hay IA configurada: complétalo a mano'); }, status: async () => ({ ok: false, detail: 'Sin IA (AI_PROVIDER=none)' }) };

export function aiProvider(env = process.env) {
    const p = String(env.AI_PROVIDER || 'codex').trim().toLowerCase();
    if (p === 'none') { return none; }
    if (p !== 'codex') { throw new Error(`AI_PROVIDER=${p} no existe: usa codex o none`); }
    return codex();
}
