import { crearPronostico } from './clima.mjs';
import { crearReporte } from './reporte.mjs';
// Habilidades del motor propio: cada una calcula los datos de su tema con código y los cuenta en frases naturales.
// Los números salen solo de los datos; el texto nunca afirma que una acción se hizo antes de confirmarla.
import { round2 } from '../dinero.mjs';
import { createMcpTools } from '../mcp-tools.mjs';
import { dinero, aprox, lista, plural, nombreMes, cuando, hora, frases, limpiar } from './texto.mjs';
import { crearConsejos } from './consejos.mjs';
import { crearHogar } from './hogar.mjs';
import vocabulario from '../../conocimiento/vocabulario/normalizar.json' with {type:'json'};
import { perfiles as perfilesCasa } from './entidades.mjs';
import { crearMusica } from './musica.mjs';
import { crearAgenda } from './agenda.mjs';
import { crearGastos } from './gastos.mjs';

const sumarDias = (dia, n) => { const [y, m, d] = dia.split('-').map(Number); return new Date(y, m - 1, d + n).toLocaleDateString('en-CA'); };
const ultimoDia = month => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
const mesAnterior = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m - 2, 1).toLocaleDateString('en-CA').slice(0, 7); };
const respuesta = (answer, evidence = [], extra = {}) => ({ answer, evidence, recommendations: [], caveat: null, ...extra });

