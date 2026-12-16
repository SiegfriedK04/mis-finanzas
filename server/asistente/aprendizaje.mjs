import { limpiar } from './texto.mjs';
import { randomUUID } from 'node:crypto';

const temas = {
    gastos: ['Gastos', '¿Cuánto gastamos este mes?', 'pagos'],
    pagos: ['Pagos', '¿Qué pagos vencen pronto?', 'gastos'],
    compras: ['Compras', '¿Qué falta por comprar?', 'tareas'],
    tareas: ['Tareas', '¿Qué tareas tengo pendientes?', 'agenda'],
    agenda: ['Agenda', '¿Qué hay en la agenda hoy?', 'tareas'],
    red: ['Internet', '¿Cómo está internet?', 'servidor'],
    servidor: ['Servidor', '¿Cómo está el servidor?', 'red'],
};

export function sugerencias(intent, frase, segunda, nombres={}, consultas={}) {
    const choices = [...new Set([intent, segunda || temas[intent]?.[2] || 'ayuda'])].map(id => {
        const [label, text] = temas[id] || [nombres[id], consultas[id] || 'Ayuda para '+nombres[id]];
        return { label, text, intent: id };
    });
    choices.push({ label: 'Otra cosa', text: 'Otra cosa: ' + frase, intent: 'otra' });
    return { answer: '¿Quisiste decir…?', choices, quisiste: true };
}

// Una edición para frases cortas, dos para las largas. No confundir cantidades o negaciones.
function cercana(a, b) {
    const limite = a.length >= 20 ? 2 : 1;
    if (a.length < 6 || Math.abs(a.length - b.length) > limite ||
        a.replace(/\D/g, '') !== b.replace(/\D/g, '') || /\bno\b/.test(a) !== /\bno\b/.test(b)) return false;
    let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const anterior = fila;
        fila = [i];
        for (let j = 1; j <= b.length; j++)
            fila[j] = Math.min(fila[j-1]+1, anterior[j]+1, anterior[j-1]+Number(a[i-1] !== b[j-1]));
        if (Math.min(...fila) > limite) return false;
    }
    return fila[b.length] <= limite;
}

