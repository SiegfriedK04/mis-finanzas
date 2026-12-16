// Consejos del motor propio: «¿debería ahorrar?», «¿por qué gastamos tanto en…?», «¿cómo gastar menos en…?» y
// «analiza mi presupuesto». No opina al azar: cada consejo sale de un cálculo (ritmo del mes, comparación con meses
// anteriores, comercios que más se repiten, categorías sin presupuesto) y cita las cifras de donde viene.
import { round2 } from '../dinero.mjs';
import { dinero, aprox, lista, plural, nombreMes, cuando, frases } from './texto.mjs';

const respuesta = (answer, evidence = [], extra = {}) => ({ answer, evidence, recommendations: [], caveat: null, ...extra });
const dosDig = n => String(n).padStart(2, '0');
const nombreCat = name => String(name || '').toLowerCase();

export function crearConsejos({ store, elegir, h }) {
    const db = store.db;
    const { gastado, porCategoria, datosMes, mesAnterior, ultimoDia } = h;

    // Estado de cada categoría con presupuesto respecto al avance del mes («ritmo»).
    function ritmo(mes, hoy) {
        const resumen = store.summary(mes), d = datosMes(mes, hoy), avance = d.dia / d.fin;
        const cats = (resumen.categories || []).filter(c => !c.archived);
        const conPres = cats.filter(c => c.budget > 0).map(c => ({ ...c, esperado: round2(c.budget * avance), exceso: round2(c.spent - c.budget) }));
        return {
            d, avance, resumen,
            pasadas: conPres.filter(c => c.spent > c.budget).sort((a, b) => b.exceso - a.exceso),
            rapidas: conPres.filter(c => c.spent <= c.budget && c.spent > c.esperado * 1.15 && c.spent - c.esperado >= 10).sort((a, b) => (b.spent - b.esperado) - (a.spent - a.esperado)),
            bien: conPres.filter(c => c.spent <= c.esperado * 1.15 || c.spent - c.esperado < 10),
            sinPres: cats.filter(c => !(c.budget > 0) && c.spent > 0).sort((a, b) => b.spent - a.spent),
        };
    }
    // Categoría que más creció contra el mes pasado a la misma fecha.
    function crecimiento(d) {
        const antes = new Map(porCategoria(`${d.anterior}-01`, `${d.anterior}-${dosDig(Math.min(d.dia, ultimoDia(d.anterior)))}`).map(c => [c.id, c.spent]));
        return d.categorias.map(c => ({ ...c, antes: antes.get(c.id) || 0, sube: round2(c.spent - (antes.get(c.id) || 0)) })).sort((a, b) => b.sube - a.sube)[0] || null;
    }
    function comercios(desde, hasta, categoriaId) {
        return db.prepare(`SELECT coalesce(nullif(trim(vendor),''),'Sin comercio') vendor, ROUND(SUM(amount),2) total, COUNT(*) n FROM expense
            WHERE status='confirmed' AND date BETWEEN ? AND ? AND category_id=? GROUP BY lower(trim(vendor)) ORDER BY total DESC LIMIT 3`).all(desde, hasta, categoriaId);
    }
    function mayor(desde, hasta, categoriaId) {
        return db.prepare(`SELECT vendor, amount, date FROM expense WHERE status='confirmed' AND date BETWEEN ? AND ? AND category_id=? ORDER BY amount DESC LIMIT 1`).get(desde, hasta, categoriaId);
    }
    // Promedio de los últimos 3 meses completos de una categoría (solo los meses que tuvieron gastos).
    function promedio(mes, categoriaId) {
        const meses = []; let m = mes;
        for (let i = 0; i < 3; i++) { m = mesAnterior(m); meses.push(gastado(`${m}-01`, `${m}-${dosDig(ultimoDia(m))}`, categoriaId).total); }
        const con = meses.filter(x => x > 0);
        return con.length ? round2(con.reduce((a, b) => a + b, 0) / con.length) : 0;
    }

    return {
        consejo_ahorro({ hoy, nombre, texto = '' }) {
            const si = /\b(deberia|deberiamos|debo|debemos|tengo que|tenemos que|estamos gastando)\b/.test(texto) ? 'Sí, c' : 'C';   // «Sí» solo responde a una pregunta de sí o no
            const mes = hoy.slice(0, 7), r = ritmo(mes, hoy), d = r.d;
            if (!d.total) return respuesta(`Todavía no hay gastos en ${nombreMes(mes)}, así que aún no hay de dónde recortar. Te aviso cuando veamos el ritmo del mes.`);
            const quedan = Math.max(1, d.fin - d.dia), ingresos = r.resumen.incomesExpected || 0;
            const pres = d.presupuesto, proy = d.proyeccion;
            let veredicto;
            if (pres > 0 && d.total > pres) veredicto = `${si}onviene apretar${nombre ? ', ' + nombre : ''}: ya pasamos el presupuesto de ${dinero(pres)} por ${dinero(round2(d.total - pres))}`;
            else if (pres > 0 && proy && proy > pres * 1.05) veredicto = `${si}onviene apretar un poco${nombre ? ', ' + nombre : ''}: a este ritmo cerraríamos en ${aprox(proy)}, unos ${dinero(Math.round(proy - pres))} por encima del presupuesto`;
            else if (ingresos > 0 && proy) veredicto = `Vamos dentro del presupuesto${nombre ? ', ' + nombre : ''}: a este ritmo cerraríamos en ${aprox(proy)} y, con ingresos de ${dinero(ingresos)}, quedarían ${aprox(ingresos - proy)} libres para ahorrar`;
            else veredicto = `Por ahora vamos bien${nombre ? ', ' + nombre : ''}: llevamos ${dinero(d.total)}${pres > 0 ? ` de ${dinero(pres)}` : ''} en ${nombreMes(mes)}`;
            // La palanca: lo que ya se pasó, lo que va más rápido que el mes, o lo que más creció.
            const sube = crecimiento(d);
            const palanca = r.pasadas[0] ? { cat: r.pasadas[0].name, txt: `Donde más se nota es ${nombreCat(r.pasadas[0].name)}: lleva ${dinero(r.pasadas[0].spent)} de ${dinero(r.pasadas[0].budget)}` }
                : r.rapidas[0] ? { cat: r.rapidas[0].name, txt: `Lo que va más rápido que el mes es ${nombreCat(r.rapidas[0].name)}: ${dinero(r.rapidas[0].spent)} de ${dinero(r.rapidas[0].budget)}, cuando a esta altura lo normal serían unos ${dinero(Math.round(r.rapidas[0].esperado))}` }
                : sube && sube.sube >= 20 ? { cat: sube.name, txt: `Lo que más subió es ${nombreCat(sube.name)}: ${dinero(sube.sube)} más que ${nombreMes(d.anterior)} a estas alturas` }
                : d.categorias[0] ? { cat: d.categorias[0].name, txt: `Lo que más pesa es ${nombreCat(d.categorias[0].name)} (${dinero(d.categorias[0].spent)}), así que es donde un recorte se nota más` } : null;
            const limite = pres > 0 && pres > d.total ? round2((pres - d.total) / quedan) : null;
            const paso = pres > 0 && d.total >= pres ? 'Lo ideal es frenar lo que no sea necesario hasta fin de mes'
                : limite != null && (proy > pres * 1.05) ? `Para cerrar dentro del presupuesto, el límite sería unos ${dinero(limite)} por día en lo que queda del mes` : '';
            const subs = r.resumen.categories?.find(c => /suscrip/i.test(c.name) && c.spent > 0);
            const extra = subs ? `Las suscripciones suman ${dinero(subs.spent)} este mes; vale la pena ver si las usamos todas` : '';
            const choices = [palanca && { label: `¿Por qué ${nombreCat(palanca.cat)}?`, text: `¿Por qué gastamos tanto en ${nombreCat(palanca.cat)}?`, primary: true },
                { label: 'Cuánto queda por día', text: '¿Cuánto puedo gastar por día?' }, { label: 'Analizar presupuesto', text: 'Analiza mi presupuesto' }].filter(Boolean);
            return respuesta(frases(veredicto, palanca?.txt || '', paso, extra),
                [`Gastado: ${dinero(d.total)}`, pres > 0 && `Presupuesto: ${dinero(pres)}`, proy && `Estimado al cierre: ${dinero(proy)}`, ingresos > 0 && `Ingresos del mes: ${dinero(ingresos)}`].filter(Boolean), { choices });
        },

        consejo_categoria({ entidades, hoy }) {
            if (entidades.faltante) return respuesta(`No tengo una categoría llamada «${entidades.faltante}»${entidades.cercana ? `; la más parecida es ${nombreCat(entidades.cercana.name)}` : ''}.`, [],
                entidades.cercana ? { choices: [{ label: `Ver ${nombreCat(entidades.cercana.name)}`, text: `¿Por qué gastamos tanto en ${nombreCat(entidades.cercana.name)}?`, primary: true }] } : {});
            const c = entidades.categoria, mes = hoy.slice(0, 7), d = datosMes(mes, hoy), cn = nombreCat(c.name);
            const desde = `${mes}-01`, hasta = hoy, ahora = gastado(desde, hasta, c.id);
            if (!ahora.total) return respuesta(`En ${cn} no hay gastos todavía en ${nombreMes(mes)}, así que no hay nada que recortar ahí por ahora.`);
            const antes = gastado(`${d.anterior}-01`, `${d.anterior}-${dosDig(Math.min(d.dia, ultimoDia(d.anterior)))}`, c.id).total;
            const prom = promedio(mes, c.id), pres = store.summary(mes).categories?.find(x => x.id === c.id)?.budget || 0;
            const tops = comercios(desde, hasta, c.id), grande = mayor(desde, hasta, c.id);
            const diff = round2(ahora.total - antes);
            const contexto = antes > 0 && Math.abs(diff) >= Math.max(10, antes * 0.1) ? `, ${dinero(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que ${nombreMes(d.anterior)} a estas alturas`
                : antes > 0 ? `, casi lo mismo que ${nombreMes(d.anterior)} a estas alturas` : prom > 0 ? `; el promedio de un mes completo es ${dinero(prom)}` : '';
            const dato1 = `${entidades.sinonimo ? `Lo tomo como ${cn}. ` : ''}En ${cn} llevamos ${dinero(ahora.total)} en ${plural(ahora.n, 'gasto', 'gastos')}${contexto}`;
            const dato2 = tops.length ? `La mayor parte va a ${lista(tops.slice(0, 2).map(t => `${t.vendor} (${dinero(t.total)}${t.n > 1 ? `, ${t.n} veces` : ''})`))}` : '';
            const dato3 = grande && ahora.n > 2 && grande.amount >= ahora.total * 0.3 ? `El gasto más grande fue ${dinero(grande.amount)} en ${grande.vendor || 'un comercio sin nombre'} ${cuando(grande.date, hoy)}` : '';
            // Sugerencia concreta: lo que queda por semana, o la visita que más se repite.
            const semanas = Math.max(1, Math.ceil((d.fin - d.dia) / 7));
            const repetido = tops.find(t => t.n >= 3);
            let sugerencia = '';
            if (pres > 0 && ahora.total >= pres) sugerencia = `Ya pasamos lo presupuestado (${dinero(pres)}); conviene frenar ${cn} hasta fin de mes`;
            else if (pres > 0 && pres - ahora.total < pres * 0.15) sugerencia = `Solo quedan ${dinero(round2(pres - ahora.total))} de los ${dinero(pres)} presupuestados, así que conviene pausar ${cn} hasta fin de mes`
            else if (pres > 0 && d.fin > d.dia) sugerencia = `Para no pasar los ${dinero(pres)} presupuestados quedan ${dinero(round2(pres - ahora.total))}: unos ${dinero(round2((pres - ahora.total) / semanas))} por semana`;
            if (repetido) sugerencia = frases(sugerencia, `${repetido.vendor} se repite ${repetido.n} veces, unos ${dinero(round2(repetido.total / repetido.n))} cada vez; con una o dos visitas menos ya se nota`).replace(/\.$/, '');
            return respuesta(frases(dato1, dato2, dato3, sugerencia),
                [`${c.name}: ${dinero(ahora.total)}`, antes > 0 && `${nombreMes(d.anterior)} a la misma fecha: ${dinero(antes)}`, prom > 0 && `Promedio mensual: ${dinero(prom)}`, pres > 0 && `Presupuesto: ${dinero(pres)}`].filter(Boolean),
                { choices: [{ label: 'Consejos para ahorrar', text: '¿Debería ahorrar más?' }, { label: 'Comparar con el mes pasado', text: 'Compara con el mes pasado' }] });
        },

        analizar_presupuesto({ hoy, nombre }) {
            const mes = hoy.slice(0, 7), r = ritmo(mes, hoy), d = r.d;
            if (!d.total) return respuesta(`Todavía no hay gastos en ${nombreMes(mes)} para analizar.`);
            const pct = d.presupuesto > 0 ? Math.round(100 * d.total / d.presupuesto) : null, mesPct = Math.round(100 * r.avance);
            const general = d.presupuesto > 0
                ? `${nombre ? nombre + ', l' : 'L'}levamos ${dinero(d.total)} de ${dinero(d.presupuesto)} (${pct} %) con el ${mesPct} % del mes recorrido, así que ${pct > mesPct + 10 ? 'vamos más rápido que el mes' : pct < mesPct - 10 ? 'vamos holgados' : 'vamos al ritmo esperado'}`
                : `${nombre ? nombre + ', l' : 'L'}levamos ${dinero(d.total)} en ${nombreMes(mes)}, pero no hay presupuesto definido para comparar`;
            const n = r.pasadas.length + r.rapidas.length + r.bien.length;
            const partes = [
                r.pasadas.length ? `${r.pasadas.length === 1 ? 'Ya se pasó' : 'Ya se pasaron'} ${lista(r.pasadas.slice(0, 3).map(c => `${nombreCat(c.name)} (+${dinero(c.exceso)})`))}` : '',
                r.rapidas.length ? `Van más rápido que el mes ${lista(r.rapidas.slice(0, 3).map(c => nombreCat(c.name)))}` : '',
                n && r.bien.length ? (r.bien.length === n ? 'Todas las categorías con presupuesto van bien' : r.bien.length === 1 ? 'Una categoría va bien' : `${r.bien.length} categorías van bien`) : '',
                r.sinPres.length ? `Hay ${dinero(round2(r.sinPres.reduce((s, c) => s + c.spent, 0)))} en categorías sin presupuesto, sobre todo ${nombreCat(r.sinPres[0].name)}` : '',
            ];
            const recomendacion = r.pasadas[0] ? `Lo primero sería revisar ${nombreCat(r.pasadas[0].name)}`
                : r.rapidas[0] ? `Conviene vigilar ${nombreCat(r.rapidas[0].name)} en lo que queda del mes`
                : r.sinPres[0] && r.sinPres[0].spent >= 30 ? `Te sugiero ponerle presupuesto a ${nombreCat(r.sinPres[0].name)} para tenerla vigilada` : 'Por ahora no hay nada urgente que corregir';
            const foco = r.pasadas[0] || r.rapidas[0] || r.sinPres[0];
            return respuesta(frases(general, ...partes, recomendacion),
                [d.presupuesto > 0 && `Presupuesto usado: ${pct} %`, `Mes recorrido: ${mesPct} %`, `Pasadas: ${r.pasadas.length}`, `Sin presupuesto: ${r.sinPres.length}`].filter(Boolean),
                { choices: [foco && { label: `Ver ${nombreCat(foco.name)}`, text: `¿Por qué gastamos tanto en ${nombreCat(foco.name)}?`, primary: true }, { label: 'Consejos para ahorrar', text: '¿Debería ahorrar más?' }].filter(Boolean) });
        },
    };
}