export function crearHabilidades({ store, elegir, fuentes = {}, now }) {
    const tools = createMcpTools(store);
    const db = store.db;

    function gastado(desde, hasta, categoriaId) {
        const filtro = categoriaId === undefined ? '' : categoriaId === null ? ' AND category_id IS NULL' : ' AND category_id = ?';
        const args = categoriaId == null ? [desde, hasta] : [desde, hasta, categoriaId];
        const fila = db.prepare(`SELECT coalesce(SUM(amount),0) total, COUNT(*) n FROM expense WHERE status='confirmed' AND date BETWEEN ? AND ?${filtro}`).get(...args);
        return { total: round2(fila.total), n: fila.n };
    }
    // Gasto por categoría en un rango, de mayor a menor.
    function porCategoria(desde, hasta) {
        return db.prepare(`SELECT coalesce(c.name,'Sin categoría') name, e.category_id id, ROUND(SUM(e.amount),2) spent FROM expense e LEFT JOIN category c ON c.id=e.category_id
            WHERE e.status='confirmed' AND e.date BETWEEN ? AND ? GROUP BY e.category_id ORDER BY spent DESC`).all(desde, hasta);
    }

    // Datos del mes: total, presupuesto, comparación con el mes pasado al mismo día y proyección.
    function datosMes(mes, hoy) {
        const resumen = store.summary(mes), actual = mes === hoy.slice(0, 7);
        const dia = actual ? Number(hoy.slice(8, 10)) : ultimoDia(mes), fin = ultimoDia(mes);
        const anterior = mesAnterior(mes), diaAnterior = Math.min(dia, ultimoDia(anterior));
        const antes = gastado(`${anterior}-01`, `${anterior}-${String(diaAnterior).padStart(2, '0')}`).total;
        const categorias = porCategoria(`${mes}-01`, `${mes}-${String(dia).padStart(2, '0')}`).filter(c => c.spent > 0);
        const proyeccion = actual && dia >= 5 ? round2(resumen.total / dia * fin) : null;
        return { mes, actual, dia, fin, total: resumen.total, presupuesto: resumen.budget, anterior, antes, categorias, proyeccion };
    }

    const nombreCat = name => String(name || '').toLowerCase();

    const hab = {
        saludo({ nombre, hoy, horaPanama }) {
            const saludo = horaPanama < 12 ? 'Buenos días' : horaPanama < 19 ? 'Buenas tardes' : 'Buenas noches';
            const pagos = store.recurring().filter(p => p.next_due === hoy && p.amount > 0);
            const extra = pagos.length ? `Hoy vence ${lista(pagos.slice(0, 3).map(p => p.name))}.` : '';
            return respuesta(frases(`${saludo}${nombre ? ', ' + nombre : ''}`, extra, elegir('saludo', ['¿En qué te ayudo?', '¿Qué necesitas?', '¿Qué hacemos hoy?'])));
        },
        gracias({ nombre }) {
            return respuesta(elegir('gracias', [`Con gusto${nombre ? ', ' + nombre : ''}.`, 'Para eso estoy.', `A la orden${nombre ? ', ' + nombre : ''}.`]));
        },
        ayuda({ nombre }) {
            return respuesta(frases(`${nombre ? nombre + ', puedo' : 'Puedo'} contarte cómo van los gastos del mes o de una categoría, cuánto queda disponible y cómo cerraríamos a este ritmo`,
                'También te digo los pagos por vencer, la agenda, lo que falta en la lista de compras, las tareas pendientes y cómo están el internet y la laptop',
                'Te doy consejos para ahorrar con números reales, te explico por qué una categoría subió y analizo el presupuesto', 'Y puedo anotar gastos, agregar cosas a la lista, poner música o manejar el aire y la tele, siempre pidiéndote confirmación antes de hacer algo'),
            [], { choices: [{ label: 'Gastos del mes', text: '¿Cómo vamos con los gastos?', primary: true }, { label: 'La semana', text: '¿Cómo viene la semana?' }, { label: 'Pagos', text: '¿Qué hay que pagar?' }] });
        },

        gastos({ entidades, hoy, nombre }) {
            const d = datosMes(entidades.mes || hoy.slice(0, 7), hoy), mesTxt = nombreMes(d.mes);
            if (!d.total) return respuesta(`Todavía no hay gastos registrados en ${mesTxt}.`);
            const top = d.categorias.slice(0, 2), restoTop = lista(top.map(c => `${nombreCat(c.name)} (${dinero(c.spent)})`));
            const diff = round2(d.total - d.antes), ref = d.actual ? `${nombreMes(d.anterior)} a estas alturas` : nombreMes(d.anterior);
            const comparacion = !d.antes ? '' : Math.abs(diff) < Math.max(10, d.antes * 0.05) ? `casi igual que ${ref}` : `${dinero(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que ${ref}`;
            const conPresupuesto = d.presupuesto > 0;
            const pasado = conPresupuesto && (d.total > d.presupuesto || (d.proyeccion && d.proyeccion > d.presupuesto * 1.05));
            const apertura = entidades.preocupacion
                ? elegir('gastos-preocupado', [`Entiendo la preocupación${nombre ? ', ' + nombre : ''}, veámoslo`, `Vamos a verlo con calma${nombre ? ', ' + nombre : ''}`, `Tiene sentido revisarlo${nombre ? ', ' + nombre : ''}`])
                : '';
            const dato1 = conPresupuesto
                ? `${d.actual ? 'Llevamos' : 'En ' + mesTxt + ' gastamos'} ${dinero(d.total)} de ${dinero(d.presupuesto)}${d.actual ? ' en ' + mesTxt : ''}${comparacion ? ', ' + comparacion : ''}`
                : `${d.actual ? 'Llevamos' : 'En ' + mesTxt + ' gastamos'} ${dinero(d.total)}${d.actual ? ' en ' + mesTxt : ''}${comparacion ? ', ' + comparacion : ''}`;
            const dato2 = top.length ? elegir('gastos-top', [`Lo que más pesa ${top.length > 1 ? 'son' : 'es'} ${restoTop}`, `La mayor parte se va en ${restoTop}`]) : '';
            let cierre = '';
            if (d.total > d.presupuesto && conPresupuesto) cierre = `Ya pasamos el presupuesto por ${dinero(round2(d.total - d.presupuesto))}${top[0] ? `; si quieres, revisamos ${nombreCat(top[0].name)} primero` : ''}`;
            else if (pasado) cierre = `A este ritmo cerraríamos en ${aprox(d.proyeccion)}, por encima del presupuesto. ${elegir('gastos-sugerencia', [top[0] ? `Conviene vigilar ${nombreCat(top[0].name)} en lo que queda del mes` : 'Conviene revisar dónde recortar', 'Conviene ver cuánto podemos gastar por día para no pasarnos'])}`;
            else if (d.proyeccion && conPresupuesto) cierre = elegir('gastos-bien', [`A este ritmo cerraríamos en ${aprox(d.proyeccion)}, dentro del presupuesto`, `Vamos bien: a este ritmo cerraríamos en ${aprox(d.proyeccion)}`]);
            else if (d.proyeccion) cierre = `A este ritmo cerraríamos en ${aprox(d.proyeccion)}`;
            const evidence = [`Gastado en ${mesTxt}: ${dinero(d.total)}`, conPresupuesto && `Presupuesto: ${dinero(d.presupuesto)}`,
                d.antes && `${ref[0].toUpperCase() + ref.slice(1)}: ${dinero(d.antes)}`, d.proyeccion && `Proyección al cierre: ${dinero(d.proyeccion)}`,
                ...top.map(c => `${c.name}: ${dinero(c.spent)}`)].filter(Boolean);
            // Botones para seguir la conversación sin escribir (las preguntas que propone el cierre).
            const choices = [top[0] && { label: `Ver ${nombreCat(top[0].name)}`, text: `¿Cuánto gastamos en ${nombreCat(top[0].name)}?`, primary: pasado },
                d.actual && { label: 'Cuánto queda por día', text: '¿Cuánto me queda?' },
                d.antes && { label: `Comparar con ${nombreMes(d.anterior)}`, text: 'Compara con el mes pasado' }].filter(Boolean);
            return respuesta(frases(apertura, dato1, dato2, cierre), evidence, { choices });
        },

        gastos_categoria({ entidades, hoy }) {
            const mes = entidades.mes || hoy.slice(0, 7), mesTxt = nombreMes(mes);
            if (entidades.faltante) {
                const t = entidades.faltante;
                if (entidades.cercana) {
                    const d = datosMes(mes, hoy), c = d.categorias.find(x => x.id === entidades.cercana.id);
                    return respuesta(frases(`No tengo una categoría llamada «${t}»`, `Lo más cercano es ${nombreCat(entidades.cercana.name)}, que va en ${dinero(c?.spent || 0)} en ${mesTxt}`,
                        'Si quieres separarlo, puedes crear la categoría en Gastos'), [`${entidades.cercana.name}: ${dinero(c?.spent || 0)}`]);
                }
                const top = datosMes(mes, hoy).categorias.slice(0, 3);
                return respuesta(frases(`No tengo una categoría llamada «${t}»`, top.length ? `Las que más se usan en ${mesTxt} son ${lista(top.map(c => nombreCat(c.name)))}` : ''));
            }
            const cat = entidades.categoria, d = datosMes(mes, hoy);
            const dia = String(d.dia).padStart(2, '0');
            const actual = gastado(`${mes}-01`, `${mes}-${dia}`, cat.id);
            const diaAnt = String(Math.min(d.dia, ultimoDia(d.anterior))).padStart(2, '0');
            const antes = gastado(`${d.anterior}-01`, `${d.anterior}-${diaAnt}`, cat.id).total;
            const presupuesto = store.summary(mes).categories.find(c => c.id === cat.id)?.budget || 0;
            const nombre = nombreCat(cat.name);
            if (!actual.total) return respuesta(`En ${mesTxt} no hay gastos en ${nombre}${presupuesto ? `; tiene ${dinero(presupuesto)} presupuestados` : ''}.`);
            const dato1 = `En ${nombre} ${d.actual ? 'llevamos' : 'gastamos'} ${dinero(actual.total)} ${d.actual ? 'este mes' : 'en ' + mesTxt}, en ${plural(actual.n, 'gasto', 'gastos')}`;
            const dato2 = !presupuesto ? '' : actual.total > presupuesto ? `${d.actual ? 'Ya pasamos' : 'Nos pasamos de'} lo presupuestado (${dinero(presupuesto)}) por ${dinero(round2(actual.total - presupuesto))}`
                : `De ${dinero(presupuesto)} presupuestados ${d.actual ? 'quedan' : 'sobraron'} ${dinero(round2(presupuesto - actual.total))}`;
            const diff = round2(actual.total - antes);
            const dato3 = !antes ? '' : Math.abs(diff) < Math.max(5, antes * 0.05) ? `Va parecido a ${nombreMes(d.anterior)}` : `Son ${dinero(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que ${nombreMes(d.anterior)}${d.actual ? ' a estas alturas' : ''}`;
            return respuesta(frases(dato1, dato2, dato3), [`${cat.name} en ${mesTxt}: ${dinero(actual.total)}`, presupuesto && `Presupuesto: ${dinero(presupuesto)}`, antes && `${nombreMes(d.anterior)}: ${dinero(antes)}`].filter(Boolean));
        },

        comparar({ entidades, hoy }) {
            const d = datosMes(entidades.mes || hoy.slice(0, 7), hoy);
            if (!d.total && !d.antes) return respuesta(`No hay gastos para comparar entre ${nombreMes(d.mes)} y ${nombreMes(d.anterior)}.`);
            const dia = String(d.dia).padStart(2, '0'), diaAnt = String(Math.min(d.dia, ultimoDia(d.anterior))).padStart(2, '0');
            const antes = new Map(porCategoria(`${d.anterior}-01`, `${d.anterior}-${diaAnt}`).map(c => [c.id, c.spent]));
            const cambios = porCategoria(`${d.mes}-01`, `${d.mes}-${dia}`).map(c => ({ ...c, diff: round2(c.spent - (antes.get(c.id) || 0)) }))
                .filter(c => Math.abs(c.diff) >= 5).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 2);
            const diff = round2(d.total - d.antes), ref = d.actual ? `${nombreMes(d.anterior)} a la misma fecha` : nombreMes(d.anterior);
            const dato1 = `${d.actual ? 'Llevamos' : 'En ' + nombreMes(d.mes) + ' gastamos'} ${dinero(d.total)} contra ${dinero(d.antes)} de ${ref}: ${Math.abs(diff) < 10 ? 'prácticamente igual' : `${dinero(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'}`}`;
            const dato2 = cambios.length ? `La diferencia viene sobre todo de ${lista(cambios.map(c => `${nombreCat(c.name)} (${c.diff > 0 ? '+' : '-'}${dinero(Math.abs(c.diff))})`))}` : '';
            return respuesta(frases(dato1, dato2), [`${nombreMes(d.mes)}: ${dinero(d.total)}`, `${ref}: ${dinero(d.antes)}`, ...cambios.map(c => `${c.name}: ${c.diff > 0 ? '+' : '-'}${dinero(Math.abs(c.diff))}`)]);
        },

        disponible({ hoy }) {
            const mes = hoy.slice(0, 7), r = tools.monthlySummary({ month: mes });
            const quedan = ultimoDia(mes) - Number(hoy.slice(8, 10)) + 1, libre = r.adjusted_available;
            if (libre <= 0 && !(r.incomes_expected > 0) && !(r.incomes_received > 0)) return respuesta(frases('No tengo ingresos registrados para este mes, así que no puedo calcular cuánto queda',
                `Por ahora llevamos ${dinero(r.total)} gastados${r.budget > 0 ? ` de ${dinero(r.budget)} presupuestados` : ''}`, 'Si registras el ingreso en Finanzas, te digo cuánto queda por día'),
                [`Gastado: ${dinero(r.total)}`, r.budget > 0 && `Presupuesto: ${dinero(r.budget)}`].filter(Boolean));
            if (libre <= 0) return respuesta(frases(`Este mes ya no queda margen: estamos ${dinero(Math.abs(libre))} por encima de lo disponible`, 'Conviene frenar los gastos que no sean necesarios hasta que entre el próximo ingreso'),
                [`Disponible: ${dinero(libre)}`]);
            const diario = round2(libre / quedan);
            return respuesta(frases(`Quedan ${dinero(libre)} disponibles para ${plural(quedan, 'día', 'días')} que faltan del mes`, `Eso da unos ${dinero(diario)} por día`,
                r.scheduled_recurring > 0 ? `Ya está descontado lo que falta de pagos fijos (${dinero(r.scheduled_recurring)})` : ''),
            [`Disponible: ${dinero(libre)}`, `Días restantes: ${quedan}`, `Por día: ${dinero(diario)}`, r.scheduled_recurring > 0 && `Pagos fijos pendientes: ${dinero(r.scheduled_recurring)}`].filter(Boolean));
        },

        proyeccion({ hoy }) {
            const d = datosMes(hoy.slice(0, 7), hoy);
            if (!d.proyeccion) return respuesta(`Es muy temprano en el mes para proyectar; llevamos ${dinero(d.total)}.`);
            const sobre = d.presupuesto > 0 ? round2(d.proyeccion - d.presupuesto) : null;
            return respuesta(frases(`A este ritmo cerraríamos ${nombreMes(d.mes)} en ${aprox(d.proyeccion)}`,
                sobre == null ? '' : sobre > 0 ? `Eso es ${aprox(sobre)} por encima del presupuesto de ${dinero(d.presupuesto)}` : `Quedaríamos dentro del presupuesto de ${dinero(d.presupuesto)}`,
                `Va calculado con lo gastado en los primeros ${d.dia} días (${dinero(d.total)})`), [`Gastado: ${dinero(d.total)}`, `Proyección: ${dinero(d.proyeccion)}`, d.presupuesto > 0 && `Presupuesto: ${dinero(d.presupuesto)}`].filter(Boolean));
        },

        pagos({ hoy }) {
            const atrasados = store.recurring().filter(p => p.next_due < hoy && p.amount > 0 && p.kind !== 'income');
            const proximos = tools.upcomingPayments({ from: hoy, days: 14 }).payments.filter(p => p.amount > 0 && p.kind !== 'income');
            if (!proximos.length && !atrasados.length) return respuesta('No hay pagos por vencer en las próximas dos semanas.');
            const total = round2(proximos.reduce((s, p) => s + p.amount, 0));
            const detalle = lista(proximos.slice(0, 4).map(p => `${p.name} ${cuando(p.next_due, hoy)} (${dinero(p.amount)})`));
            const partes = [
                proximos.length ? `En las próximas dos semanas vencen ${plural(proximos.length, 'pago', 'pagos')} por ${dinero(total)}` : '',
                proximos.length ? `${proximos.length > 4 ? 'Los primeros: ' : ''}${detalle}` : '',
                atrasados.length ? `Ojo: ${atrasados.length === 1 ? `${atrasados[0].name} quedó pendiente desde ${cuando(atrasados[0].next_due, hoy)}` : `hay ${atrasados.length} pagos atrasados`}` : '',
            ];
            return respuesta(frases(partes), proximos.map(p => `${p.name}: ${dinero(p.amount)} · ${p.next_due}`));
        },

        agenda({ entidades, hoy }) {
            const rango = { hoy: [hoy, hoy, 'hoy'], manana: [sumarDias(hoy, 1), sumarDias(hoy, 1), 'mañana'], semana: [hoy, sumarDias(hoy, 6), 'esta semana'] };
            const dow = new Date(...hoy.split('-').map((v, i) => i === 1 ? v - 1 : Number(v))).getDay();
            rango.finde = [sumarDias(hoy, (6 - dow + 7) % 7), sumarDias(hoy, (6 - dow + 7) % 7 + 1), 'el fin de semana'];
            const [desde, hasta, etiqueta] = rango[entidades.dia || 'hoy'] || rango.hoy;
            const items = store.agenda({ from: desde, to: hasta }).filter(e => ['event', 'task', 'project'].includes(e.type));
            if (!items.length) return respuesta(elegir('agenda-vacia', [`No hay nada en la agenda para ${etiqueta}.`, `La agenda está libre ${etiqueta}.`]));
            const texto = items.slice(0, 5).map(e => `${e.title}${desde !== hasta ? ' ' + cuando(e.date, hoy) : ''}${e.time ? ' a las ' + hora(e.time) : ''}`);
            return respuesta(frases(`${etiqueta[0].toUpperCase() + etiqueta.slice(1)} ${items.length === 1 ? 'hay una cosa' : `hay ${items.length} cosas`} en la agenda: ${lista(texto)}${items.length > 5 ? ', entre otras' : ''}`),
                items.slice(0, 8).map(e => `${e.title} · ${e.date}${e.time ? ' ' + e.time : ''}`));
        },

        semana({ hoy }) {
            const hasta = sumarDias(hoy, 6);
            const eventos = store.agenda({ from: hoy, to: hasta }).filter(e => e.type === 'event');
            const pagos = tools.upcomingPayments({ from: hoy, days: 6 }).payments.filter(p => p.amount > 0 && p.kind !== 'income');
            const estaSemana = gastado(sumarDias(hoy, -6), hoy).total, pasada = gastado(sumarDias(hoy, -13), sumarDias(hoy, -7)).total;
            const pendientesCompra = store.lists().reduce((n, l) => n + l.items.filter(i => !i.done).length, 0);
            const cortes = fuentes.red ? fuentes.red.events(7).filter(e => e.kind === 'internet_vuelve').length : 0;
            const partes = [];
            partes.push(eventos.length ? `Esta semana ${eventos.length === 1 ? 'viene' : 'vienen'} ${lista(eventos.slice(0, 3).map(e => `${e.title} ${cuando(e.date, hoy)}${e.time ? ' a las ' + hora(e.time) : ''}`))}${eventos.length > 3 ? ` y ${eventos.length - 3} más` : ''}`
                : 'La agenda de esta semana está tranquila');
            if (pagos.length) partes.push(`Toca pagar ${lista(pagos.slice(0, 3).map(p => `${p.name} ${cuando(p.next_due, hoy)}`))}`);
            if (estaSemana || pasada) {
                const diff = round2(estaSemana - pasada);
                partes.push(`En gastos van ${dinero(estaSemana)} en los últimos 7 días${pasada ? `, ${Math.abs(diff) < 10 ? 'parecido a la semana anterior' : `${dinero(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que la semana anterior`}` : ''}`);
            }
            if (cortes) partes.push(`El internet se cayó ${cortes === 1 ? 'una vez' : cortes + ' veces'} en los últimos 7 días`);
            if (pendientesCompra) partes.push(`Y quedan ${plural(pendientesCompra, 'cosa', 'cosas')} en la lista de compras`);
            return respuesta(frases(partes), [`Eventos: ${eventos.length}`, `Pagos: ${pagos.length}`, `Gastos 7 días: ${dinero(estaSemana)}`, `Semana anterior: ${dinero(pasada)}`]);
        },

        compras({ entidades }) {
            const listas = store.lists().map(l => ({ ...l, pendientes: l.items.filter(i => !i.done) })).filter(l => l.pendientes.length);
            if (!listas.length) return respuesta('Las listas de compras están al día; no falta nada por comprar.');
            const elegida = entidades.lista ? listas.find(l => limpiar(l.name).includes(limpiar(entidades.lista))) : null;
            const mostrar = elegida ? [elegida] : listas.slice(0, 2);
            const partes = mostrar.map(l => {
                const estimado = round2(l.pendientes.reduce((s, i) => s + (i.price || 0), 0));
                return `En ${l.name} ${l.pendientes.length === 1 ? 'falta' : 'faltan'} ${lista(l.pendientes.slice(0, 5).map(i => i.name.toLowerCase()))}${l.pendientes.length > 5 ? ` y ${l.pendientes.length - 5} más` : ''}${estimado ? `, unos ${dinero(estimado)} estimados` : ''}`;
            });
            if (!elegida && listas.length > 2) partes.push(`Hay ${listas.length - 2} ${listas.length - 2 === 1 ? 'lista más' : 'listas más'} con pendientes`);
            return respuesta(frases(partes), mostrar.map(l => `${l.name}: ${l.pendientes.length} pendientes`));
        },

        agregar_compra({ entidades }) {
            const listas = store.lists();
            if (!listas.length) return respuesta('Todavía no hay listas de compras. Crea una en Compras y te ayudo a llenarla.');
            const destino = (entidades.lista && listas.find(l => limpiar(l.name).includes(limpiar(entidades.lista).replace(/^(del?|la) /, ''))))
                || listas.find(l => /super|mercado|compra/i.test(limpiar(l.name))) || listas[0];
            const articulos = entidades.articulos || [];
            if (!articulos.length) return respuesta('¿Qué quieres que agregue a la lista?');
            const nombres = articulos.map(a => a.charAt(0).toUpperCase() + a.slice(1));
            const action = { type: 'add_list_items', label: 'Agregar a la lista', summary: `${lista(nombres)} → ${destino.name}`, list_id: destino.id, items: nombres };
            return respuesta(`Preparé ${lista(nombres.map(n => n.toLowerCase()))} para la lista ${destino.name}. Confirma y ${nombres.length === 1 ? "lo" : "los"} agrego.`, nombres, { action });
        },

        tareas({ hoy }) {
            const tareas = store.openTasks();
            if (!tareas.length) return respuesta('No hay tareas pendientes en los proyectos.');
            const vencidas = tareas.filter(t => t.due_date && t.due_date < hoy);
            const proximas = tareas.filter(t => t.due_date && t.due_date >= hoy).sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 3);
            return respuesta(frases(`Hay ${plural(tareas.length, 'tarea pendiente', 'tareas pendientes')}`,
                vencidas.length ? `${vencidas.length === 1 ? `«${vencidas[0].title}» está vencida` : `${vencidas.length} ya están vencidas, como «${vencidas[0].title}»`}` : '',
                proximas.length ? `Lo próximo: ${lista(proximas.map(t => `${t.title} ${cuando(t.due_date, hoy)}`))}` : ''),
            tareas.slice(0, 6).map(t => `${t.title}${t.project_name ? ' · ' + t.project_name : ''}${t.due_date ? ' · ' + t.due_date : ''}`));
        },

        red() {
            if (!fuentes.red) return null;
            const s = fuentes.red.snapshot();
            if (!s.ts) return respuesta('Todavía no tengo mediciones del internet; dame un minuto después de que Casita arranque.');
            const cortes = fuentes.red.events(7).filter(e => e.kind === 'internet_vuelve');
            const minutos = Math.round(cortes.reduce((m, e) => m + (e.duration_ms || 0), 0) / 60000);
            const vel = (s.speeds || []).filter(v => v.completa).at(-1) || (s.speeds || []).at(-1);
            const estado = !s.online ? 'Ahora mismo no hay internet en la casa'
                : s.internet?.mean != null ? `El internet está funcionando, con ${Math.round(s.internet.mean)} ms de respuesta${s.internet.mean > 150 ? ', algo lento' : ''}` : 'El internet está funcionando';
            return respuesta(frases(estado,
                cortes.length ? `En los últimos 7 días se cayó ${cortes.length === 1 ? 'una vez' : cortes.length + ' veces'}${minutos ? `, unos ${minutos} minutos en total` : ''}` : 'No hubo cortes en los últimos 7 días',
                vel ? `La última prueba de velocidad dio ${Math.round(vel.down)} Mbps de bajada y ${Math.round(vel.up)} de subida` : ''),
            [s.type && `Conexión: ${s.type}`, s.signal != null && `Señal Wi-Fi: ${s.signal} %`, `Cortes 7 días: ${cortes.length}`, vel && `Velocidad: ${Math.round(vel.down)}/${Math.round(vel.up)} Mbps`].filter(Boolean));
        },

        async servidor() {
            if (!fuentes.sistema) return null;
            const s = await fuentes.sistema.snapshot();
            const ram = s.memory ? Math.round(100 * s.memory.used / s.memory.total) : null;
            const alerta = (ram != null && ram >= 85) || (s.temperatura != null && s.temperatura >= 85);
            return respuesta(frases(alerta ? 'La laptop está exigida ahora mismo' : 'La laptop está bien',
                [ram != null && `memoria al ${ram} %`, s.cpu?.usage != null && `procesador al ${s.cpu.usage} %`, s.temperatura != null && `${Math.round(s.temperatura)} °C`].filter(Boolean).length
                    ? `Va con ${lista([ram != null && `la memoria al ${ram} %`, s.cpu?.usage != null && `el procesador al ${s.cpu.usage} %`, s.temperatura != null && `${Math.round(s.temperatura)} °C de temperatura`].filter(Boolean))}` : '',
                alerta ? 'Si sigue así, revisa Estado › Servidor para ver qué programa consume más' : ''),
            [ram != null && `Memoria: ${ram} %`, s.cpu?.usage != null && `Procesador: ${s.cpu.usage} %`, s.temperatura != null && `Temperatura: ${Math.round(s.temperatura)} °C`].filter(Boolean));
        },
    };
    const pronostico = crearPronostico();
    hab.clima_actual = async () => {
        const lugar = fuentes.coordenadas || store.getSetting('coordenadasCasa', null);
        const texto = await (fuentes.pronostico || pronostico)(lugar).catch(() => null);
        return texto ? respuesta(texto, ['Open-Meteo']) : respuesta('No pude consultar el clima ahora. Inténtalo en un rato.');
    };
    hab.ingresos_mes = ({ hoy }) => {
        const { incomes_received, incomes_expected } = tools.monthlySummary({ month:hoy.slice(0,7) });
        return respuesta('Este mes se han recibido ' + dinero(incomes_received) + '. El ingreso previsto es de ' + dinero(incomes_expected) + '.');
    };
    hab.charla = ({ texto, nombre }) => {
        const n=nombre?', '+nombre:'';
        const t=limpiar(texto).replace(/^casita /,'').replace(/ casita$/,'').replace('dias','días');
        const frases=/adios/.test(t)?['¡Hasta luego'+n+'!','¡Nos vemos'+n+'!']
            : /^buen/.test(t)?[t[0].toUpperCase()+t.slice(1)+n+'.','¡Hola'+n+'! '+t[0].toUpperCase()+t.slice(1)+'.']
            : /como estas|que tal|y tu/.test(t)?['Bien, gracias'+n+'. ¿Y tú?','Todo bien'+n+'. ¿En qué te ayudo?']
            : /bien/.test(t)?['¡Me alegra'+n+'! ¿En qué te ayudo?','¡Qué bueno'+n+'!']
            : /de nada/.test(t)?['¡Gracias'+n+'!','¡Qué amable'+n+'!']
            : /te quiero|^jaja/.test(t)?['¡Qué lindo'+n+'!','¡Me sacaste una sonrisa'+n+'!']
            : ['Con gusto'+n+'.','A la orden'+n+'.'];
        return respuesta(elegir('charla',frases));
    };
    hab.avisarPerfil = async (perfil,original) => {
        const t=limpiar(original).replace(/^casita /,'').replace(/ por favor$/,'');
        const verbo=['llama a','llamar a','avisale a',...vocabulario.llamar_perfil].find(v=>t.startsWith(v+' '));
        if (!verbo) return;
        const pedido=t.slice(verbo.length+1);
        const personas=perfilesCasa((k,d)=>store.getSetting(k,d));
        const candidatos=personas.filter(p=>[p.name,...p.alias].some(n=>limpiar(n)===pedido || limpiar(n)===vocabulario.variantes_perfil[pedido]));
        const emisor=personas.find(p=>p.id===perfil);
        if (candidatos.length!==1 || !emisor) return respuesta('¿A qué perfil de la casa quieres avisar?');
        const [destino]=candidatos;
        if (destino.id===perfil) return respuesta('Ese es tu perfil. ¿A quién quieres avisar?');
        const body=emisor.name+' te está buscando';
        const serial=store.getSetting('briefing:'+destino.id,{})?.echo;
        const canales=[];
        try {
            if (await fuentes.notifier?.notify('asistente',{profiles:[destino.id],title:'Casita',body,url:'/'})>0)
                canales.push('su teléfono');
        } catch { /* La Echo es independiente del teléfono. */ }
        try {
            if (serial && fuentes.alexa?.status?.().connected) {
                await fuentes.alexa.say(serial,body,true);
                canales.push('su Echo');
            }
        } catch { /* Solo confirmar los canales que respondieron. */ }
        return canales.length ? {...respuesta('Le avisé a '+destino.name+' en '+canales.join(' y en ')+'.'),hecho:true}
            : respuesta('No pude avisarle a '+destino.name+'. Revisa los avisos y la conexión de Alexa.');
    };
    hab.confirmar_hdmi = ({ texto }) => {
        const label = 'HDMI ' + texto.match(/\d+/)[0];
        return respuesta('¿Quisiste decir ' + label + '?', [], { choices:[{ label, text:'Pon ' + label }] });
    };
    hab.reporte_red = ({ perfil }) => {
        if (perfil !== 'owner') return respuesta('Solo el administrador puede consultar los equipos de la red.');
        try {
            const equipos = fuentes.redEquipos.list();
            if (!equipos.length) return respuesta('Aún no hay equipos registrados en la red.');
            const formato = new Intl.DateTimeFormat('es-PA', { timeZone:'America/Panama', day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit' });
            const fecha = ts => Number.isFinite(ts) ? formato.format(ts) : 'sin fecha';
            const nombre = d => d.name || d.ip || 'Sin nombre';
            const presentes = equipos.filter(d => d.presente), ausentes = equipos.filter(d => !d.presente);
            const resumen = 'En la última lectura de la red había ' +
                (presentes.length === 1 ? 'un equipo presente' : presentes.length + ' equipos presentes') + ' y ' +
                (ausentes.length === 1 ? 'uno ausente' : ausentes.length + ' ausentes') + '.';
            const partes = [resumen];
            for (const [campo, titulo] of [['primeraVez','Última conexión de un equipo nuevo'], ['ultimaVez','Última detección']]) {
                const ts = Math.max(...equipos.map(d => d[campo] ?? 0));
                if (ts) partes.push(titulo + ' — ' + lista(equipos.filter(d => d[campo] === ts).map(nombre)) + ' (' + fecha(ts) + ').');
            }
            partes.push('La red no registra la hora exacta de las reconexiones.');
            for (const [titulo, grupo] of [['Presentes', presentes], ['Ausentes', ausentes]]) {
                partes.push('## ' + titulo + '\n' + (grupo.map(d => '- ' + nombre(d) + ' — última vez ' + fecha(d.ultimaVez)).join('\n') || 'Ninguno.'));
            }
            return respuesta(partes.join('\n\n'), [], { resumenVoz: resumen });
        } catch { return respuesta('No pude leer el historial de la red.'); }
    };
    hab.red_equipos = async ({ perfil }) => {
        if (perfil !== 'owner') return respuesta('Solo el administrador puede consultar los equipos de la red.');
        try {
            const { equipos } = await fuentes.redEquipos.snapshot();
            const nombres = equipos.filter(d => d.presente).map(d => d.name || d.ip || 'Sin nombre');
            return respuesta(nombres.length ? 'En la red veo ' + nombres.length + ' — ' + lista(nombres) + '.' : 'No veo equipos en la red ahora.');
        } catch { return respuesta('No pude consultar los equipos de la red ahora.'); }
    };
    hab.reporte_casa = crearReporte({ store, fuentes });
    const hogar = crearHogar({ fuentes, store });
    Object.assign(hab, crearConsejos({ store, elegir, h: { gastado, porCategoria, datosMes, mesAnterior, ultimoDia } }), { equipo_accion: hogar.equipo_accion, equipo_estado: hogar.equipo_estado, escena: hogar.escena }, crearMusica({ fuentes, store, now }));
    const agenda = crearAgenda({ store, fuentes });
    Object.assign(hab, { crear_evento: agenda.crear_evento, cambiar_evento: agenda.cambiar_evento, recordatorio: agenda.recordatorio, ver_recordatorios: agenda.ver_recordatorios });
    Object.defineProperty(hab, 'recordatorios', { value: agenda });   // revisar() y llegada() para el servidor; «agenda» ya es la habilidad de resumen
    Object.assign(hab, crearGastos({ store }), {
        // «Abre la agenda»: el botón lleva a la sección; se resuelve en el navegador con la dirección «#id».
        abrir: ({ entidades }) => ({ answer: `Toca el botón para abrir ${entidades.seccion.nombre}.`, evidence: [], recommendations: [], caveat: null,
            choices: [{ label: `Abrir ${entidades.seccion.nombre}`, href: '#' + entidades.seccion.id, primary: true }] }),
    });   // revisar() y llegada() para el servidor
    Object.defineProperty(hab, 'hogar', { value: hogar });   // no es una habilidad: da los nombres de los equipos a entender()
    return hab;
}
