import { normalizar } from './normalizar.mjs';
// Comprensión del motor propio: decide la intención de la pregunta y saca las entidades
// (categoría, mes, día, término que no existe) a partir de frases típicas y de los datos reales de la casa.
import { finanzas } from './contexto.mjs';
import { controlMusical, pedidoMusical, pedidoCola } from './musica.mjs';
import { limpiar, numeroMes } from './texto.mjs';

// Consejos: se revisan antes que las preguntas abiertas, porque «¿debería ahorrar?» o «¿por qué gastamos tanto en…?»
// los responde el motor con cálculos propios (server/asistente/consejos.mjs).
const T = '(?<termino>[a-z0-9 ]{3,40})';
export const CONSEJOS = [
    { id: 'consejo_categoria', fuertes: [new RegExp(`\\bpor que (gastamos|gaste|gasto|se gasta|se va|hay|llevamos) (tanto|mucho|tan|mas)\\b.*\\b(en|de) ${T}$`),
        new RegExp(`\\bcomo (puedo|podemos|hago|hacemos) (para )?(gastar|gaste|gastemos) menos (en|de) ${T}$`),
        new RegExp(`\\b(ahorrar|ahorro|ahorramos|recortar|recorto|reducir|bajar)( mas| el gasto| los gastos)? (en|de) ${T}$`)] },
    { id: 'analizar_presupuesto', fuertes: [/^(analiza|analizame|revisa|revisame|evalua) (mi|el|nuestro|este) (presupuesto|mes|gastos)\b/, /\bque (opinas|piensas) de\b.*\b(gastos|presupuesto|finanzas)\b/,
        /\bcomo (esta|ves|va|llevo|llevamos) (mi|el|nuestro) presupuesto\b/, /\b(analisis|evaluacion) del (presupuesto|mes)\b/] },
    { id: 'consejo_ahorro', fuertes: [/\b(deberia|deberiamos|debo|debemos|tengo que|tenemos que) (ahorrar|gastar menos|recortar|apretar)/, /\bcomo (puedo|podemos|hago|hacemos) (para )?(ahorrar|gastar menos|recortar)\b/,
        /\b(estrategia|consejos?|tips?|ideas?|plan) (para|de) (ahorr|gastar menos|recortar)/, /\bdonde (puedo|podemos) (recortar|ahorrar)\b/, /\bestamos gastando (mucho|demasiado)\b/, /\bdame (un )?consejo\b.*\b(plata|dinero|gastos|ahorr)/] },
];

