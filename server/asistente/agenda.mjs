// Agenda y recordatorios en el motor propio.
// · «Agrega en el calendario la salida del domingo a las 7 a. m.» → crea el evento directo y ofrece «Deshacer».
// · «Cambia la cena al sábado», «borra la salida del domingo» → se confirma con un botón.
// · «Recuérdame mañana a las 8 llamar al banco», «pon una alarma a las 6» → aviso al teléfono (y a la Echo si es alarma).
// · «Recuérdame conectar la otra Alexa cuando lleguemos a casa» → se envía cuando el Atajo del iPhone avisa la llegada.
import { normalizar } from './normalizar.mjs';
import { cuando, hora, lista, limpiar } from './texto.mjs';

const respuesta = (answer, evidence = [], extra = {}) => ({ answer: pulir(answer), evidence, recommendations: [], caveat: null, ...extra });
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NUMEROS = { una: 1, un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, media: 30 };
const n = v => NUMEROS[v] ?? Number(v);
const sumarDias = (fecha, dias) => { const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
const NOCTURNO = /\b(cena|cenar|fiesta|noche|cine|bar|discoteca|concierto|serie|pelicula)\b/;
const mayuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
// Hora de Panamá (UTC−5, sin horario de verano) ⇄ milisegundos.
const aMs = (fecha, hhmm) => Date.parse(`${fecha}T${hhmm}:00-05:00`);
const panama = ms => new Date(ms - 5 * 3600000).toISOString();

// Busca fecha y hora en el texto (ya limpio). Devuelve { fecha, hora, sinMarca, fragmentos } — fragmentos para quitarlos del título.
export function fechaHora(texto, { hoy, ahora = Date.now() }) {
    texto = normalizar(texto).texto.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
    const fragmentos = [];
    let fecha = null, hh = null, mm = 0, marca = null, enMs = null;
    const usar = (re, f) => { const m = texto.match(re); if (m) { fragmentos.push(m[0]); f(m); } return !!m; };
    // «en 20 minutos», «en una hora», «en media hora», «dentro de 2 horas»
    usar(/\b(?:en|dentro de) (\d{1,3}|una|un|dos|tres|cuatro|cinco|diez|quince|veinte|treinta|media) (minutos?|horas?)\b/, m => {
        enMs = m[1] === 'media' ? 30 * 60000 : n(m[1]) * (m[2].startsWith('hora') ? 3600000 : 60000);
    });
    if (enMs) { const t = panama(ahora + enMs); return { fecha: t.slice(0, 10), hora: t.slice(11, 16), fragmentos, exacto: true }; }
    if (!usar(/\bpasado manana\b/, () => { fecha = sumarDias(hoy, 2); }))
        if (!usar(/\b(?:para |de )?manana\b(?! (?:en la|por la) )(?!$)|\b(?:para |de )?manana$/, () => { fecha = sumarDias(hoy, 1); }))
            usar(/\b(?:para |de )?hoy\b/, () => { fecha = hoy; });
    if (!fecha) usar(/\b(?:el |este |del |para el |proximo |el proximo )?(domingo|lunes|martes|miercoles|jueves|viernes|sabado)( que viene| proximo)?\b/, m => {
        const dia = DIAS.indexOf(m[1]), actual = new Date(hoy + 'T12:00:00Z').getUTCDay();
        let dif = (dia - actual + 7) % 7; if (dif === 0) dif = 7;
        fecha = sumarDias(hoy, dif);
    });
    if (!fecha) usar(/\b(?:el |para el |del )?(\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/, m => {
        const mes = MESES.indexOf(m[2]) + 1, y = Number(hoy.slice(0, 4));
        let f = `${y}-${String(mes).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
        if (f < hoy) f = `${y + 1}${f.slice(4)}`;
        fecha = f;
    });
    usar(/\b(?:a las|a la|para las|tipo|como a las) (\d{1,2}|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)(?:[:.](\d{2})| y (media|cuarto))?(?: ?(a\.? ?m\.?|p\.? ?m\.?|de la manana|de la tarde|de la noche|de la madrugada|del mediodia))?(?=\s|$|,)/, m => {
        hh = n(m[1]); mm = m[2] ? Number(m[2]) : m[3] === 'media' ? 30 : m[3] === 'cuarto' ? 15 : 0;
        const s = (m[4] || '').replace(/[\s.]/g, '');
        marca = /^am$|manana|madrugada/.test(s) ? 'am' : /^pm$|tarde|noche/.test(s) ? 'pm' : /mediodia/.test(s) ? 'pm' : null;
    });
    if (hh == null) usar(/\bal mediodia\b/, () => { hh = 12; marca = 'pm'; });
    if (hh != null) {
        if (marca === 'pm' && hh < 12) hh += 12;
        if (marca === 'am' && hh === 12) hh = 0;
    }
    return { fecha, hh, mm, marca, fragmentos };
}

// Decide la hora final. Sin «a. m./p. m.»: para hoy, la próxima vez que llegue esa hora; otro día, 1–6 es de la tarde.
function resolver(fh, { hoy, ahora, alarma = false }) {
    let { fecha, hh, mm, marca } = fh;
    if (fh.exacto) return { fecha: fh.fecha, hora: fh.hora };
    if (hh == null) return { fecha, hora: null };
    const hhmm = h => `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    if (!marca && hh <= 12) {
        if (!fecha || fecha === hoy) {
            const opciones = hh === 12 ? [12] : alarma ? [hh] : [hh, hh + 12];   // una alarma «a las 6» es de la mañana
            for (const dia of [hoy, sumarDias(hoy, 1)]) {
                const h = opciones.find(h => aMs(dia, hhmm(h)) > ahora + 60000);
                if (h != null && (!fecha || dia === hoy)) return { fecha: dia, hora: hhmm(h) };
            }
            return { fecha: sumarDias(hoy, 1), hora: hhmm(hh) };
        }
        if (!alarma && (hh >= 1 && hh <= 6 || (hh >= 7 && hh <= 11 && fh.nocturno))) hh += 12;   // «la cena a las 8» es de noche
    }
    if (!fecha) fecha = aMs(hoy, hhmm(hh)) > ahora ? hoy : sumarDias(hoy, 1);
    return { fecha, hora: hhmm(hh) };
}

// Quita del texto el verbo, la fecha y la hora para dejar el título: «la salida del domingo a las 7» → «Salida».
function titulo(original, quitar) {
    let t = limpiar(original);
    for (const f of quitar) t = t.replace(f, ' ');
    t = t.replace(/^(?:agrega(?:me)?|anade|anota(?:me)?|apunta|crea|pon(?:me)?|programa|agenda|guarda)\s+/, '')
        .replace(/\b(?:en|a|al) (?:el |la |mi |nuestro |nuestra )?(?:calendario|agenda)\b/, ' ')
        .replace(/^\s*(?:un |una )?(?:evento|cita|recordatorio)(?: de| para| que)?\s+/, ' ')
        .replace(/\s+(?:de|del|para|el|a las)\s*$/, '').replace(/\s+/g, ' ').trim()
        .replace(/^(?:la|el|los|las|una|un|mi|nuestra|nuestro)\s+/, '').replace(/\s+(?:de|del|para|el|la)$/, '').trim();
    // Recupera mayúsculas y acentos del original para las palabras que quedaron.
    const palabras = String(original).normalize('NFC').split(/\s+/);
    const mapa = new Map(palabras.map(p => [limpiar(p).replace(/[^a-z0-9ñ]/g, ''), p.replace(/[.,!?¿¡]+$/g, '').replace(/^[¿¡]+/, '')]));
    t = t.split(' ').map(p => mapa.get(p) || p).join(' ');
    return t ? mayuscula(t).slice(0, 140) : '';
}

const fraseCuando = (fecha, horaTxt, hoy) => `${cuando(fecha, hoy)}${horaTxt ? ' a las ' + hora(horaTxt) : ''}`.replace('a las 1 ', 'a la 1 ').replace('a las 1:', 'a la 1:');
// «de el sábado» → «del sábado»; y sin punto doble tras «a. m.».
const pulir = t => t.replace(/\bde el\b/g, 'del').replace(/\ba el\b/g, 'al').replace(/\.\.$/, '.');

export function crearAgenda({ store, fuentes }) {
    store.db.exec(`CREATE TABLE IF NOT EXISTS ai_recordatorio (id INTEGER PRIMARY KEY, profile TEXT NOT NULL, texto TEXT NOT NULL,
        at INTEGER, llegada INTEGER NOT NULL DEFAULT 0, alarma INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, sent INTEGER)`);
    const ahoraDe = () => (fuentes.ahora ? fuentes.ahora() : Date.now());

    function eventos(hoy) {
        try { return store.agenda({ from: hoy, to: sumarDias(hoy, 60) }).filter(e => e.type === 'event'); } catch { return []; }
    }
    // «la salida del domingo», «la cena» → el evento que mejor encaja (por palabras del título y, si se dijo, la fecha).
    function buscarEvento(texto, hoy) {
        const fh = fechaHora(texto, { hoy });
        const palabras = limpiar(titulo(texto.replace(/^(borra|elimina|quita|cancela|cambia|mueve|pasa|corre)\s+/i, ''), fh.fragmentos.map(f => new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))))).split(' ').filter(p => p.length > 2);
        const todos = eventos(hoy);
        const puntaje = e => palabras.filter(p => limpiar(e.title).includes(p)).length + (fh.fecha && e.date === fh.fecha ? 1 : 0);
        const mejores = todos.map(e => [e, puntaje(e)]).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1]);
        if (!mejores.length) return { ninguno: true };
        const top = mejores.filter(([, p]) => p === mejores[0][1]).map(([e]) => e);
        return top.length === 1 ? { evento: top[0] } : { varios: top };
    }

    return {
        crear_evento({ pregunta, texto, hoy }) {
            const fh = { ...fechaHora(texto, { hoy, ahora: ahoraDe() }), nocturno: NOCTURNO.test(texto) };
            const { fecha, hora: hh } = resolver(fh, { hoy, ahora: ahoraDe() });
            const t = titulo(normalizar(pregunta).texto, fh.fragmentos.map(f => new RegExp(`\\b${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)));
            if (!t) return respuesta('¿Qué evento agrego? Dime el nombre, el día y, si quieres, la hora.');
            if (!fecha) return respuesta(`¿Para qué día agrego «${t}»?`, [], { choices: ['hoy', 'mañana', 'el sábado', 'el domingo'].map(d => ({ label: mayuscula(d), text: `Agrega ${t} ${d}${hh ? ' a las ' + hh : ''}` })) });
            const id = store.saveCalendarEvent({ title: t, date: fecha, time: hh });
            return respuesta(`Listo: agregué «${t}» ${fraseCuando(fecha, hh, hoy)}.`, [`${fecha}${hh ? ' ' + hh : ''}`], {
                hecho: true, action: { type: 'event_delete', done: true, doneLabel: 'Agregado a la agenda', label: 'Deshacer', summary: `${t} · ${fraseCuando(fecha, hh, hoy)}`, id } });
        },

        cambiar_evento({ texto, hoy }) {
            const borrar = /^(borra|elimina|quita|cancela)\b/.test(texto);
            // «cambia la cena al sábado a las 8»: lo que va después de «a/al/para» es lo nuevo
            const corte = borrar ? null : texto.match(/^(.*?)\s+(?:al|a las|para el|para las|a la|para)\s+(.*)$/);
            const b = buscarEvento(borrar ? texto : (corte?.[1] || texto), hoy);
            if (b.ninguno) return respuesta('No encontré ese evento en la agenda de los próximos 60 días.');
            if (b.varios) return respuesta(`Hay ${b.varios.length} eventos que encajan: ${lista(b.varios.slice(0, 4).map(e => `«${e.title}» ${cuando(e.date, hoy)}`))}. ¿Cuál?`, [],
                { choices: b.varios.slice(0, 4).map(e => ({ label: `${e.title} · ${cuando(e.date, hoy)}`, text: `${borrar ? 'Borra' : 'Cambia'} ${e.title} del ${e.date}${corte ? ' a ' + corte[2] : ''}` })) });
            const e = b.evento;
            if (borrar) return respuesta(`¿Quito «${e.title}» ${fraseCuando(e.date, e.time, hoy)}?`, [], {
                action: { type: 'event_delete', label: 'Quitar', summary: `Quitar «${e.title}» · ${fraseCuando(e.date, e.time, hoy)}`, id: e.id } });
            if (!corte) return respuesta(`¿A qué día o a qué hora muevo «${e.title}»?`);
            const nuevo = fechaHora(corte[0].replace(corte[1], ''), { hoy, ahora: ahoraDe() });
            const r = resolver({ ...nuevo, fecha: nuevo.fecha || e.date, nocturno: NOCTURNO.test(limpiar(e.title)) }, { hoy, ahora: 0 });
            const fecha = nuevo.fecha || e.date, hh = nuevo.hh != null ? r.hora : e.time;
            if (fecha === e.date && hh === e.time) return respuesta(`«${e.title}» ya está ${fraseCuando(e.date, e.time, hoy)}.`);
            return respuesta(`¿Muevo «${e.title}» de ${fraseCuando(e.date, e.time, hoy)} a ${fraseCuando(fecha, hh, hoy)}?`, [], {
                action: { type: 'event_update', label: 'Mover', summary: `«${e.title}» → ${fraseCuando(fecha, hh, hoy)}`, id: e.id, date: fecha, time: hh } });
        },

        recordatorio({ pregunta, texto, hoy, perfil }) {
            if (!perfil) return respuesta('Abre tu perfil para que el recordatorio llegue a tu teléfono.');
            const alarma = /\b(alarma|despiertame|levantame)\b/.test(texto);
            const llegada = /\b(cuando|al) (llegue|lleguemos|llegar|este|estemos|entre|entremos)( a| en)? (la )?casa\b/.test(texto);
            const fh = fechaHora(texto, { hoy, ahora: ahoraDe() });
            let cosa = limpiar(normalizar(pregunta).texto)
                .replace(/^(recuerdame|recuerdale a \w+|recordarme|avisame|no me dejes olvidar|pon(me)? (una )?alarma|programa (una )?alarma|despiertame|levantame|crea (un )?recordatorio( de| para)?|pon(me)? (un )?recordatorio( de| para)?)\s*/, '')
                .replace(/\b(cuando|al) (llegue|lleguemos|llegar|este|estemos|entre|entremos)( a| en)? (la )?casa\b/, ' ');
            for (const f of fh.fragmentos) cosa = cosa.replace(f, ' ');
            cosa = cosa.replace(/^\s*(que|de|para|a)\s+/, '').replace(/\s+/g, ' ').trim();
            const palabras = new Map(String(pregunta).normalize('NFC').split(/\s+/).map(p => [limpiar(p).replace(/[^a-z0-9ñ]/g, ''), p.replace(/[.,!?¿¡]+/g, '')]));
            cosa = mayuscula(cosa.split(' ').map(p => palabras.get(p) || p).join(' ')).slice(0, 160);
            if (!cosa && !alarma) return respuesta('¿Qué te recuerdo? Por ejemplo: «recuérdame mañana a las 8 llamar al banco».');
            if (llegada) {
                const id = Number(store.db.prepare('INSERT INTO ai_recordatorio(profile,texto,llegada,created) VALUES(?,?,1,?)').run(perfil, cosa, Date.now()).lastInsertRowid);
                return respuesta(`Listo: cuando llegues a casa te recuerdo «${cosa}».`, [], {
                    hecho: true, caveat: 'Llega cuando tu teléfono se conecta al Wi‑Fi de la casa. Elige tu teléfono una vez en Ajustes › Avisos › «Al llegar a casa».',
                    action: { type: 'reminder_delete', done: true, doneLabel: 'Recordatorio creado', label: 'Deshacer', summary: `Al llegar a casa · ${cosa}`, id } });
            }
            const { fecha, hora: hh } = resolver(fh, { hoy, ahora: ahoraDe(), alarma });
            if (!hh) return respuesta(`¿A qué hora te recuerdo «${cosa || 'la alarma'}»?`, [], { choices: ['en 30 minutos', 'en una hora', 'a las 8 de la mañana', 'a las 6 de la tarde'].map(c => ({ label: mayuscula(c), text: `${pregunta.replace(/[.!?]+$/, '')} ${c}` })) });
            const at = aMs(fecha, hh);
            const textoFinal = cosa || 'Alarma';
            const id = Number(store.db.prepare('INSERT INTO ai_recordatorio(profile,texto,at,alarma,created) VALUES(?,?,?,?,?)').run(perfil, textoFinal, at, alarma ? 1 : 0, Date.now()).lastInsertRowid);
            const que = alarma ? `puse la alarma ${fraseCuando(fecha, hh, hoy)}${cosa ? ` para «${cosa}»` : ''}` : `te recuerdo «${cosa}» ${fraseCuando(fecha, hh, hoy)}`;
            return respuesta(`Listo: ${que}.`, [`${fecha} ${hh}`], {
                hecho: true, caveat: alarma && fuentes.alexa ? 'Suena como aviso en tu teléfono y, si hay una Echo en línea, también lo dice en voz alta.' : null,
                action: { type: 'reminder_delete', done: true, doneLabel: alarma ? 'Alarma puesta' : 'Recordatorio creado', label: 'Deshacer', summary: `${fraseCuando(fecha, hh, hoy)} · ${textoFinal}`, id } });
        },

        ver_recordatorios({ texto, hoy, perfil }) {
            const filas = store.db.prepare('SELECT * FROM ai_recordatorio WHERE profile=? AND sent IS NULL ORDER BY llegada, at').all(perfil);
            const quitar = /^(quita|borra|elimina|cancela)\b/.test(texto);
            const desc = r => r.llegada ? `«${r.texto}» al llegar a casa` : `«${r.texto}» ${fraseCuando(panama(r.at).slice(0, 10), panama(r.at).slice(11, 16), hoy)}`;
            if (quitar) {
                const palabras = texto.replace(/^(quita|borra|elimina|cancela)\s+(el |la )?(recordatorio|alarma)?\s*(de |del |para )?/, '').split(' ').filter(p => p.length > 2);
                const c = filas.filter(r => palabras.length ? palabras.some(p => limpiar(r.texto).includes(p)) : true);
                if (!c.length) return respuesta('No encontré ese recordatorio.');
                if (c.length > 1) return respuesta(`¿Cuál quito? ${lista(c.slice(0, 4).map(desc))}.`, [], { choices: c.slice(0, 4).map(r => ({ label: r.texto, text: `Quita el recordatorio ${r.texto}` })) });
                store.db.prepare('DELETE FROM ai_recordatorio WHERE id=? AND profile=?').run(c[0].id, perfil);
                return respuesta(`Listo: quité ${desc(c[0])}.`);
            }
            if (!filas.length) return respuesta('No tienes recordatorios pendientes del chat.');
            return respuesta(`${filas.length === 1 ? 'Tienes un recordatorio' : `Tienes ${filas.length} recordatorios`}: ${lista(filas.slice(0, 6).map(desc))}.`, [],
                { choices: filas.slice(0, 3).map(r => ({ label: `Quitar «${r.texto}»`, text: `Quita el recordatorio ${r.texto}` })) });
        },

        // Para server/index.mjs (cada minuto) y el Atajo de llegada.
        async revisar() {
            const ahora = ahoraDe();
            const vencidos = store.db.prepare('SELECT * FROM ai_recordatorio WHERE sent IS NULL AND llegada=0 AND at <= ?').all(ahora);
            for (const r of vencidos) await enviar(r, r.alarma ? '⏰ Alarma' : 'Recordatorio');
            store.db.prepare('DELETE FROM ai_recordatorio WHERE sent IS NOT NULL AND sent < ?').run(ahora - 7 * 86400000);
            return vencidos.length;
        },
        async llegada(perfil) {
            const pendientes = store.db.prepare('SELECT * FROM ai_recordatorio WHERE sent IS NULL AND llegada=1 AND profile=?').all(perfil);
            for (const r of pendientes) await enviar(r, 'Ya en casa');
            return pendientes.length;
        },
        borrarRecordatorio(id, perfil) {
            const r = store.db.prepare('DELETE FROM ai_recordatorio WHERE id=? AND profile=? AND sent IS NULL').run(Number(id), perfil);
            if (!r.changes) throw new Error('Ese recordatorio ya se envió o no existe.');
        },
    };

    async function enviar(r, titulo_) {
        store.db.prepare('UPDATE ai_recordatorio SET sent=? WHERE id=?').run(ahoraDe(), r.id);   // primero se marca: nunca dos veces
        try { await fuentes.notifier?.notify('asistente', { title: titulo_, body: r.texto, profiles: [r.profile], tag: 'rec-' + r.id, ignoreQuiet: !!r.alarma, urgent: !!r.alarma, url: '/#asistente' }); }
        catch { /* el aviso al teléfono no bloquea la Echo */ }
        if (r.alarma && fuentes.alexa?.status?.().connected) {
            try {
                for (const e of (await fuentes.alexa.devices()).filter(d => d.online !== false && d.serial))
                    await fuentes.alexa.say(e.serial, r.texto === 'Alarma' ? 'Es hora. Tu alarma de Casita.' : `Es hora: ${r.texto}.`, true);
            } catch { /* sin Echo, queda el aviso al teléfono */ }
        }
    }
}
