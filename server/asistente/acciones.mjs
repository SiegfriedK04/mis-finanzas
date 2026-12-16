import { randomUUID } from 'node:crypto';
import { limpiar, dinero } from './texto.mjs';

// Catálogo de acciones que el chat puede ejecutar al confirmar o deshacer.
// Cada tipo valida lo que llega del navegador (nunca se confía en él) y usa las mismas funciones que la app.
// /api/assistant/actions/confirm pregunta primero aquí; los tipos antiguos siguen en server/api.mjs.
export function crearAcciones({ store, fuentes = {} }) {
    const tipos = {
        plan_crear(accion,{perfil}) { return fuentes.conversacion.ejecutar(accion,perfil); },
        tarea_crear(accion,{perfil}) { return fuentes.tareas.crear(accion,perfil); },
        tarea_deshacer(accion,{perfil}) { return fuentes.tareas.deshacer(accion,perfil); },
        viaje_crear(accion, { perfil }) {
            return fuentes.conversacion.ejecutar(accion,perfil);
        },
        // Gastos: corregir el monto o quitarlo, siempre confirmado por la persona en el chat.
        async expense_update(accion) {
            const amount = Math.round(Number(accion.amount) * 100) / 100;
            if (!Number.isFinite(amount) || amount <= 0 || amount > 1e6) throw new Error('El monto no es válido');
            if (!store.getExpense(Number(accion.id))) throw new Error('Ese gasto ya no existe');
            store.updateExpense(Number(accion.id), { amount });
            return { ok: true, message: 'Listo, corregí el monto.' };
        },
        async expense_delete(accion) {
            const e = store.getExpense(Number(accion.id));
            if (!e) throw new Error('Ese gasto ya no existe');
            if (accion.amount != null && Math.abs(e.amount - Number(accion.amount)) > 0.005) throw new Error('Ese gasto cambió; vuelve a pedirlo');
            store.deleteExpense(e.id);
            return { ok: true, message: 'Listo, quité el gasto.' };
        },
        // Agenda: quitar (también es el «Deshacer» de un evento recién creado) y mover, siempre del perfil que pide.
        async event_delete(accion) {
            const r = store.deleteCalendarEvent(Number(accion.id));
            if (!r?.changes) throw new Error('Ese evento ya no existe');
            return { ok: true, message: 'Listo, lo quité de la agenda.' };
        },
        async event_update(accion) {
            const actual = store.agenda({ from: '0000-01-01', to: '9999-12-31' }).find(e => e.type === 'event' && Number(e.id) === Number(accion.id));
            if (!actual) throw new Error('Ese evento ya no existe');
            store.saveCalendarEvent({ id: actual.id, title: actual.title, description: actual.description, color: actual.color, date: String(accion.date || ''), time: accion.time || null });
            return { ok: true, message: 'Listo, lo moví.' };
        },
        async reminder_delete(accion, { perfil }) {
            fuentes.agenda().borrarRecordatorio(accion.id, perfil);
            return { ok: true, message: 'Listo, lo quité.' };
        },
        // Deshacer órdenes a equipos: vuelve cada uno a su estado anterior, en orden inverso.
        async devices_undo(accion) {
            if (!fuentes.devices) throw new Error('Los equipos no están disponibles');
            const pasos = (Array.isArray(accion.steps) ? accion.steps : []).slice(0, 10);
            if (!pasos.length) throw new Error('No hay nada que deshacer');
            const permitidas = new Set(['power', 'power_on', 'power_off', 'temperature', 'mode', 'fan', 'volume_up', 'volume_down', 'mute']);
            for (const p of pasos) {
                if (!permitidas.has(p?.device_action)) throw new Error('Esa acción no se puede deshacer desde aquí');
                const resultado = await fuentes.devices.act({ entity_id: String(p.entity_id || ''), action: p.device_action, value: p.value ?? null, confirmed: true });
                if (resultado?.ok === false) throw Object.assign(new Error(resultado.detalle || resultado.detail || 'El equipo no confirmó la orden.'), { falloEquipo:true });
            }
            return { ok: true, message: 'Listo, lo dejé como estaba.' };
        },
    };
    db();
    function db() {
        store.db.exec('CREATE TABLE IF NOT EXISTS ai_accion (id INTEGER PRIMARY KEY, profile TEXT, tipo TEXT NOT NULL, ok INTEGER NOT NULL, created INTEGER NOT NULL)');
    }
    // Auditoría sin contenido: quién, qué tipo y si salió bien. Se guardan las últimas 2000.
    function registrar(perfil, tipo, ok) {
        try {
            store.db.prepare('INSERT INTO ai_accion(profile,tipo,ok,created) VALUES(?,?,?,?)').run(perfil || null, String(tipo).slice(0, 40), ok ? 1 : 0, Date.now());
            store.db.prepare('DELETE FROM ai_accion WHERE id <= (SELECT MAX(id)-2000 FROM ai_accion)').run();
        } catch { /* la auditoría nunca bloquea la acción */ }
    }
    async function ejecutar(accion, { perfil } = {}) {
        const tipo = tipos[accion?.type];
        if (!tipo) return null;
        try { const r = await tipo(accion, { perfil }); fuentes.aprendizaje?.ejecutada(perfil,accion); registrar(perfil, accion.type, true); return r; }
        catch (error) { registrar(perfil, accion.type, false); throw error; }
    }
    return { ejecutar, registrar, tipos: () => Object.keys(tipos) };
}

