import ny from '../../../conocimiento/destinos/nueva-york.json' with { type: 'json' };
import { limpiar, dinero } from '../texto.mjs';

export const tarifaVisa=ny.visa['B1/B2'];
const meses = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const dos = n => String(n).padStart(2,'0');
const numero = max => t => {
    const palabras = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez'.split(' ');
    const n = Number(t.match(/-?\d+/)?.[0] ?? palabras.findIndex(p => t.split(' ').includes(p)));
    return n > 0 && n <= max ? n : null;
};
function mes(t,hoy) {
    const i = meses.findIndex(m => t.replace('setiembre','septiembre').split(' ').includes(m)) + 1;
    const mm = i || Number(t.match(/^(?:20\d\d-)?(\d{1,2})$/)?.[1]);
    if (!(mm >= 1 && mm <= 12)) return null;
    const anio = Number(t.match(/\b20\d\d\b/)?.[0] || Number(hoy.slice(0,4)) + Number(mm <= Number(hoy.slice(5,7))));
    const fecha = anio + '-' + dos(mm);
    return fecha+'-01' > hoy ? fecha : null;
}
export const duracionViaje=t=>t.match(/\b(una semana|(?:\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) dias?)\b/)?.[1];

// Conserva los fragmentos hasta tener una fecha de salida y una duración.
export function completarFechas(d,t,hoy) {
    if (d.salida && d.mes && !d.dias && /^\d{1,2}$/.test(t)) t+=' dias';
    const duracion=duracionViaje(t);
    const dias=duracion==='una semana'?7:duracion && numero(30)(duracion);
    if (dias) d.dias=dias;
    const mes=meses.find(m=>t.replace('setiembre','septiembre').split(' ').includes(m));
    const anio=t.match(/\b20\d\d\b/)?.[0];
    const rango=t.match(/\b(\d{1,2}) (?:al?|hasta el|-) (?:[a-z]+ )?(\d{1,2})\b/);
    const dia=rango?.[1] || t.match(/(?:^|\b(?:el|desde|del|dia) )(\d{1,2})(?= de |$)/)?.[1];
    if (mes && mes!==d.mesTexto) {
        d.mesTexto=mes;
        if (d.mes) delete d.anio;
    }
    if (anio) d.anio=anio;
    if (dia) d.salida=Number(dia);
    if (rango) d.fin=Number(rango[2]);
    else if (dia || dias) delete d.fin;
    const periodo=t.match(/\b(?:(?:primera|segunda|tercera|cuarta|ultima) semana|puente) de .+$/)?.[0];
    if (periodo) d.periodo=periodo;
    if (!d.mesTexto) return;
    const mm=dos(meses.indexOf(d.mesTexto)+1);
    const dd=dos(d.salida??31);
    const y=d.anio || Number(hoy.slice(0,4))+Number(mm+'-'+dd<hoy.slice(5));
    d.mes=y+'-'+mm;
    if (d.mes<hoy.slice(0,7)) {
        delete d.anio;
        delete d.mes;
        delete d.salida;
        delete d.fin;
        return 'Ese mes ya pasó. ¿Qué fecha futura prefieres?';
    }
    if (d.salida==null) return;
    const ida=d.mes+'-'+dd;
    const noches=d.fin!=null?d.fin-d.salida:d.dias-1;
    const inicio=Date.parse(ida);
    if (ida<hoy || !Number.isFinite(inicio) || !new Date(inicio).toISOString().startsWith(ida)
        || (d.fin!=null && (noches<1 || new Date(inicio+noches*864e5).getUTCDate()!==d.fin))) {
        delete d.salida;
        delete d.fin;
        return 'Esa fecha no es válida o ya pasó. ¿Qué fecha futura prefieres?';
    }
    if (noches>0) d.fechas={ida,vuelta:new Date(inicio+noches*864e5).toISOString().slice(0,10),noches};
}
export function fechasViaje(t,hoy) {
    const datos={};
    completarFechas(datos,t,hoy);
    return datos.fechas || null;
}
const paso = (campo, nombre, pregunta, opciones, validar, defecto, pista) =>
    ({ campo, nombre, pregunta, opciones, validar, defecto, pista });
