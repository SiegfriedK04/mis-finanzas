import { clave, intenciones } from './clasificador.mjs';
import { aclararOrden, ordenCasa, necesitaContexto } from './contexto.mjs';
import { equipoMencionado } from './entidades.mjs';
import { entender } from './entender.mjs';
import { sugerencias } from './aprendizaje.mjs';
import { limpiar } from './texto.mjs';

const consultas={
    gastos:'cuánto gastamos', pagos:'qué pagos vencen', compras:'qué falta comprar', tareas:'qué tareas tengo',
    agenda:'mi agenda', red:'cómo está internet', servidor:'cómo está la laptop', semana:'cómo viene la semana',
    saludo:'hola', gracias:'mil gracias', charla:'cómo estás', ayuda:'qué puedes hacer', musica_estado:'qué suena',
    equipo_estado:'qué equipos están encendidos', red_equipos:'quién está conectado al wifi',
    reporte_red:'reporte de red', reporte_casa:'reporte general', clima_actual:'cómo está el clima',
    ingresos_mes:'cuánto recibimos de ingresos', disponible:'cuánto nos queda', proyeccion:'cómo vamos a cerrar',
    comparar:'compara con el mes pasado', consejo_ahorro:'cómo puedo ahorrar', analizar_presupuesto:'analiza mi presupuesto',
    ver_recordatorios:'mis recordatorios'
};

// No tomar nunca argumentos de los vecinos. Una orden necesita verbo y objeto explícitos en el dictado.
function canonica(id,t) {
    if (/\b(no|nunca|tampoco|excepto|sin)\b/.test(t)) return;
    if (id==='musica_poner' && /^(pon a sonar|toca el tema|ponme el tema|quiero oir la pista) .+/.test(t))
        return t.replace(/^(pon a sonar|toca el tema|ponme el tema|quiero oir la pista) /,'reproduce la canción ');
    if (id==='equipo_accion' && /^(arranca|arrancame|prendeme) (el aire|la tele|el televisor|el split)$/.test(t))
        return t.replace(/^\w+ /,'enciende ');
    if (id==='agregar_compra' && /^(anota|apunta|mete|agrega) .+ (pal super|pa comprar)$/.test(t))
        return t.replace(/ (pal super|pa comprar)$/,' a la lista');
    if (id==='abrir' && /^(entra a|pasame a|quiero ir a) /.test(t)) return t.replace(/^(entra a|pasame a|quiero ir a) /,'abre ');
    if (id==='gastos_categoria' && /^(cuanto se fue en|que gaste en|total de) /.test(t))
        return t.replace(/^(cuanto se fue en|que gaste en|total de) /,'cuánto gastamos en ');
    const base=consultas[id];
    if (!base || /\d/.test(t)) return;
    const fecha=t.match(/\b(hoy|manana|este mes|mes pasado|esta semana|ayer)\b/)?.[0];
    return fecha ? base+' '+fecha:base;
}

export function interpretar(texto,opciones,vocab,profile,registro) {
    const t=clave(texto), pred=vocab.clasificar(profile,texto);
    const {intencion:id,segunda,nivel}=pred;
    const nombres=opciones.equipos;
    // Comentarios y preguntas generales no solicitan controlar un aparato.
    if (nivel!=='alta' && /^(?:me gusta |vi |como se |que significa |que es |cuentame un |ayudame a planear |(?:y )?(?:si |para |alcanza )|.*\b(?:dijo|era mejor)\b)/.test(limpiar(texto))) return {};
    const menciona=nombre=>nombre && (' '+t+' ').includes(' '+limpiar(nombre)+' ');
    const casa=ordenCasa(texto) || necesitaContexto(t.replace(/\b(?:mi )?cuenta (?:es |numero )?\d{6,}/g,'')) ||
        /\b(tele|televisor|aire|split|echo|alexa|spotify|musica|canciones?|volumen|hdmi|alarmas?|recordatorios?|wifi|mi red)\b/.test(t) ||
        nombres.some(menciona) || equipoMencionado(t,nombres.map(name=>({name}))) ||
        opciones.categorias.some(c=>menciona(c.name)) ||
        opciones.musica().some(p=>menciona(p.title) || p.artists?.some(menciona));
    if (nivel==='baja') {
        if (ordenCasa(texto)) return {respuesta:aclararOrden(texto)};
        if (casa) return {respuesta:{answer:'¿Qué quieres consultar o cambiar en casa?',model:'Casita'}};
        return {};
    }
    registro.clasificador=true;
    if (nivel==='alta') {
        const pedido=canonica(id,t);
        if (pedido) {
            const resultado=entender(pedido,opciones);
            if (resultado.confianza>=0.7 && resultado.intencion===id) return {resultado,pedido};
        }
    }
    return {respuesta:{...sugerencias(id,texto,segunda,intenciones,consultas),model:'Casita'}};
}
