// Formato legible para las respuestas del asistente, sin insertar HTML: el texto del modelo se convierte en bloques
// (párrafos, viñetas, listas numeradas, títulos y "Resumen:") que la pantalla dibuja con elementos normales.
// Admite un Markdown mínimo: "- " o "• " para viñetas, "1. " para pasos, "**negrita**", "## título" y enlaces de las
// fuentes, "[sitio](https://…)" o una dirección suelta. Solo se aceptan enlaces https; lo demás queda como texto.

const TOKEN = /(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s)\]>]+)/;
const site = href => { try { return new URL(href).hostname.replace(/^www\./, ''); } catch { return href; } };
const safe = href => { try { const url = new URL(href); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; } };

export function inline(text) {
    const parts = [];
    String(text).split(TOKEN).forEach(piece => {
        if (!piece) return;
        if (/^\*\*[^*]+\*\*$/.test(piece)) return parts.push({ text: piece.slice(2, -2), bold: true });
        const link = piece.match(/^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/);
        if (link && safe(link[2])) return parts.push({ text: link[1].replace(/\*\*/g, ''), bold: false, href: safe(link[2]) });
        if (/^https:\/\//.test(piece)) {
            const clean = piece.replace(/[.,;:]+$/, ''), href = safe(clean);
            if (href) { parts.push({ text: site(href), bold: false, href }); if (clean !== piece) parts.push({ text: piece.slice(clean.length), bold: false }); return; }
        }
        parts.push({ text: piece.replace(/\*\*/g, ''), bold: false });
    });
    return parts;
}

export function blocks(text) {
    const out = [];
    let list = null;
    for (const raw of String(text ?? '').replace(/\r/g, '').split('\n')) {
        const line = raw.trim();
        if (!line) { list = null; continue; }
        const item = line.match(/^(?:[-*•·]|(\d+)[.)])\s+(.+)$/);
        if (item) {
            const ordered = !!item[1];
            if (!list || list.ordered !== ordered) { list = { type: 'list', ordered, items: [] }; out.push(list); }
            list.items.push(inline(item[2]));
            continue;
        }
        list = null;
        const heading = line.match(/^#{1,4}\s+(.+)$/);
        if (heading) { out.push({ type: 'heading', parts: inline(heading[1].replace(/:$/, '')) }); continue; }
        const summary = line.match(/^\**(resumen|en resumen|summary)\**\s*:\**\s*(.*)$/i);
        if (summary) { out.push({ type: 'summary', parts: inline(summary[2]) }); continue; }
        const last = out.at(-1);
        if (last?.type === 'paragraph') last.parts.push({ text: ' ', bold: false }, ...inline(line));
        else out.push({ type: 'paragraph', parts: inline(line) });
    }
    return out;
}