// Cada intención: patrones fuertes (confianza 1) y palabras clave (suman confianza parcial).
export const INTENCIONES = [
    { id: 'saludo', fuertes: [/^(hola|holi|buenas|buenos dias|buen dia|buenas tardes|buenas noches|hey|que tal|que mas)( casita)?( como estas)?$/] },
    { id: 'gracias', fuertes: [/^(muchas |mil )?gracias( casita)?$/, /^(ok|okay|listo|perfecto|genial|excelente|chevere|bueno)( gracias)?( casita)?$/] },
    { id: 'ayuda', fuertes: [/\b(que|en que) (puedes|sabes) hacer\b/, /\ben que me (puedes )?ayudar?\b/, /^ayuda$/, /\bque (te )?puedo preguntar\b/, /\bcomo funcionas\b/] },
    { id: 'semana', fuertes: [/\bcomo (viene|va|pinta|esta|se ve) (la|esta) semana\b/, /\bresumen de (la|esta) semana\b/, /\bque tal (la|esta) semana\b/, /\bque hay (para|en) (la|esta) semana\b/] },
    { id: 'pagos', fuertes: [/\bpagos? (proximos?|pendientes?|por vencer|que vencen|de (la|esta) semana)\b/, /\bque (tengo|tenemos|hay) que pagar\b/, /\b(que|cuales) (pagos?|facturas?|cuentas?) (vence|vencen|tengo|tenemos)\b/, /\bvencimientos?\b/, /\bfacturas? pendientes?\b/, /\b(pagos?|facturas?)\b.*\b(proxim[oa]s?|por vencer|vencer|vencen|vence|pendientes?)\b/] },
    { id: 'agenda', fuertes: [/\bque (tengo|tenemos|hay)( en la agenda)? (para )?(hoy|manana|esta semana|el fin de semana)\b/, /\b(mi|la|nuestra) agenda\b/, /\b(eventos|citas|compromisos)( de)? (hoy|manana|esta semana)\b/, /\bque (tengo|tenemos) (pendiente|planeado)\b/] },
    { id: 'compras', fuertes: [/\blista de (compras|super|supermercado)\b/, /\bque (falta|hay que|tengo que|tenemos que|necesito|necesitamos) comprar\b/, /\bcompras pendientes\b/, /\bque (hay|tengo|tenemos) en la lista\b/] },
    { id: 'agregar_compra', fuertes: [/^(agrega|agregame|anade|anademe|anota|apunta|pon|ponme|mete) (?<articulos>.+?) (a|en) la lista(?: (?:de|del|de la|para) (?<lista>.+))?$/] },
    { id: 'tareas', fuertes: [/\b(que )?tareas (pendientes|tengo|tenemos|hay)\b/, /\bque tareas\b/, /\bcomo (van|va) (los|el|mis|nuestros) proyectos?\b/, /\bpendientes de (los )?proyectos\b/] },
    { id: 'equipo_estado', fuertes: [/\b(estado (del?|de la)|a cuanto esta (el|la)|esta (el|la)) (aire|tele|tv|televisor|equipo|ac)\b/, /\b(esta|estan|quedo|quedaron|sigue|siguen) (prendid|encendid|apagad)/, /\bque (equipos? )?(esta|estan|hay|quedo|quedaron) (prendid|encendid)/,
        /\b(deje|dejamos|dejaste|quedo) (algo|el aire|la tele|algun equipo) (prendid|encendid)/, /\ba (cuantos|que) grados (esta|tiene)\b/, /\bcomo esta (el aire|la tele|el clima|el ac)\b/] },
    { id: 'equipo_accion', fuertes: [/^(enciende|prende|apaga|silencia|mutea)\b/, /\bmodo (frio|ventilador|seco|deshumidificar|auto|automatico|calor|ahorro)\b/,
        /\b(ventilador|velocidad)\b(?: del aire)?\s*(en|a|al)?\s*(\d|uno|dos|tres|cuatro|cinco|automatico|bajo|baja|medio|media|alto|alta|minimo|maximo|auto)\b/, /\bapaga(r|me)? (todo|todos)\b/, /\b(enciende|prende|apaga|apagame|prendeme|enciendeme)\b.*\b(aire|ac|tele|tv|television|televisor|clima)\b/,
        /\b(sube|baja|bajale|subele)\b.*\b(volumen|temperatura|aire|grados)\b/, /\b(pon|ponme|ajusta|deja|cambia)\b.*\b(aire|clima|ac)\b.*\b\d{2}\b/, /\b(aire|clima|ac)\b.*\ba \d{2}\b/, /^(tengo|hace|que) (calor|frio)\b/] },
    { id: 'red', fuertes: [/\bcomo (esta|anda|va) (el )?(internet|wifi|la red|la conexion)\b/, /\b(hay|tenemos) internet\b/, /\bse (cayo|fue|va) (el )?internet\b/, /\bvelocidad (del |de )?(internet|la red)\b/, /\bcortes? (de|del) internet\b/, /\binternet (esta )?(lento|caido|fallando)\b/] },
    { id: 'servidor', fuertes: [/\b(memoria|ram|procesador|cpu|temperatura|disco)\b.*\b(servidor|laptop|computadora|pc)\b/, /\b(servidor|laptop|computadora|pc)\b.*\b(memoria|ram|procesador|cpu|temperatura|disco)\b/, /\bcomo (esta|anda|va) (la )?(laptop|computadora|pc|compu|servidor)\b/, /\b(memoria|ram|temperatura|procesador) (de|del) (la )?(laptop|computadora|pc|servidor)\b/, /\bestado del servidor\b/] },
    { id: 'disponible', fuertes: [/\bcuanto (me|nos) queda\b/, /\bcuanto (puedo|podemos) gastar\b/, /\b(dinero|plata) disponible\b/, /\bcuanto (tengo|tenemos) disponible\b/] },
    { id: 'proyeccion', fuertes: [/\bcomo (vamos a|voy a|vamos|voy) (a )?cerrar\b/, /\ba este ritmo\b/, /\bproyeccion\b/, /\b(cuanto|como) (vamos|voy) a terminar\b/] },
    { id: 'comparar', fuertes: [/\bcompar(a|ar|ado|acion)\b.*\bmes\b/, /\b(vs|versus|contra) el mes pasado\b/, /\b(mas|menos) que el mes pasado\b/, /\brespecto al mes pasado\b/] },
    { id: 'gastos_categoria', fuertes: [/\bcuanto (he |hemos |llevo |llevamos |se ha |se han )?(gastado|gaste|gastamos|va|van|llevamos|llevo) (en|de) (?<termino>[a-z0-9 ]{3,40})$/, /\bgastos? (en|de) (?<termino>[a-z0-9 ]{3,40})$/] },
    { id: 'gastos', fuertes: [/\bcomo (voy|vamos|van|ando|andamos)( con)?( (los|el|las|la|mis|nuestros|nuestras))? ?(gastos?|mes|finanzas|plata|dinero|presupuesto|cuentas)?$/, /\bpreocupad[oa]s?\b.*\b(gastos?|plata|dinero|mes|finanzas|presupuesto|cuentas)\b/, /\bme (estoy|estamos) pasando\b/, /\bnos (estamos )?pasando\b/, /\bcuanto (he|hemos|llevo|llevamos) gastado\b/, /\bcuanto (gaste|gastamos)( este mes| en el mes)?$/, /\b(gastos|resumen) del mes\b/, /\bresumen (de gastos|financiero)\b/, /\bcomo (estan|van) las finanzas\b/] },
];
const CLAVES = {
    gastos: ['gasto', 'gastos', 'gastado', 'plata', 'dinero', 'presupuesto', 'finanzas', 'mes'],
    pagos: ['pago', 'pagos', 'factura', 'facturas', 'vence', 'vencen'],
    agenda: ['agenda', 'evento', 'eventos', 'cita', 'citas'],
    compras: ['compras', 'comprar', 'lista'],
    red: ['internet', 'wifi', 'red'],
    servidor: ['laptop', 'servidor', 'computadora'],
    tareas: ['tarea', 'tareas', 'proyecto', 'proyectos'],
};
// Sinónimos frecuentes para encontrar la categoría aunque no se use su nombre exacto.
import vocab from '../../conocimiento/vocabulario/normalizar.json' with {type:'json'};
import { aproximar, equipoMencionado } from './entidades.mjs';
const SINONIMOS = vocab.sinonimos;

