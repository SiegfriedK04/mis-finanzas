import { limpiar, dinero } from '../texto.mjs';
import { armarFicha, intereses, temas } from '../investigar.mjs';
import { pasos, duracionViaje, completarFechas } from './viaje.mjs';

const recomendar='Recomiéndame';
const lugares=new Map(['Recomiéndame','Medellín','Bogotá','México','LG','Costa Rica','Nueva York','Panamá'].map(v=>[limpiar(v),v]));
const lugar=t=>lugares.get(t) || (/^[\p{L}]+(?:[ -][\p{L}]+){0,4}$/u.test(t)?t[0].toUpperCase()+t.slice(1):null);
const opcion=(campo,nombre,pregunta,opciones,leer=lugar)=>({campo,nombre,pregunta,opciones,leer});
const presupuesto=opcion('presupuesto','Presupuesto','¿Qué presupuesto total tienes en dólares?',['$500','$1000','$2000',recomendar],
    (t,h,original)=>t==='recomiendame'?recomendar:/^(?:presupuesto (?:de )?)?\$?\s*\d+(?:[,.]\d{1,3})?(?: dolares)?$/i.test(original.trim())?pasos[4].validar(t,h,original):null);
const lista=(t,opciones)=>opciones.filter(o=>limpiar(o).split(' ').some(p=>p.length>2 && t.split(' ').includes(p)));
const viaje=[
    opcion('destino','Destino','¿A dónde vamos?',['Colombia','Costa Rica','México']),
    opcion('fechas','Fechas','¿Qué fechas? Por ejemplo, del 18 al 21 de diciembre.',[]),
    opcion('ciudad','Ciudad','¿En qué ciudad quieres quedarte?',[recomendar]),
    opcion('viajeros','Viajeros','¿Cuántas personas viajan?',['1 persona','2 personas','4 personas'],pasos[3].validar),
    presupuesto,
    opcion('estilo','Estilo','¿Qué estilo prefieres?',['Económico','Medio','Cómodo'],t=>['economico','medio','comodo'].includes(t)?t:null),
    opcion('intereses','Intereses','¿Qué te interesa? Puedes escribir varios.',intereses,t=>lista(t,intereses)),
    opcion('zona','Zona','¿En qué zona buscamos?',[recomendar]),
    opcion('investigar','Temas','¿Qué investigamos?',['Todo',...temas],t=>t==='todo'?temas:lista(t,temas))
];
const compra=[
    opcion('articulo','Artículo','¿Qué artículo quieres comprar?',['Lavadora','Nevera','Televisor']),
    opcion('caracteristicas','Características','¿Qué características buscas?',['Automática','Carga frontal','Sin preferencia','Solo plan local'],
        t=>/^[a-z0-9 -]{2,60}$/.test(t)?t:null),
    presupuesto,
    opcion('marca','Marca','¿Alguna marca preferida?',['LG','Samsung','Sin preferencia'])
];
export function iniciarViaje(t,hoy) {
    const duracion=duracionViaje(t);
    const consulta=/\b(?:presupuesto|cuanto (?:me )?(?:necesito|cuesta|sale))\b/.test(t);
    const frase=consulta && duracion ? t.replace('de '+duracion,duracion).replace(duracion+' ','')
        .replace(/(?:presupuesto|necesito)(?: para)? (?:a|en) /,'viaje a ') : t;
    const hipotetico=/\b(?:si quisier(?:a|amos)|est(?:oy|amos) pensando en|(?:me|nos) gustaria|que tal un viaje|nos vamos a|ayudame a (?:planear|organizar|armar) un (?:plan|viaje))\b/.test(t);
    const pedido=hipotetico ? frase.replace(/\b(?:nos vamos a|conocer|plan para|plan a|viaje para) /,'viaje a ') : frase;
    const m=pedido.match(/\b(?:ir|viajar|viaje|vacaciones|viajemos) (?:a|en) (.+?)(?= en | del? | desde | para | con | el | por | somos | ayudame |$)/);
    if (!m) return;
    const planExplicito=/\b(?:(?:quiero|queremos|vamos a|plan(?: de viaje)? para) ir|plan de viaje) a /.test(t);
    if (!planExplicito && !hipotetico && !consulta && /^(nueva york|new york|nyc?)$/.test(m[1])) return;
    if (/^(?:ahorrar|pagar|comprar|gastar|reducir|invertir|organizar|mejorar)\b/.test(m[1])) return;
    const destino=lugar(m[1]);
    const d={destino};
    d.aviso=completarFechas(d,t,hoy);
    if (['Bogotá','Medellín','Cartagena'].includes(destino)) Object.assign(d,{destino:'Colombia',ciudad:destino});
    const ciudad=t.match(/\b(bogota|medellin|cartagena)\b/);
    if (ciudad) d.ciudad=lugar(ciudad[1]);
    d.estilo=t.match(/\b(economico|medio|comodo)\b/)?.[1];
    const gustos=lista(t,intereses);
    if (gustos.length) d.intereses=gustos;
    if (/\b(?:con mi pareja|los dos)\b/.test(t)) d.viajeros=2;
    if (consulta) d.presupuesto=recomendar;
    const viajeros=t.match(/\b(?:somos )?(\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) (?:personas|viajeros)\b/);
    if (viajeros) d.viajeros=pasos[3].validar(viajeros[1]);
    const gasto=t.match(/\bpresupuesto (?:de )?\$?(\d+)\b(?! dias?)/);
    if (gasto) d.presupuesto=presupuesto.leer(gasto[1],hoy,gasto[1]);
    return d;
}
export function iniciarCompra(t) {
    const marca=t.match(/\b(lg|samsung|whirlpool|mabe|bosch|panasonic|sony)\b/)?.[1];
    const capacidad=t.match(/\b\d{1,3} ?(?:kg|lb|cm|litros|pulgadas|gb|hz)\b/)?.[0];
    const precio=t.match(/\bpresupuesto (?:de )?\$?(\d+)\b/);
    const producto=t.replace(marca||'','').trim().replace(/^(un|una|el|la) /,'').split(/\s+(?:de|con|para|por|marca|y)\s+/)[0];
    const articulo=lugar(producto);
    return {articulo,marca:marca && lugar(marca),caracteristicas:capacidad,
        presupuesto:precio && presupuesto.leer(precio[1],null,precio[1])};
}
export function avance(c,entrada,hoy) {
    const pasos=c.plantilla==='viaje'?viaje:compra;
    const d=c.datos;
    const flexible=()=>!d.fechas && d.mes && d.dias && !d.salida && !d.aviso;
    const actual=()=>pasos.find(p=>!d[p.campo] && !(p.campo==='fechas' && flexible()));
    const antes=JSON.stringify(d);
    let nota='';
    if (entrada && actual()) {
        const p=actual(), t=limpiar(entrada);
        if (pasos===viaje && /^(?:estoy muy bien|hola|gracias|que |como |cuanto |dime |pon |abre |reproduce |apaga |enciende )/.test(t) && !/\bvisa\b/.test(t)) return null;
        if (pasos===viaje && /^somos /.test(t)) d.viajeros=viaje[3].leer(t) || d.viajeros;
        else if (pasos===viaje && /hotel.*(?:no tan caro|barato|economico)/.test(t)) {
            d.estilo='economico';
            nota='Anoté un hotel económico. ';
        } else if (pasos===viaje && d.visa && /\bvisa\b/.test(t)) {
            nota='La visa de turista de EE. UU. para panameños cuesta '+(d.verificada?'':'aproximadamente ')+dinero(d.visa)+' por persona. ';
        } else if (p.campo==='fechas' || flexible() && /^(?:el )?\d{1,2}$/.test(t)) d.aviso=completarFechas(d,t,hoy);
        else {
            const valor=p.leer(t==='no se'?limpiar(p.opciones.at(-1)):t,hoy,entrada);
            if (valor && (!Array.isArray(valor)||valor.length)) d[p.campo]=valor;
        }
    }
    if (flexible() && d.destino==='Nueva York') d.ciudad=d.destino;
    if (entrada && pasos===viaje && antes===JSON.stringify(d) && !nota && !d.aviso) return null;
    const p=actual();
    const resumen=pasos.filter(p=>d[p.campo]).map(({campo,nombre})=>({campo:nombre,valor:
        campo==='fechas'?d.fechas.ida+' al '+d.fechas.vuelta+' · '+d.fechas.noches+' noches':
        campo==='presupuesto' && typeof d.presupuesto==='number'?dinero(d.presupuesto):
        Array.isArray(d[campo])?d[campo].join(', '):String(d[campo])}));
    if (d.dias && !d.fechas) resumen.push({campo:"Días",valor:String(d.dias)});
    if (d.visa) resumen.push({campo:'Visa B1/B2'+(d.verificada?'':' aproximada'),valor:dinero(d.visa*(d.viajeros||1))});
    if (flexible()) resumen.push({campo:'Mes flexible',valor:d.mes});
    if (p) {
        let pregunta=p.pregunta;
        if (p.campo==='fechas') {
            if (d.mes) resumen.push({campo:'Mes',valor:d.mes});
            if (d.periodo) resumen.push({campo:'Periodo',valor:d.periodo});
            pregunta=d.aviso || (d.salida && !d.mes ? '¿De qué mes y año?' :
                d.salida ? '¿Cuántos días durará el viaje?' :
                d.mes ? '¿Cuántos días quieres viajar en '+d.mesTexto+'?' :
                d.periodo ? '¿Qué día empieza ese periodo?' : pregunta);
        }
        const botones=p.campo==='fechas' && (d.mes || d.salida || d.periodo || d.aviso) ? [] :
            p.campo==='fechas'?['diciembre','julio'].map(m=>'Del 1 al '+(d.dias||4)+' de '+m) :
            p.campo==='ciudad' && limpiar(d.destino)==='colombia'?['Bogotá','Medellín','Cartagena',recomendar]:p.opciones;
        const opciones=botones.map(text=>({text,label:text}));
        if (pasos===viaje && pregunta===c.ultima) pregunta='Podemos seguir con '+p.nombre.toLowerCase()+' cuando quieras.';
        c.ultima=pregunta;
        return {answer:nota+pregunta,choices:opciones,guia:{id:c.id,plantilla:c.plantilla,titulo:d.destino||d.articulo||'Plan',
            paso:pasos.indexOf(p)+1,total:pasos.length,pregunta,opciones,resumen,puedeCancelar:true}};
    }
    let fechas=d.fechas;
    if (flexible()) {
        const ida=d.mes+'-01';
        fechas={ida,vuelta:new Date(Date.parse(ida)+(d.dias-1)*86400000).toISOString().slice(0,10),noches:d.dias-1};
        resumen.push({campo:'Fechas de referencia para buscar',valor:ida+' al '+fechas.vuelta});
    }
    const tipo=c.plantilla==='viaje'?'viaje':'compra';
    c.ficha=armarFicha(tipo,{...d,...fechas});
    return tarjeta(c,resumen.map(r=>r.campo+' · '+r.valor));
}
export function tarjeta(c,lineas) {
    if (c.ficha.tipo==='viaje') lineas.unshift('Origen · Ciudad de Panamá');
    return {answer:'Revisa la ficha antes de buscar en internet.',ficha:{id:c.id,tipo:c.ficha.tipo,lineas,estado:'borrador'},
        choices:[{label:'Buscar',text:'buscar ficha '+c.id,primary:true},{label:'Cambiar',text:'cambiar ficha '+c.id}]};
}

