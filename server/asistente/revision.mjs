// «Preparar revisión»: el administrador guarda en un archivo aparte (fuera de data/) las consultas que conviene revisar
// con Claude: las marcadas con 👎, las que respondió otro modelo y las que el motor no entendió. Los montos van tapados
// y el archivo es para que Gabriel lo lea y recorte antes de compartirlo; nada sale de esta PC por aquí.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DIR_REVISIONES = fileURLToPath(new URL('../../revisiones/', import.meta.url));
const DIAS = 14;

export const taparMontos = texto => String(texto || '')
    .replace(/(?:B\/\.|US\$|\$|USD)\s?-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/gi, '[monto]')
    .replace(/-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s?(?:dólares|dolares|balboas|usd)\b/gi, '[monto]');
const corto = (texto, max = 220) => {
    const s = taparMontos(String(texto || '').replace(/\s+/g, ' ').trim());
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
};
const hora = ms => new Date(ms).toLocaleString('sv-SE', { timeZone: 'America/Panama' }).slice(0, 16);
const existe = (db, tabla) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(tabla);
const meta = texto => { try { return JSON.parse(texto || '{}') || {}; } catch { return {}; } };

export function resumenRevision({ db, now = Date.now, dias = DIAS, perfil = null }) {
    const desde = now() - dias * 864e5;
    const mal = [], otros = [];
    if (existe(db, 'ai_message')) {
        const feedback = existe(db, 'ai_feedback');
        const filas = db.prepare(`SELECT m.id, m.profile, m.text, m.meta, m.route, m.created,
                ${feedback ? 'f.valor, f.esperaba' : 'NULL valor, NULL esperaba'},
                (SELECT u.text FROM ai_message u WHERE u.profile=m.profile AND u.role='user' AND u.id<m.id ORDER BY u.id DESC LIMIT 1) pregunta
            FROM ai_message m ${feedback ? 'LEFT JOIN ai_feedback f ON f.messageId=m.id AND f.profile=m.profile' : ''}
            WHERE m.role='assistant' AND m.status='ok' AND m.created>=? AND (? IS NULL OR m.profile=?) ORDER BY m.id`).all(desde,perfil,perfil);
        for (const fila of filas) {
            const proveedor = meta(fila.meta).provider || null;
            const item = { ...fila, proveedor: proveedor || fila.route || 'desconocido' };
            if (fila.valor === 'mal') mal.push(item);
            else if (proveedor && !['Casita','Casita · al instante','Reglas locales'].includes(proveedor)) otros.push(item);
        }
    }
    const noEntendidas = existe(db, 'ai_desconocida') ? db.prepare(`SELECT text, COUNT(*) veces, MAX(created) ultima,
            MAX(intencion) intencion, MAX(respondio) respondio FROM ai_desconocida WHERE created>=? AND (? IS NULL OR profile=?)
            GROUP BY lower(text) ORDER BY ultima DESC LIMIT 100`).all(desde,perfil,perfil) : [];

    const total = mal.length + otros.length + noEntendidas.length;
    const ahora = now(), sello = hora(ahora);
    const archivo = `asistente-${sello.replace(' ', '-').replace(':', '')}.md`;
    const consulta = item => [
        `- **${hora(item.created)}** · ${item.profile} · respondió: ${item.proveedor}`,
        `  - Pregunta: ${corto(item.pregunta) || '(sin pregunta guardada)'}`,
        `  - Respuesta: ${corto(item.text)}`,
        ...(item.esperaba ? [`  - Esperabas: ${corto(item.esperaba)}`] : []),
    ].join('\n');
    const seccion = (titulo, lista, pintar) => [`## ${titulo} (${lista.length})`, '', lista.length ? lista.map(pintar).join('\n') : 'Nada en este periodo.', ''];
    const texto = [
        `# Revisión del asistente · ${sello}`,
        '',
        `Consultas de los últimos ${dias} días. Es privado: revísalo y borra lo que no quieras compartir antes de pedirle a Claude que lo lea. Los montos van tapados como [monto].`,
        '',
        ...seccion('Marcadas con 👎', mal, consulta),
        ...seccion('Respondidas por otro modelo', otros, consulta),
        ...seccion('No entendidas por Casita', noEntendidas, f =>
            `- «${corto(f.text, 200)}» · ${f.veces} ${f.veces === 1 ? 'vez' : 'veces'} · última ${hora(f.ultima)}`
            + (f.intencion ? ` · parecía: ${f.intencion}` : '') + (f.respondio ? ` · respondió: ${f.respondio}` : '')),
    ].join('\n');
    return { texto, total, archivo, marcadas:mal.length, otroModelo:otros.length, noEntendidas:noEntendidas.length };
}

export function prepararRevision({ db, dir = DIR_REVISIONES, now = Date.now, dias = DIAS }) {
    const {texto,archivo,...cuentas} = resumenRevision({db,now,dias});
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, archivo), texto, 'utf8');
    return { archivo: `revisiones/${archivo}`, ...cuentas };
}