// Busca una categoría real en el texto. Devuelve { categoria } o { faltante, cercana }.
export function buscarCategoria(termino, categorias) {
    const t = limpiar(termino).replace(/\b(este mes|el mes pasado|el mes|en el mes|del mes|este ano|hoy|ayer|esta semana|en total|total)\b/g, '').trim();
    if (!t) return {};
    const lista = categorias.map(c => ({ c, n: limpiar(c.name) }));
    const singular = w => w.replace(/(es|s)$/, '');
    const exacta = lista.find(({ n }) => n === t || singular(n) === singular(t) || t.includes(n) || (n.length >= 4 && n.includes(t)));
    if (exacta) return { categoria: exacta.c };
    // Por sinónimo: la categoría puede existir con otro nombre («gasolina» → Transporte). Se avisa que es la más cercana.
    const parecida = aproximar(t,categorias);
    if (parecida) return {categoria:parecida};
    const palabra = t.split(' ').find(w => Object.hasOwn(SINONIMOS,w)) || aproximar(t,Object.keys(SINONIMOS),w=>[w]);
    const destino = palabra && lista.find(({ n }) => n.startsWith(singular(SINONIMOS[palabra])));
    return { faltante: t, cercana: destino?.c || null };
}

function mesDe(texto, hoy) {
    const mesActual = hoy.slice(0, 7);
    if (/\bmes pasado\b|\bmes anterior\b/.test(texto)) {
        const [y, m] = mesActual.split('-').map(Number);
        return new Date(y, m - 2, 1).toLocaleDateString('en-CA').slice(0, 7);
    }
    const nombre = texto.match(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/);
    if (nombre) {
        const i = numeroMes(nombre[1] === 'setiembre' ? 'septiembre' : nombre[1]);
        let y = Number(hoy.slice(0, 4));
        if (i + 1 > Number(hoy.slice(5, 7))) y -= 1;   // un mes que aún no llega se refiere al año pasado
        return `${y}-${String(i + 1).padStart(2, '0')}`;
    }
    return null;
}
const diaDe = texto => /\bmanana\b/.test(texto) && !/\bpor la manana\b/.test(texto) ? 'manana'
    : /\b(esta semana|la semana)\b/.test(texto) ? 'semana' : /\bfin de semana\b/.test(texto) ? 'finde' : /\bhoy\b/.test(texto) ? 'hoy' : null;

