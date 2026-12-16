// Las fechas de la API son días civiles. El cálculo en UTC evita saltos por cambios de hora.
export const dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const tipos = { event: 'Eventos', task: 'Tareas', payment: 'Pagos', home: 'Hogar' };
export const nombres = { event: 'Evento', task: 'Tarea', project: 'Meta', payment: 'Pago fijo', income: 'Ingreso', home: 'Recordatorio del hogar' };
export const grupo = tipo => ({ project: 'task', income: 'payment' }[tipo] || tipo);
export const numero = fecha => Number(fecha.slice(-2));
export const indice = fecha => (new Date(fecha).getUTCDay() + 6) % 7;
export const sumar = (fecha, n) => new Date(Date.parse(fecha) + n * 86400000).toISOString().slice(0, 10);

export function modal(nodo) {
    nodo.showModal();
    return { destroy: () => nodo.close() };
}

export function calendario(fecha, semana) {
    const inicio = semana ? fecha : fecha.slice(0, 7) + '-01';
    const lunes = sumar(inicio, -indice(inicio));
    return Array.from({ length: semana ? 7 : 42 }, (_, i) => sumar(lunes, i));
}

export function cambiarMes(fecha, cambio) {
    const d = new Date(fecha);
    d.setUTCMonth(d.getUTCMonth() + cambio + 1, 0);
    d.setUTCDate(Math.min(numero(fecha), d.getUTCDate()));
    return d.toISOString().slice(0, 10);
}

export function agrupar(eventos, recordatorios, filtros, busqueda) {
    const porDia = new Map();
    const normalizar = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const texto = normalizar(busqueda.trim());
    function agregar(e) {
        if (!filtros[grupo(e.type)]) return;
        if (texto && !normalizar([e.title, e.description, e.project_name].join(' ')).includes(texto)) return;
        if (!porDia.has(e.date)) porDia.set(e.date, []);
        porDia.get(e.date).push(e);
    }
    // La API ya ordena las citas por hora. Los recordatorios no tienen hora.
    for (const e of eventos) agregar(e);
    for (const r of recordatorios) agregar({ ...r, date: r.next_due, description: r.note, type: 'home', private_for: !r.shared });
    return porDia;
}

const cortos = { event: 'Evento', task: 'Tarea', project: 'Meta', payment: 'Pago', income: 'Ingreso', home: 'Hogar' };
const cifras = ['Un', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete'];
const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const fechaLarga = fecha => `${dias[indice(fecha)].toLowerCase()} ${numero(fecha)} de ${meses[Number(fecha.slice(5, 7)) - 1]}`;
export const cuentaTexto = n => n ? `${n} ${n === 1 ? 'evento' : 'eventos'}` : 'sin eventos';
export const abreviado = fecha => dias[indice(fecha)].slice(0, 3);
export const unir = partes => partes.length > 1 ? partes.slice(0, -1).join(', ') + ' y ' + partes.at(-1) : partes[0] || '';

export function hora(e) {
    if (e.type !== 'event' || !e.time) return '';
    const [h, m] = e.time.split(':');
    return `${h % 12 || 12}:${m} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

// Lo que va a la derecha de una línea corta: hora, vencimiento o «Sin hora».
export function cuando(e, hoy) {
    if (hora(e)) return hora(e);
    if (['task', 'payment', 'home', 'project'].includes(e.type)) {
        if (e.date < hoy) return 'Con atraso';
        if (e.date === hoy) return 'Vence hoy';
    }
    return e.type === 'event' ? 'Todo el día' : 'Sin hora';
}

export const encabezado = (e, hoy) => cortos[e.type] + ' · ' + cuando(e, hoy);
export const titulo = (e, dinero) => e.title + (e.amount != null ? ' · ' + dinero(e.amount) : '');

export function notas(e) {
    const partes = [e.description, e.project_name, e.private_for && 'Solo para mí', e.priority === 'high' && 'Importante'].filter(Boolean);
    return partes.length ? partes.join(' · ') : nombres[e.type];
}

// Filas de la semana: los días con algo van solos; los libres seguidos se juntan. Hoy siempre va solo.
export function filas(fechas, porDia, hoy) {
    const res = [];
    for (const fecha of fechas) {
        const libre = !porDia.get(fecha)?.length && fecha !== hoy;
        const ultima = res.at(-1);
        if (libre && ultima?.libres) ultima.libres.push(fecha);
        else res.push(libre ? { clave: fecha, libres: [fecha] } : { clave: fecha, fecha });
    }
    return res;
}

export const libresTexto = n => `${cifras[n - 1]} ${n === 1 ? 'día libre' : 'días libres'}`;

// Resumen de la semana por tipo, solo con los filtros activos.
export function resumen(fechas, porDia, filtros, hoy, dinero) {
    const items = fechas.flatMap(f => porDia.get(f) || []);
    const filasResumen = [];
    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    const dia = f => f === hoy ? 'hoy' : 'el ' + dias[indice(f)].toLowerCase();
    for (const k of Object.keys(tipos)) {
        if (!filtros[k]) continue;
        const del = items.filter(e => grupo(e.type) === k);
        let cuenta, texto;
        if (k === 'event') {
            cuenta = plural(del.length, 'evento', 'eventos');
            const prox = del.find(e => e.date >= hoy);
            texto = !del.length ? 'Ninguno esta semana' : prox ? `El próximo: ${prox.title}, ${dia(prox.date)}${hora(prox) ? ' a las ' + hora(prox) : ''}` : 'Ya pasaron todos';
        } else if (k === 'task') {
            cuenta = plural(del.length, 'tarea', 'tareas');
            const atrasadas = del.filter(e => e.date < hoy).sort((a, b) => a.date.localeCompare(b.date));
            texto = !del.length ? 'Nada pendiente' : atrasadas.length ? `${plural(atrasadas.length, 'atrasada', 'atrasadas')} desde ${dia(atrasadas[0].date)}` : 'Ninguna atrasada';
        } else if (k === 'payment') {
            const ingresos = del.filter(e => e.type === 'income').length;
            cuenta = ingresos === del.length && del.length ? plural(del.length, 'ingreso', 'ingresos') :
                ingresos ? plural(del.length, 'pago o ingreso', 'pagos e ingresos') : plural(del.length, 'pago', 'pagos');
            texto = !del.length ? 'Ninguno esta semana' : unir([...del.slice(0, 2).map(e => titulo(e, dinero)), ...(del.length > 2 ? [`${del.length - 2} más`] : [])]);
        } else {
            cuenta = plural(del.length, 'recordatorio', 'recordatorios');
            texto = !del.length ? 'Ninguno esta semana' : unir([...del.slice(0, 2).map(e => e.title), ...(del.length > 2 ? [`${del.length - 2} más`] : [])]);
        }
        filasResumen.push({ grupo: k, cuenta, texto });
    }
    return filasResumen;
}

export function detalle(e, hoy, dinero) {
    const partes = [];
    if (e.type === 'event' && e.time) {
        const [h, m] = e.time.split(':');
        partes.push(`${h % 12 || 12}:${m} ${h < 12 ? 'a. m.' : 'p. m.'}`);
    } else partes.push(nombres[e.type]);
    if (e.amount != null) partes.push(dinero(e.amount));
    if (e.private_for) partes.push('Solo para mí');
    if (e.priority === 'high') partes.push('Importante');
    if (['task', 'payment', 'home'].includes(e.type)) {
        if (e.date < hoy) partes.push('Con atraso');
        else if (e.date === hoy) partes.push('Vence hoy');
    }
    return partes.join(' · ');
}