// Solo se confirma lo propuesto por el servidor, una vez y en el mismo perfil.
export function crearTareas(store,now) {
    const pendientes = new Map(), ultimas = new Map();
    const clave = nombre=>limpiar(nombre).replace(/^(el|la|los|las) /,'');
    const validar = (mapa,perfil,id)=>{
        const r = mapa.get(perfil);
        if (!r || r.id!==id || now()-r.fecha>=1800000) throw Error('La acción ya no está disponible.');
        return r;
    };
    function proponer(texto,perfil) {
        if (/^deshacer (?:la )?(?:ultima )?tarea$/.test(limpiar(texto))) {
            const r = ultimas.get(perfil);
            if (!r || now()-r.fecha>=1800000) return {answer:'No hay una tarea reciente para deshacer.'};
            return {answer:'¿Quito la tarea «'+r.tarea.title+'»?',action:r.action};
        }
        if (/^(crea|agrega|anade) (una |la )?tarea$/.test(limpiar(texto)))
            return {answer:'Dime la tarea y el proyecto, por ejemplo «agrega comprar pintura al proyecto del cuarto».'};
        const orden = texto.match(/^(?:agrega|añade|crea|agregar|crear)\s+((?:una |la )?tarea\b\s*:?\s*)?(.+?)\s*[.!?]*$/i);
        if (!orden || !orden[1] && /^crea(r)? /i.test(texto)) return null;
        const partes = orden[2].split(/\s+(?:al|a un|en el|en|para el|para)\s+proyecto\s+(?:del |de la |de )?/i);
        if (!orden[1] && partes.length===1) return null;
        const title = partes[0].trim(), nombre = partes[1]?.trim();
        if (!title || title.length>140 || nombre?.length>100) return {answer:'Usa hasta 140 caracteres para la tarea y 100 para el proyecto.'};
        const proyectos = store.projects();
        const exactos = proyectos.filter(p=>nombre && clave(p.name)===clave(nombre));
        const opciones = exactos.length ? exactos : proyectos.filter(p=>!nombre || clave(p.name).includes(clave(nombre)));
        if (opciones.length>1 || !nombre && !opciones.length)
            return {answer:'¿En qué proyecto? Puedes decir «crea una tarea '+title+' en el proyecto del cuarto».',
                choices:opciones.map(p=>({label:p.name,text:'Crea una tarea '+title+' en el proyecto '+p.name}))};
        const proyecto = opciones[0], id = randomUUID();
        if (!proyecto) {
            pendientes.set(perfil,{id,title,nombre,fecha:now(),espera:true});
            return {answer:'No encontré «'+nombre+'». ¿Quieres crearlo con la tarea? Escribe «meta de $100» con el monto que prefieras o cancela.',
                choices:[{label:'Crear con meta de $100',text:'Meta de $100'},{label:'Cancelar',text:'Cancelar tarea'}]};
        }
        return propuesta(perfil,{id,title,nombre:proyecto.name,proyecto:proyecto.id});
    }
    function propuesta(perfil,r) {
        pendientes.set(perfil,{...r,fecha:now()});
        const summary = '«'+r.title+'» en '+r.nombre+(r.meta?' (nuevo proyecto con meta de '+dinero(r.meta)+')':'');
        return {answer:'¿Confirmas la tarea compartida '+summary+'?',action:{type:'tarea_crear',id:r.id,label:r.meta?'Crear proyecto y tarea':'Crear tarea',summary}};
    }
    function esperaMeta(perfil) {
        const r=pendientes.get(perfil);
        return !!r?.espera && now()-r.fecha<1800000;
    }
    function responder(texto,perfil) {
        const r = pendientes.get(perfil);
        if (limpiar(texto)==='cancelar tarea' || r?.espera && limpiar(texto)==='cancelar') {
            pendientes.delete(perfil);
            return {answer:'Cancelé la tarea.'};
        }
        const monto = texto.match(/^meta (?:de )?\$?(\d+(?:[.,]\d{1,2})?)$/i);
        if (r?.espera && monto && now()-r.fecha<1800000) {
            const meta = Number(monto[1].replace(',','.'));
            if (!(meta>0 && meta<=1e6)) return {answer:'Indica una meta positiva de hasta un millón.'};
            return propuesta(perfil,{...r,espera:false,meta});
        }
        return proponer(texto,perfil);
    }
    function crear(a,perfil) {
        const r = validar(pendientes,perfil,a.id);
        if (r.espera || (r.proyecto ? store.getProject(r.proyecto)?.name!==r.nombre :
            store.projects().some(p=>clave(p.name)===clave(r.nombre)))) throw Error('Revisa el proyecto y vuelve a intentarlo.');
        const {db} = store;
        db.exec('SAVEPOINT tarea_chat');
        try {
            const project_id = r.proyecto || store.saveProject({name:r.nombre,target_amount:r.meta});
            const id = store.saveTask({project_id,title:r.title});
            const tarea = db.prepare('SELECT * FROM project_task WHERE id=?').get(id);
            const action = {type:'tarea_deshacer',id:randomUUID(),done:true,label:'Deshacer',summary:r.title};
            db.exec('RELEASE tarea_chat');
            pendientes.delete(perfil);
            ultimas.set(perfil,{tarea,action,id:action.id,fecha:now(),seguimiento:a.seguimiento});
            return {ok:true,message:'Guardé la tarea en '+r.nombre+'. Para quitarla, di «deshacer tarea».',action};
        } catch(e) { db.exec('ROLLBACK TO tarea_chat; RELEASE tarea_chat'); throw e; }
    }
    function deshacer(a,perfil) {
        const r = validar(ultimas,perfil,a.id);
        const actual = store.db.prepare('SELECT * FROM project_task WHERE id=? AND private_for IS NULL').get(r.tarea.id);
        if (JSON.stringify(actual)!==JSON.stringify(r.tarea) || !store.deleteTask(r.tarea.id).changes)
            throw Error('La tarea cambió o ya no existe.');
        ultimas.delete(perfil);
        if (r.seguimiento) store.db.prepare("UPDATE ai_seguimiento SET deshecha=? WHERE id=? AND profile=? AND tipo='tarea_crear'").run(now(),r.seguimiento,perfil);
        return {ok:true,message:'Quité la tarea. Conservé el proyecto.'};
    }
    return { responder, crear, deshacer, esperaMeta };
}
