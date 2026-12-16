import { pedidoMusical, pedidoCola, controlMusical } from './musica.mjs';
import { limpiar } from './texto.mjs';

export const finanzas = /\b(gast\w*|ingresos?|finanz\w*|financier\w*|pagos?|pagar|pague|facturas?|dinero|plata|presupuesto|saldo|ahorr\w*|quincena|sueldo|salario|deudas?|cuentas?|tarjetas?|budget|income|spent|expenses?)\b/;

export function necesitaContexto(pregunta) {
    const t = limpiar(pregunta);
    return finanzas.test(t) || /\b(supermercado este mes|agenda|citas?|eventos?|compras|tareas?|hogar|mi casa|la casa|cuanto (?:me |nos )?queda)\b/.test(t);
}

export function ordenCasa(pregunta, deCasa) {
    const t = limpiar(pregunta);
    if (/^(?:casita )?como (?:se|puedo|podemos) /.test(t)) return false;
    if (pedidoMusical(pregunta) || pedidoCola(t) || controlMusical(t)) return true;
    if (/^(?:elijo )?la pista [123]$|^en (?:la |el )?(?:echo|eco|alexa)\b/.test(t)) return true;
    if (!/\b(pongo|pon|ponme|ponla|poner|reproduce|reproduceme|reproducir|pausa|pausar|deten|sube|subir|baja|bajar|enciende|encender|prende|apaga|apagar|cambia|cambiar|abre|abrir|inicia|reanuda|sigue|ajusta|toca|salta|agrega|anade)(le|me|lo|la)?\b/.test(t)) return false;
    return deCasa || /\b(musica|cancion(?:es)?|tele|television|tv|televisor|aire|echo|alexa|spotify|ventilador|hdmi\d*|cola|dj)\b/.test(t) || /\b(reproduce|reproduceme|reproducir|pausa|pausar|volumen|temperatura|eco|hmi\d*|hdml\d*|netflix|youtube|pantalla|bocina|ac)\b/.test(t) || /^(?:(?:ok|oye|casita|por favor) )*(?:pon|ponme|toca) /.test(t);
}

export function aclararOrden(pregunta) {
    const t = limpiar(pregunta);
    const opciones = /\b(aire|temperatura|ventilador|ac)\b/.test(t) ? ['Enciende el aire', 'Apaga el aire']
        : /\b(tele|tv|televisor|television|hdmi\d*|pantalla)\b/.test(t) ? ['Enciende la tele', 'Pon HDMI 1']
        : /volumen/.test(t) ? ['Sube la Echo', 'Baja la Echo'] : ['Pausa la música', 'Sigue la música', '¿Qué suena?'];
    return { answer:'No entendí bien la orden. ¿Qué quieres hacer?', choices:opciones.map(text => ({ label:text, text })), model:'Casita' };
}