// previo: { intencion, entidades } de la pregunta anterior del mismo perfil, para seguimientos («¿y el mes pasado?»).
// Secciones de la app («#id» en la dirección) y cómo se les dice.
const SECCIONES = [['agenda', 'Agenda', /\b(agenda|calendario)\b/], ['gastos', 'Finanzas', /\b(finanzas|gastos|movimientos)\b/], ['pagos', 'Pagos', /\b(pagos|pagos fijos|recibos)\b/],
    ['compras', 'Compras', /\b(compras|lista del super|listas?)\b/], ['proyectos', 'Proyectos', /\b(proyectos?|tareas)\b/], ['dispositivos', 'Hogar', /\b(hogar|dispositivos|equipos|aire)\b/],
    ['entretenimiento', 'Entretenimiento', /\b(entretenimiento|peliculas|series|musica|spotify)\b/], ['redes', 'Red', /\b(red|internet|wifi)\b/], ['servidor', 'Estado', /\b(estado|servidor)\b/],
    ['ajustes', 'Ajustes', /\b(ajustes|configuracion)\b/], ['resumen', 'Inicio', /\b(inicio|resumen)\b/]];
export const seccionDe = texto => { const s = SECCIONES.find(([, , re]) => re.test(texto)); return s ? { id: s[0], nombre: s[1] } : null; };