export const pasos = [
    paso('destino','Destino','¿A dónde vamos? Puedes elegir cualquier destino.', ['Nueva York','Colombia','México'],
        t => /\b(nueva york|new york|nyc?)\b/.test(t) ? 'Nueva York' : null, 'Nueva York', /nueva york|new york|\bnyc?\b/),
    paso('mes','Mes','¿En qué mes quieres viajar?', ['Marzo','Julio','Diciembre'], mes, 'Julio', new RegExp(meses.join('|'))),
    paso('dias','Días','¿Cuántos días? Elige entre 1 y 30.', ['3 días','5 días','7 días'], numero(30), '5 días', /\bdias?\b/),
    paso('personas','Personas','¿Cuántas personas viajan?', ['1 persona','2 personas','4 personas'],
        t => /pareja|los dos/.test(t) ? 2 : numero(20)(t), '2 personas', /personas?|viajeros?|somos/),
    paso('presupuesto','Presupuesto','¿Cuál es el presupuesto total en dólares?', ['$2000','$3500','$5000'],
        (t,h,original) => {
            const cantidad = original.replace(/(\d)[,. ](?=\d{3}\b)/g,'$1').replace(',','.');
            const n = Number(cantidad.match(/-?\d+(?:\.\d+)?/)?.[0]) * (/\bmil\b/.test(t) ? 1000 : 1);
            return n > 0 && n <= 1e6 ? n : null;
        }, '$3500', /presupuesto|\$|dolares/),
    paso('intereses','Intereses','¿Qué te gustaría hacer?', ['Museos y parques','Compras','Comida y vistas'],
        t => /[a-z]{3}/.test(t) ? t.slice(0,120) : null, 'Museos y parques', /intereses|museos|compras|parques/),
    paso('ritmo','Ritmo','¿Qué ritmo prefieres?', ['Tranquilo','Moderado','Intenso'],
        t => /tranquil|relajad|suave|lento/.test(t) ? 'tranquilo' : /medio|normal|moderad|equilibrad/.test(t) ? 'moderado' :
            /intens|rapid|activ/.test(t) ? 'intenso' : null, 'Moderado', /ritmo|tranquil|moderad|intens/),
    paso('hospedaje','Hospedaje','¿Qué tipo de hospedaje buscas?', ['Hostal','Hotel económico','Hotel medio','Hotel superior'],
        t => /host[ae]l/.test(t) ? 'hostal' : /econom|barato/.test(t) ? 'hotel económico' : /superior|lujo/.test(t) ?
            'hotel superior' : /hotel|medio|normal/.test(t) ? 'hotel medio' : null, 'Hotel medio', /hotel|hostal|hospedaje/),
];

export const botones = {
    meta: 'Crear meta de ahorro', proyecto: 'Crear proyecto con tareas',
    agenda: 'Agregar fechas a la agenda', avisos: 'Crear recordatorios',
};
export const opcionesPlan = Object.entries(botones).map(([tipo,label]) => ({ tipo, label, text: label + ' del viaje' }));

export function ahorro(store,hoy,total,mes,objetivo='el viaje') {
    const [y,m] = hoy.split('-').map(Number);
    let libre = 0;
    for (let i=1;i<=3;i++) {
        const anterior = new Date(Date.UTC(y,m-1-i,1)).toISOString().slice(0,7);
        libre += store.summary(anterior).realBalance;
    }
    const mensual = Math.max(0,Math.floor(libre*100/3)/100);
    const meses = mensual ? Math.ceil(total/mensual) : null;
    const disponibles = (Number(mes.slice(0,4))-y)*12 + Number(mes.slice(5))-m;
    const nota = mensual ? 'Promedio libre de los tres meses completos anteriores, descontando los aportes. ' +
        (meses > disponibles ? 'Para llegar a tiempo harían falta ' + dinero(Math.ceil(total/Math.max(1,disponibles))) + ' al mes.' : 'Ese ritmo cubriría '+objetivo+'.') :
        'Sin saldo libre suficiente en los tres meses anteriores para estimar el plazo.';
    return { mensual, meses, metaId: null, nota };
}

