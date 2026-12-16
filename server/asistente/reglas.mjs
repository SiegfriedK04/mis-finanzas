import { ruido } from './motor.mjs';
import { localPrioritaria } from './entender.mjs';
import { round2 } from '../dinero.mjs';
import { panamaToday } from '../fechas.mjs';
import { expenseIntent, readExpenses } from '../ai-gastos.mjs';
const cleanText = value => String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();

export function crearReglas({ store, motor, motorActivo, entertainment, activo, chatJson, model }) {
    // La categoría que se usó la última vez para algo con la misma descripción.
    function remember(description) {
        const row = store.db.prepare(`SELECT category_id FROM expense WHERE status='confirmed' AND lower(trim(vendor))=lower(trim(?)) ORDER BY date DESC, id DESC LIMIT 1`).get(String(description || ''));
        return row?.category_id ?? null;
    }

    // direct: guarda al instante con Deshacer (preferencia del perfil, y Siri). Si no, propone una tarjeta editable para confirmar.
    async function saveDictated({ text, today, month, personId, direct = false }) {
        const { items, via } = await readExpenses({ text, today, categories: store.categories(), chatJson:activo() ? chatJson : null, remember });
        if (!items.length) return { answer: 'No encontré montos para registrar.', evidence: [], recommendations: ['Ejemplo: compré una hamburguesa por 6.99.'], caveat: null, model: 'Acción local', month };
        const person = (personId && store.people().find(item => item.id === Number(personId))) || store.people().find(item => item.scope === 'household');
        if (!direct) {
            const total = round2(items.reduce((sum, item) => sum + item.amount, 0));
            const repeated = items.map(item => ({ item, twin: store.possibleDuplicate({ amount: item.amount, vendor: item.vendor, date: item.date }) })).filter(row => row.twin)
                .map(({ item, twin }) => `${item.vendor} se parece a «${twin.vendor}» del ${twin.date}`);
            return { answer: items.length === 1 ? `Revisa el gasto y toca Guardar. Puedes corregir lo que haga falta.` : `Revisa los ${items.length} gastos y toca Guardar. Puedes corregir o quitar lo que haga falta.`,
                evidence: [], recommendations: [], caveat: repeated.length ? `Puede estar repetido: ${repeated.join('; ')}.` : null,
                model: via === 'ia' ? `Acción local · ${model()}` : 'Acción local', month,
                action: { type: 'create_expenses', label: 'Guardar', person: person?.name || null, total,
                    items: items.map(item => ({ date: item.date, amount: item.amount, vendor: item.vendor, category_id: item.category_id, method: item.method || '' })) } };
        }
        const ids = [], repeated = [];
        store.db.exec('BEGIN');
        try {
            for (const item of items) {
                const twin = store.possibleDuplicate({ amount: item.amount, vendor: item.vendor, date: item.date });
                const id = store.addExpense({ date: item.date, amount: item.amount, vendor: item.vendor, category_id: item.category_id, person_id: person?.id,
                    method: item.method, note: 'Dictado al asistente', source: 'assistant', status: 'confirmed', source_key: null });
                ids.push(id);
                if (twin) repeated.push(`${item.vendor} se parece a «${twin.vendor}» del ${twin.date}`);
            }
            store.db.exec('COMMIT');
        } catch (error) { store.db.exec('ROLLBACK'); throw error; }
        const total = round2(items.reduce((sum, item) => sum + item.amount, 0));
        const day = date => date === today ? 'hoy' : date;
        const answer = items.length === 1
            ? `Listo, registré ${items[0].vendor} por $${items[0].amount.toFixed(2)}${person ? ` a nombre de ${person.name}` : ''}.`
            : `Listo, registré ${items.length} gastos por $${total.toFixed(2)} en total${person ? ` a nombre de ${person.name}` : ''}.`;
        return { answer, evidence: items.map(item => `${item.vendor}: $${item.amount.toFixed(2)} · ${item.category} · ${day(item.date)}${item.method ? ` · ${item.method}` : ''}`),
            recommendations: [], caveat: repeated.length ? `Revisa si está repetido: ${repeated.join('; ')}. Si lo está, toca Deshacer.` : null,
            model: via === 'ia' ? `Acción local · ${model()}` : 'Acción local', month,
            action: { type: 'undo_expenses', label: 'Deshacer', done: true, summary: `${items.length} ${items.length === 1 ? 'gasto guardado' : 'gastos guardados'} · $${total.toFixed(2)}`, ids } };
    }

    // Acciones y consultas que la app resuelve sola, sin modelo. Devuelve null si la pregunta no es una de ellas.
    async function local({ registro, question, month = panamaToday().slice(0, 7), personId = null, direct = false, profile = null, nombre = '', soloAcciones = false }) {
        const text = String(question || '').trim().slice(0, 800);
        if (!/^\d{4}-\d{2}$/.test(month)) { throw new Error('El mes debe usar el formato YYYY-MM'); }
        const perfil = store.db?.prepare('SELECT hub_profile() AS id').get().id ?? profile;
        const enGuia = motorActivo() && motor.activa(perfil);
        if (enGuia || (text && ruido(text))) {
            const propia = await motor.responder({ registro, pregunta:text, perfil, nombre, soloAcciones });
            if (propia) return { ...propia, month };
        }
        if (localPrioritaria(text)) return { ...await motor.responder({ pregunta:text, perfil, nombre }), month };
        const result = await entertainment(text, month, perfil);
        if (result) return result;
        if (text.length < 3) { throw new Error('Escribe una pregunta para el asistente'); }
        const wantsPayToday = /(marca|marcar|registra|registrar)/i.test(text) && /pagad/i.test(text) && /pagos?/i.test(text) && /hoy/i.test(text);
        if (wantsPayToday) {
            const date = panamaToday(), payments = store.recurring().filter(item => item.next_due === date && item.amount > 0);
            if (!payments.length) {
                return { answer: 'No hay pagos fijos con vencimiento para hoy.', evidence: [`Fecha revisada: ${date}`], recommendations: [], caveat: null,
                    model: 'Acción local', month };
            }
            const total = round2(payments.reduce((sum, item) => sum + item.amount, 0));
            return { answer: `Encontré ${payments.length} ${payments.length === 1 ? 'pago fijo' : 'pagos fijos'} con vencimiento hoy. Confirma la acción para registrarlos como pagados.`,
                evidence: payments.map(item => `${item.name}: $${item.amount.toFixed(2)}`), recommendations: [], caveat: null, model: 'Acción local', month,
                action: { type: 'pay_today', date, count: payments.length, total, payments: payments.map(item => ({ id: item.id, name: item.name, amount: item.amount })) } };
        }
        const normalized=cleanText(text), today=panamaToday();
        // Gastos dictados ("compré una hamburguesa, me costó 6.99"): se guardan directo, a nombre de quien habla, con Deshacer.
        const intent=expenseIntent(text);
        if (intent==='missing') return {answer:'Puedo registrar el gasto, pero necesito que indiques el monto.',evidence:[],recommendations:['Ejemplo: compré una hamburguesa por 6.99.'],caveat:'Falta el monto.',model:'Acción local',month};
        if (intent==='log') {
            const respuesta = await saveDictated({text,today,month,personId,direct});
            if (perfil && respuesta?.action) motor.aprendizaje.observar(perfil,text,'registrar_gasto',respuesta);
            return respuesta;
        }
        if (/(marca|marcar|completa|completar|termina|terminar)/.test(normalized)&&/tarea/.test(normalized)) {
            const hint=normalized.replace(/.*?(?:tarea)\s*/,'').replace(/\s*(?:como)?\s*(?:completada|terminada|lista)\s*$/,'').trim();
            const matches=store.openTasks().filter(task=>!hint||cleanText(task.title).includes(hint));
            if(matches.length===1){const task=matches[0],action={type:'complete_task',label:'Completar tarea',summary:`${task.title} · ${task.project_name}`,task_id:task.id};return {answer:`Preparé la tarea “${task.title}” para marcarla como completada.`,evidence:[`Proyecto: ${task.project_name}`],recommendations:[],caveat:null,model:'Acción local',month,action};}
            return {answer:matches.length?'Encontré varias tareas parecidas. Indica el nombre más completo para evitar marcar la incorrecta.':'No encontré una tarea pendiente con ese nombre.',evidence:matches.slice(0,5).map(task=>`${task.title} · ${task.project_name}`),recommendations:[],caveat:'No se modificó ninguna tarea.',model:'Consulta local',month};
        }
        // Los equipos (encender, apagar, temperatura, estado) los maneja el motor propio: server/asistente/hogar.mjs.
        if (motorActivo() && !enGuia) { const propia = await motor.responder({ registro, pregunta: text, perfil, nombre, soloAcciones }); if (propia) return { ...propia, month }; }
        return null;
    }

    return local;
}