export function localPrioritaria(pregunta) {
    const texto = limpiar(normalizar(pregunta).texto).replace(/^(?:(?:oye |dime |por favor |casita )+)/, '').replace(/ (por favor|porfa|casita)$/, '');
    if (/\b(reporte|informe|resumen) (?:de |sobre )?(?:la |mi )?(?:red|wifi)\b/.test(texto)) return 'reporte_red';
    if (/\b(red|wifi|internet)\b/.test(texto) && /\b(dispositivos?|equipos?|quien|quienes|conexion)\b/.test(texto)
        && /\b(reporte|informe|resumen|ultima|ultimo|cuando|como estan|estado)\b/.test(texto)) return 'reporte_red';
    if (/\b(reporte|informe|resumen general)\b/.test(texto) && !finanzas.test(texto)) return 'reporte_casa';
    if (/^(adios|no gracias|(?:muchas )?gracias|como estas|que tal|buenos dias|buenas tardes|buenas noches|(?:estoy )?(?:muy )?bien(?: gracias)?(?: y tu)?|de nada|te quiero|(?:ja){2,})$/.test(texto)) return 'charla';
    if (/\b(dispositivos|equipos|quienes?)\b.*\b(red|wifi)\b/.test(texto) && /conectad|^que |^quien/.test(texto)) return 'red_equipos';
    if (/^(?:.*\b(?:clima|klima|pronostico)|que tiempo hace|va a llover|llueve)(?: (?:actual|de|para|en|casa|hoy|ahora|manana|panama))*$/.test(texto)
        && !/^(pon|cambia|apaga|enciende|sube|baja)\b/.test(texto)) return 'clima_actual';
    if (/^(?:(?:pon|cambia a|abre) )?(?:hmi|hdml)\s*[1-9]\d?$/.test(texto)) return 'confirmar_hdmi';
    // «el reporte», «dame el reporte de hoy», «resumen completo», «cómo está la casa»; «reporte de gastos» sigue en finanzas.
    if (/^(?:(?:dame|dime|hazme|haz|quiero|quisiera|muestrame|pasame|mandame|necesito)(?: ver)? )?(?:(?:el|un|mi) )?(?:reporte|informe|resumen general|resumen completo|resumen de (?:la casa|todo|hoy)|resumen del dia|estado general)(?: (?:general|completo|diario|de (?:la casa|todo|hoy)|del dia))*$/.test(texto)
        || /^(?:como esta (?:todo|la casa)|que paso hoy|como va todo|novedades de la casa)$/.test(texto)) return 'reporte_casa';
    if (/^cuanto (recibimos|recibi|hemos recibido) de ingresos( este mes)?$/.test(texto)) return 'ingresos_mes';
    if (/^(?:(?:reproduce|pon|activa) )?(?:(?:a|el) )?dj(?: fabi)?(?:(?: en| de) spotify)?$/.test(texto)) return 'musica_poner';
    if (controlMusical(texto)) return 'musica_control';
}