function calcular(datos) {
    const { dias, personas, intereses, ritmo, hospedaje } = datos;
    const noches = dias-1, habitaciones = hospedaje === 'hostal' ? personas : Math.ceil(personas/2);
    const { viaje, topeSemanal } = ny.metro;
    const metro = Math.floor(dias/7)*topeSemanal + Math.min(topeSemanal,dias%7*2*viaje);
    const rutas = ny.atracciones.map(([lugar,precio,claves,paseo],i) => ({
        lugar, precio, paseo, barrio: ny.barrios[i], afinidad: claves.split(' ').filter(c=>intereses.includes(c)).length,
    })).sort((a,b)=>b.afinidad-a.afinidad);
    let entradas = 0;
    const itinerario = Array.from({length:dias},(_,i)=>{
        const r = rutas[i%rutas.length];
        const actividades = i >= rutas.length ? ['Tiempo libre para ' + intereses] : [r.lugar];
        if (i < rutas.length) entradas += r.precio;
        if (ritmo !== 'tranquilo') actividades.push(r.paseo);
        if (ritmo === 'intenso') actividades.push('Recorrido a pie por ' + r.barrio);
        return { dia:i+1, titulo:r.barrio, actividades };
    });
    const partes = [
        { nombre:'Vuelo', monto:ny.vuelo*personas, nota:'Ida y vuelta desde Panamá, estimación por persona de '+dinero(ny.vuelo) },
        { nombre:'Hospedaje', monto:noches*habitaciones*ny.noche[hospedaje], nota:noches+' noches en '+hospedaje },
        { nombre:'Comida', monto:dias*personas*ny.comida[ritmo] },
        { nombre:'Transporte', monto:metro*personas, nota:'Dos viajes diarios por persona a $3, con tope OMNY de $35 cada siete días.' },
        { nombre:'Atracciones', monto:entradas*personas },
        { nombre:'Visa B1/B2', monto:(datos.conVisa ? 0 : (datos.visa || tarifaVisa)*personas),
            nota:'Solo si hace falta. '+dinero(datos.visa || tarifaVisa)+' por solicitud. Cargo extra de '+dinero(ny.visa.extra)+' '+ny.visa.estado+', excluido.' },
    ];
    const total = partes.reduce((s,p)=>s+p.monto,0);
    return {total,partes,itinerario};
}

export function recomendarPresupuesto(d) {
    const dias=d.dias || (d.fechas && d.fechas.noches+1);
    const personas=d.viajeros || d.personas;
    if (!dias || !personas || d.destino!=='Nueva York') return;
    const hospedaje=d.hospedaje || ({economico:'hotel económico',comodo:'hotel superior'}[d.estilo] || 'hotel medio');
    const {total}=calcular({...d,dias,personas,hospedaje,ritmo:d.ritmo||'moderado',intereses:d.intereses||[]});
    d.presupuesto=Math.ceil(total/50)*50;
    const mes=d.mes || d.fechas?.ida.slice(0,7);
    const cuando=mes?meses[Number(mes.slice(5))-1]+' de '+mes.slice(0,4):'el mes elegido';
    return 'Te propongo un presupuesto aproximado de '+dinero(d.presupuesto)+' para '+personas+' personas, '+dias+' días en '+cuando+' con '+hospedaje+'. ';
}

export async function planViaje({ datos, store, hoy, clima }) {
    const {destino,mes,dias,personas,presupuesto}=datos;
    const {total,partes,itinerario}=calcular(datos);
    const pendientes = ['Verificar pasaportes y visas', 'Cotizar vuelos y hospedaje', 'Confirmar fechas y reservar entradas'];
    const vencido = Date.parse(hoy)-Date.parse(ny.actualizado)>ny.vigenciaDias*864e5;
    if (vencido) pendientes.unshift('Actualizar los precios antes de reservar. Las referencias superan los 90 días.');
    const plan = { aviso:'Son precios aproximados. Si quieres, los reviso en internet.', titulo:'Viaje a '+destino, destino, fechas:{ mes,dias }, costos:{ total, moneda:'USD', partes },
        itinerario, clima:await clima(ny.coordenadas,mes), ahorro:ahorro(store,hoy,total,mes), pendientes,
        fuente:{ conocimiento:'nueva-york.json', actualizado:ny.actualizado } };
    const answer = 'Para '+personas+(personas===1?' persona':' personas')+', '+dias+' días en '+destino+' en '+meses[Number(mes.slice(5))-1]+
        ', calculo unos '+dinero(total)+'. '+partes.filter(p=>p.monto).map(p=>p.nombre+' '+dinero(p.monto)).join(', ')+'. '+
        plan.aviso+(presupuesto && total>presupuesto?' Supera tu presupuesto en '+dinero(total-presupuesto)+'.':'')+
        (datos.conVisa || datos.visa ? '' : ' Incluí la visa por si hace falta. Si ya la tienen, dime «ya tenemos visa».')+
        (vencido ? ' '+pendientes[0] : '');
    return { plan, answer, choices:opcionesPlan };
}
