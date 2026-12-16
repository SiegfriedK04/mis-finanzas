import { pasos, ahorro, botones } from './viaje.mjs';
import { dinero } from '../texto.mjs';

const mes = { ...pasos[1], pregunta:'¿Para qué mes lo planeamos?', defecto:'Próximo mes',
    opciones:['Próximo mes','En tres meses','En seis meses'],
    validar(t,hoy) {
        const plazo = /proximo mes|mes que viene/.test(t) ? 1 : /en tres meses/.test(t) ? 3 : /en seis meses/.test(t) ? 6 : 0;
        const [y,m] = hoy.split('-').map(Number);
        return plazo ? new Date(Date.UTC(y,m-1+plazo,1)).toISOString().slice(0,7) : pasos[1].validar(t,hoy);
    }, pista:/mes|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre/ };
const monto = (defecto,pregunta) => ({ ...pasos[4], defecto, pregunta, opciones:['$100',defecto,'$1000'],
    pista:/presupuesto|precio|\$|dolares|^\w+ \d+$/ });
const detalle = (nombre,pregunta,opciones,pista) => ({campo:'detalle',nombre,pregunta,opciones,pista,defecto:opciones[0],
    validar:t=>opciones.find(o=>t.includes(o.toLowerCase())) || null });

export const plantillas = {
    compra_grande:{
        titulo:'Compra grande', inicio:/^(?:quiero|queremos|vamos a) comprar (.+)$/,
        pasos:[monto('$500','¿Cuánto quieres gastar en total con entrega?'),mes,
            detalle('Entrega','¿Necesitas entrega a domicilio?',['Con entrega','Retiro en tienda'],/entrega|retiro/)],
        partes:d=>d.detalle==='Con entrega' ? ['Producto','Entrega e instalación',90] : ['Producto','Transporte',95],
        tareas:d=>['Comparar precios y garantías', 'Confirmar medidas y disponibilidad', 'Coordinar '+d.detalle.toLowerCase()],
    },
    evento:{
        titulo:'Evento', inicio:/^(?:planeemos|planea|organicemos|organiza|quiero organizar) (?:el |la |un |una )?((?:cumpleanos|fiesta|evento|aniversario|reunion)\b.*)$/,
        pasos:[mes,{...pasos[3],pregunta:'¿Cuántas personas asistirán?',opciones:['5 personas','10 personas','20 personas'],
            defecto:'10 personas',validar:t=>{const n=Number(t.match(/-?\d+/)?.[0]);return n>0 && n<=1000 ? n : pasos[3].validar(t)}},
            monto('$300','¿Qué presupuesto tienes para la celebración?')],
        partes:()=>['Comida y bebidas','Lugar y decoración',65],
        tareas:d=>['Confirmar lugar y fecha','Invitar a '+d.personas+' personas','Cotizar comida y bebidas'],
    },
    presupuesto_mes:{
        titulo:'Presupuesto mensual', inicio:/^(?:armemos|arma|planeemos|organiza|quiero armar|hagamos) (?:el |un )?presupuesto\b/,
        pasos:[mes,monto('$800','¿Qué límite de gastos quieres fijar para el mes?'),
            detalle('Prioridad','¿Qué quieres priorizar?',['Necesidades','Ocio'],/necesidades|ocio/)],
        partes:d=>['Necesidades','Ocio',d.detalle==='Ocio'?70:90],
        tareas:()=>['Revisar ingresos y pagos fijos','Asignar límites por categoría','Comparar gastos con el límite semanal'],
    },
    proyecto_casa:{
        titulo:'Proyecto de casa', inicio:/^(?:quiero|queremos|vamos a|planeemos) ((?:pintar|remodelar|renovar|reparar|arreglar) .+)$/,
        pasos:[monto('$250','¿Cuánto quieres invertir en el proyecto?'),mes,
            detalle('Trabajo','¿Quién hará el trabajo?',['Nosotros','Contratista'],/nosotros|contratista/)],
        partes:d=>d.detalle==='Nosotros'?['Materiales','Herramientas',80]:['Materiales','Mano de obra',60],
        tareas:d=>['Medir el área y listar materiales',d.detalle==='Nosotros'?'Preparar herramientas':'Pedir cotizaciones','Comprar materiales y preparar el espacio'],
    },
};
for (const p of Object.values(plantillas)) {
    p.opciones = ['meta','proyecto','avisos'].map(tipo=>({tipo,label:botones[tipo],text:botones[tipo]+' para '+p.titulo}));
}

export function planCasa({plantilla,datos,store,hoy}) {
    const p = plantillas[plantilla], {mes,presupuesto:total} = datos;
    const [principal,extra,porcentaje] = p.partes(datos);
    const monto = Math.round(total*porcentaje)/100;
    const partes = [{nombre:principal,monto},{nombre:extra,monto:Math.round((total-monto)*100)/100}];
    const titulo = datos.nombre || p.titulo+' · '+mes;
    const plan = { titulo, fechas:{mes}, costos:{total,moneda:'USD',partes},
        ahorro:ahorro(store,hoy,total,mes,'la meta'), pendientes:p.tareas(datos) };
    if (plantilla==='presupuesto_mes') {
        const {scheduledRecurring=0,incomesExpected=0,goalCommitment=0} = store.summary(mes);
        const fijos = Math.min(total,scheduledRecurring);
        const variable = Math.round((total-fijos)*100)/100;
        const necesidades = Math.round(variable*porcentaje)/100;
        plan.costos.partes = [{nombre:'Pagos fijos',monto:fijos},{nombre:principal,monto:necesidades},
            {nombre:extra,monto:Math.round((variable-necesidades)*100)/100}];
        const nota = scheduledRecurring>total ? 'Faltan '+dinero(scheduledRecurring-total)+' para cubrir los pagos fijos.' :
            'Tras los gastos y aportes previstos quedarían '+dinero(incomesExpected-total-goalCommitment)+'.';
        return {plan,answer:titulo+'. Límite de '+dinero(total)+'. '+nota+' Esta propuesta conserva los límites guardados.'};
    }
    const detalle = datos.personas ? dinero(total/datos.personas)+' por persona.' : datos.detalle+'.';
    return { plan, answer:titulo+' para '+mes+'. Distribución sugerida de '+dinero(total)+'. '+detalle };
}