export function crearAprendizaje(db, now) {
    let vocabulario;
    db.exec(`CREATE TABLE IF NOT EXISTS ai_ejemplo(id INTEGER PRIMARY KEY, profile TEXT NOT NULL, frase TEXT NOT NULL,
        intent TEXT NOT NULL, origen TEXT NOT NULL CHECK(origen IN ('eleccion','accion','guiada')), creado INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS ai_ejemplo_perfil ON ai_ejemplo(profile,frase);
        CREATE TABLE IF NOT EXISTS ai_plantilla(id INTEGER PRIMARY KEY,profile TEXT,frase TEXT,intent TEXT,
            orden TEXT,desde INTEGER,UNIQUE(profile,frase));
        CREATE TABLE IF NOT EXISTS ai_seguimiento(id TEXT PRIMARY KEY, profile TEXT, frase TEXT, intent TEXT,
            tipo TEXT, creado INTEGER, deshecha INTEGER, confirmada INTEGER, gastos TEXT);`);
    function aprender(profile, frase, intent, origen, orden=null) {
        const texto = limpiar(frase);
        if (!texto || texto.length > 800) return;
        // La plantilla queda pendiente hasta «desde», incluso si se reinicia la app.
        if (origen==='ia') {
            db.prepare('INSERT OR REPLACE INTO ai_plantilla(profile,frase,intent,orden,desde) VALUES(?,?,?,?,?)')
                .run(profile,texto,intent,JSON.stringify(orden),now()+120000);
            return;
        }
        db.prepare('DELETE FROM ai_ejemplo WHERE profile=? AND frase=? AND origen=?').run(profile, texto, origen);
        db.prepare('INSERT INTO ai_ejemplo(profile,frase,intent,origen,creado) VALUES(?,?,?,?,?)')
            .run(profile, texto, intent, origen, now());
    }
    function elegir(profile, { frase, intent }) {
        if (intent === 'otra' || intent === 'otra_cosa') return;
        if (typeof frase !== 'string' || frase.length>800 || !limpiar(frase) ||
            (!Object.hasOwn(temas,intent) && !vocabulario?.admitir(profile,frase,intent))) throw Error('Elección no válida');
        vocabulario?.proponer(profile,frase,'quisiste',intent);
        if (Object.hasOwn(temas,intent)) aprender(profile, frase, intent, 'eleccion');
    }
    function consolidar() {
        for (const r of db.prepare('SELECT * FROM ai_seguimiento WHERE confirmada=1 AND deshecha IS NULL AND creado<=?').all(now()-30000)) {
            aprender(r.profile, r.frase, r.intent, 'accion');
            db.prepare('DELETE FROM ai_seguimiento WHERE id=?').run(r.id);
        }
        db.prepare('DELETE FROM ai_seguimiento WHERE creado<? OR (confirmada=0 AND creado<?)').run(now()-90*864e5,now()-864e5);
    }
    function plantilla(profile,frase) {
        const fila=db.prepare('SELECT * FROM ai_plantilla WHERE profile=? AND frase=? AND desde<=?').get(profile,limpiar(frase),now());
        return fila && JSON.parse(fila.orden);
    }
    function olvidarIA(profile,frase) {
        db.prepare('DELETE FROM ai_plantilla WHERE profile=? AND frase=?').run(profile,limpiar(frase));
    }
    function buscar(profile, frase) {
        const ia=plantilla(profile,frase);
        if (ia) return ia.intencion;
        consolidar();
        const t = limpiar(frase);
        const exacta = db.prepare('SELECT intent FROM ai_ejemplo WHERE profile=? AND frase=? ORDER BY id DESC LIMIT 1').get(profile,t);
        if (exacta) return exacta.intent;
        if (t.length > 160 || t.length < 6) return null;
        return db.prepare(`SELECT frase,intent FROM ai_ejemplo WHERE profile=? AND (origen='eleccion' OR (origen='guiada' AND intent='viaje'))
            AND length(frase) BETWEEN ? AND ? ORDER BY id DESC LIMIT 250`).all(profile,t.length-2,t.length+2)
            .find(e => cercana(t,e.frase))?.intent;
    }
    function programar() {
        setTimeout(() => { if (db.isOpen) consolidar(); }, 30001).unref();
    }
    function observar(profile, frase, intent, respuesta) {
        const a = respuesta.action;
        if (!respuesta.hecho && !a) return;
        const id = randomUUID(), hecha = !!(respuesta.hecho || a?.done);
        db.prepare('INSERT INTO ai_seguimiento(id,profile,frase,intent,tipo,creado,confirmada,gastos) VALUES(?,?,?,?,?,?,?,?)')
            .run(id, profile, frase, intent, a?.type || '', now(), Number(hecha), a?.type === 'undo_expenses' ? JSON.stringify(a.ids) : null);
        if (a) a.seguimiento = id;
        if (hecha) programar();
    }
    function ejecutada(profile, accion, ids) {
        // Al confirmar gastos editables la web arma una tarjeta nueva para deshacerlos.
        if (accion.type === 'undo_expenses' && ids?.length) {
            db.prepare("UPDATE ai_seguimiento SET deshecha=? WHERE profile=? AND gastos=? AND creado>? AND confirmada=1")
                .run(now(),profile,JSON.stringify(ids),now()-30000);
            return;
        }
        if (!accion.seguimiento) return;
        const args = [accion.seguimiento, profile, accion.type];
        const r = db.prepare('SELECT * FROM ai_seguimiento WHERE id=? AND profile=? AND tipo=?').get(...args);
        if (!r) return;
        if (!r.confirmada) {
            db.prepare('UPDATE ai_seguimiento SET confirmada=1, creado=?, gastos=? WHERE id=?').run(now(),ids ? JSON.stringify(ids) : null,r.id);
            programar();
        } else if (['devices_undo','event_delete','reminder_delete','undo_expenses'].includes(r.tipo) && now()-r.creado < 30000)
            db.prepare('UPDATE ai_seguimiento SET deshecha=? WHERE id=?').run(now(),r.id);
    }
    function panel(profile, dias) {
        consolidar();
        return leerPanel(db,now,profile,dias);
    }
    const quitar = (profile,texto) => db.prepare('DELETE FROM ai_desconocida WHERE profile=? AND lower(text)=lower(?)').run(profile,texto);
    consolidar();
    return { conectar:v=>{vocabulario=v;}, aprender, plantilla, olvidarIA, elegir, buscar, observar, ejecutada, panel, quitar };
}

// La herramienta de consola abre SQLite en modo de solo lectura.
export function leerPanel(db,now,profile,dias) {
    const desde = now()-864e5*Math.max(1,Math.min(365,Number(dias)||30));
    const porProveedor = { motor: 0, local: 0, cli: 0, fast: 0 };
    const filas = sql => db.prepare(sql).all(profile,desde);
    for (const r of filas(`SELECT CASE WHEN provider='Casita · al instante' THEN 'motor' ELSE route END clave, count(*) n
        FROM ai_call WHERE profile=? AND stamp>=? AND task='chat' AND ok=1 GROUP BY clave`))
        porProveedor[Object.hasOwn(porProveedor,r.clave) ? r.clave : 'local'] += r.n;
    const total = Object.values(porProveedor).reduce((a,b)=>a+b,0), motor = porProveedor.motor;
    return { total, motor, porcentajeMotor: total ? Math.round(100*motor/total) : 0, porProveedor,
        noEntendidas: filas('SELECT text texto,count(*) veces,max(created) ultima FROM ai_desconocida WHERE profile=? AND created>=? GROUP BY lower(text) ORDER BY ultima DESC'),
        malas: filas(`SELECT f.pregunta,m.text respuesta,f.esperaba,f.fecha FROM ai_feedback f JOIN ai_message m ON m.id=f.messageId AND m.profile=f.profile
            WHERE f.profile=? AND f.fecha>=? AND f.valor='mal' ORDER BY f.fecha DESC`),
        deshechas: filas('SELECT frase texto,deshecha fecha FROM ai_seguimiento WHERE profile=? AND deshecha>=? ORDER BY fecha DESC'),
        respondioOtro: filas('SELECT text texto,respondio,created fecha FROM ai_desconocida WHERE profile=? AND created>=? AND respondio IS NOT NULL ORDER BY fecha DESC'),
        ejemplos: db.prepare('SELECT count(*) n FROM ai_ejemplo WHERE profile=?').get(profile).n };
}