export function entender(pregunta, { categorias = [], hoy, previo = null, equipos = [], buscarEjemplo } = {}) {
    const texto = limpiar(normalizar(pregunta).texto).replace(/^(casita|oye|oye casita|dime|por favor)\s+/, '').replace(/\s+(por favor|porfa|casita)$/, '');
    const directo=intencion=>({intencion,entidades:{},confianza:1,texto});
    if (/^(?:abre|inicia) spotify en (?:la )?/.test(texto) && equipos.includes(texto.replace(/^(?:abre|inicia) spotify en (?:la )?/,''))) return directo('equipo_accion');
    if (/^(?:haz que alexa diga |(?:cual es el )?estado de alexa$|detectas a (?:la )?echo\b)/.test(texto)) return directo('echo');
    if (/^(?:estoy escuchando alguna cancion|que tengo en spotify|(?:la )?echo\b.*esta sonando|que suena en (?:la )?echo\b.*)$/.test(texto)) return directo('musica_estado');
    if (/^(?:pon musica|reproduce una cancion)$/.test(texto)) return directo('musica_poner');
    if (/^(?:(?:la )?(?:tv|tele|estivi) (?:ya )?esta encendida )?(?:pon|abre|cambia|inicia|ajusta|sube|baja|pongas|quiero que pongas)\b.*\b(?:hdmi\d*|entrada \d+|ventilador|spotify en (?:la )?(?:tele|tv|estivi))\b/.test(texto))
        return directo('equipo_accion');
    if (/^(?:detectas a (?:la )?(?:tv|tele|estivi)|(?:sabes que es|reconoces el aire llamado) ultron|.*modos de ventilador\b.*|.*(?:estado|esta|como va)\b.*\bestivi)$/.test(texto)) return directo('equipo_estado');
    const local = localPrioritaria(pregunta);
    if (local) return { intencion:local, entidades:{}, confianza:1, texto };
    if (/\b(reporte|resumen) (de (las |los )?(finanzas|gastos)|financiero)$/.test(texto))
        return { intencion:'gastos', entidades:{}, confianza:1, texto };
    const aprendido = buscarEjemplo?.(pregunta);
    // Las acciones siempre pasan por sus reglas originales para extraer y validar los datos.
    if (['equipo_accion','musica_poner','recordatorio','crear_evento','cambiar_evento','editar_gasto','borrar_gasto','escena'].includes(aprendido))
        return { intencion:aprendido, entidades:{}, confianza:1, texto };
    if (aprendido === 'viaje') return { intencion:'viaje', entidades:{}, confianza:1, texto };
    if (Object.hasOwn(CLAVES, aprendido)) {
        const entidades = {}, mes = mesDe(texto, hoy), dia = diaDe(texto);
        if (mes) entidades.mes = mes;
        if (dia) entidades.dia = dia;
        return { intencion: aprendido, entidades, confianza: 1, texto };
    }
    // Escenas de la casa: «ya llegué», «me voy a dormir», «me voy / salí de casa».
    if (/^(ya )?(llegue|llegamos)\b|^(ya )?(estoy|estamos) en casa\b|^(me voy|nos vamos) a dormir\b|^(buenas noches|a dormir|hora de dormir)\b|^(ya )?(me voy|nos vamos|sali|salimos)( de (la )?casa)?$/.test(texto))
        return { intencion: 'escena', entidades: {}, confianza: 1, texto };
    // Corregir o quitar un gasto (agregar sigue en el dictado de ai-gastos.mjs).
    if (/^(borra|elimina|quita|anula)\b.*\b(gasto|compra)\b/.test(texto)) return { intencion: 'borrar_gasto', entidades: {}, confianza: 1, texto };
    if (/\b(gasto|compra)\b.*\b(era|eran|fue|fueron|es de|son)\b.*\d|^(cambia|corrige|ajusta|actualiza|edita)\b.*\b(gasto|compra)\b/.test(texto)) return { intencion: 'editar_gasto', entidades: {}, confianza: 1, texto };
    // Ir a una sección: «abre la agenda», «llévame a finanzas».
    if (/^(abre|abreme|ir a|ve a|vamos a|llevame a|muestrame|ensename)\b/.test(texto) && seccionDe(texto)) return { intencion: 'abrir', entidades: { seccion: seccionDe(texto) }, confianza: 1, texto };
    // Agenda y recordatorios: antes que la música y los equipos («pon una alarma», «agrega … al calendario»).
    if (/^(recuerdame|recuerdale|recordarme|avisame|no me dejes olvidar|despiertame|levantame)\b|^(pon|ponme|programa|crea)( una| un)? (alarma|recordatorio)\b/.test(texto)) return { intencion: 'recordatorio', entidades: {}, confianza: 1, texto };
    if (/^(que|cuales) (recordatorios|alarmas)\b|\bmis (recordatorios|alarmas)\b|^(quita|borra|elimina|cancela) (el |la |mi )?(recordatorio|alarma)\b/.test(texto)) return { intencion: 'ver_recordatorios', entidades: {}, confianza: 1, texto };
    if (/^(agrega|agregame|anade|anota|anotame|apunta|crea|pon|ponme|programa|agenda|guarda)\b.*\b(calendario|agenda|evento|cita)\b/.test(texto) && !/\b(lista|compras?|super)\b/.test(texto)) return { intencion: 'crear_evento', entidades: {}, confianza: 1, texto };
    if (/^(borra|elimina|quita|cancela|cambia|mueve|pasa|corre)\b.*\b(evento|cita|del? (lunes|martes|miercoles|jueves|viernes|sabado|domingo)|de (hoy|manana)|al (lunes|martes|miercoles|jueves|viernes|sabado|domingo)|para el|a las)\b/.test(texto)
        && !/\b(gasto|pago|aire|tele|tv|volumen|recordatorio|alarma)\b/.test(texto)) return { intencion: 'cambiar_evento', entidades: {}, confianza: 1, texto };
    if (/^(?:que|cual es la) (?:cancion |musica |tema )?(?:que )?(?:esta sonando|suena|se esta reproduciendo|esta reproduciendo|esta tocando|escucho|estoy escuchando)\b/.test(texto))
        return { intencion:'musica_estado', entidades:{}, confianza:1, texto };
    if (/^(sube|baja) (?:la temperatura|el ventilador)\b/.test(texto))
        return { intencion:'equipo_accion', entidades:{}, confianza:1, texto };
    if (/^(?:elijo )?la pista [123]$/.test(texto) || /^en (?:la |el )?(?:echo|eco|alexa)\b/.test(texto) || pedidoCola(texto) || /^(?:pon|activa) (?:el )?dj\b/.test(texto))
        return { intencion:'musica_poner', entidades:{}, confianza:1, texto };
    if (/^(?:pon|abre|inicia|cambia)\b.*\b(?:hdmi\s*\d+|netflix|youtube|disney|prime video|plex|max)\b|^(?:abre|inicia) .+ en (?:la )?(?:tele|tv|televisor)\b/.test(texto))
        return { intencion:'equipo_accion', entidades:{}, confianza:1, texto };
    // Música: «reproduce Crushed de Freya Skye», y «ponla en la Echo» al elegir el aparato.
    if (pedidoMusical(pregunta) || /^(ponla|ponlo) en (?!modo\b|\d)/.test(texto)) return { intencion: 'musica_poner', entidades: {}, confianza: 1, texto };
    for (const c of CONSEJOS) for (const patron of c.fuertes) {
        const m = texto.match(patron);
        if (!m) continue;
        const entidades = {};
        if (c.id === 'consejo_categoria') {
            const cat = buscarCategoria(m.groups.termino, categorias);
            if (cat.categoria) entidades.categoria = cat.categoria;
            else if (cat.cercana) { entidades.categoria = cat.cercana; entidades.sinonimo = cat.faltante; }
            else if (cat.faltante) { entidades.faltante = cat.faltante; entidades.cercana = cat.cercana; }
            else return { intencion: 'consejo_ahorro', entidades, confianza: 1, texto };
        }
        return { intencion: c.id, entidades, confianza: 1, texto };
    }
    // Preguntas abiertas (opiniones, explicaciones, planes): por ahora las responde el modelo de respaldo.
    if (/^(analiza|analizame|explica|explicame|planifica|planea|recomienda|recomiendame|aconseja|aconsejame|ayudame a (planear|decidir|pensar|organizar))\b|\b(por que|deberia|deberiamos|vale la pena|que opinas|que me recomiendas|consejo|estrategia)\b/.test(texto)) {
        return { intencion: null, entidades: {}, confianza: 0, abierta: true };
    }
    const entidades = {};
    const mes = mesDe(texto, hoy); if (mes) entidades.mes = mes;
    const dia = diaDe(texto); if (dia) entidades.dia = dia;

    let mejor = null;
    for (const intencion of INTENCIONES) {
        for (const patron of intencion.fuertes) {
            const m = texto.match(patron);
            if (m) { mejor = { intencion: intencion.id, confianza: 1, grupos: m.groups || {}, partes: m }; break; }
        }
        if (mejor) break;
    }

    // Equipos por su nombre propio («enciende a Ultron», «¿cómo está Ultron?»): los nombres vienen de Hogar.
    if (!mejor && (equipoMencionado(texto,equipos.map(name=>({name}))) || equipos.some(n => n && (' ' + texto + ' ').includes(' ' + n + ' ')))) {
        if (/\b(enciende|prende|apaga|pon|ponlo|ponla|coloca|colocalo|sube|baja|cambia|deja|dejalo|silencia|ajusta|activa)\b/.test(texto)) return { intencion: 'equipo_accion', entidades: {}, confianza: 1, texto };
        if (/\b(estado|esta|estan|como esta|como va|que tal)\b/.test(texto)) return { intencion: 'equipo_estado', entidades: {}, confianza: 1, texto };
    }
    // Seguimiento corto: «¿y el mes pasado?», «¿y en restaurantes?», «¿y mañana?».
    if (!mejor && previo && /^(y|e|pero|entonces)\b/.test(texto) && texto.split(' ').length <= 7) {
        const resto = texto.replace(/^(y|e|pero|entonces)\s+/, '').replace(/^(en|de)\s+/, '');
        const cat = buscarCategoria(resto, categorias);
        const base = { ...previo.entidades, ...entidades };
        if (cat.categoria && ['gastos', 'gastos_categoria', 'comparar'].includes(previo.intencion)) {
            return { intencion: 'gastos_categoria', entidades: { ...base, categoria: cat.categoria }, confianza: 0.9, seguimiento: true };
        }
        if (mes || dia) return { intencion: previo.intencion, entidades: base, confianza: 0.9, seguimiento: true };
    }

    if (!mejor) {
        // Confianza parcial por palabras clave: sirve para distinguir temas, pero no basta sola para responder.
        const palabras = new Set(texto.split(' '));
        let max = 0, id = null, segunda = null;
        for (const [tema, claves] of Object.entries(CLAVES)) {
            const n = claves.filter(c => palabras.has(c)).length;
            if (n > max) { segunda = id; max = n; id = tema; }
            else if (n && !segunda) segunda = tema;
        }
        // Una pregunta corta y directa sobre un tema («gastos», «agenda de mañana») sí alcanza.
        const corta = texto.split(' ').length <= 4;
        if (id && max && corta) mejor = { intencion: id, confianza: 0.75 };
        else return { intencion: id, entidades, segunda, confianza: max ? 0.6 : 0 };
    }

    if (mejor.intencion === 'gastos_categoria' || mejor.intencion === 'gastos') {
        const termino = mejor.grupos?.termino || texto.match(/\ben (?<t>[a-z]{3,}(?: [a-z]{3,})?)$/)?.groups?.t;
        if (termino) {
            const cat = buscarCategoria(termino, categorias);
            if (cat.categoria) { entidades.categoria = cat.categoria; mejor.intencion = 'gastos_categoria'; }
            else if (cat.faltante && mejor.intencion === 'gastos_categoria') { entidades.faltante = cat.faltante; entidades.cercana = cat.cercana; }
            else if (!cat.faltante) mejor.intencion = 'gastos';
        } else if (mejor.intencion === 'gastos_categoria') mejor.intencion = 'gastos';
    }
    if (mejor.intencion === 'agregar_compra') {
        const g = mejor.grupos;
        // Los artículos se toman de la pregunta original para conservar tildes y eñes («jabón», «piña»).
        const originales = new Map(String(pregunta).split(/[\s,¿?¡!.]+/).filter(Boolean).map(w => [limpiar(w), w.toLowerCase()]));
        entidades.articulos = g.articulos.split(/\s*(?:,| y )\s*/).map(s => s.trim()).filter(Boolean).slice(0, 10)
            .map(a => a.split(' ').map(w => originales.get(w) || w).join(' '));
        if (g.lista) entidades.lista = g.lista.trim();
    }
    // En «compara con el mes pasado», el mes pasado es la referencia, no el mes que se consulta.
    if (mejor.intencion === 'comparar' && /\bmes pasado\b|\bmes anterior\b/.test(texto)) delete entidades.mes;
    if (/\bpreocupad|\bme (estoy|estamos) pasando|\bnos (estamos )?pasando/.test(texto)) entidades.preocupacion = true;
    return { intencion: mejor.intencion, entidades, confianza: mejor.confianza, texto };
}
