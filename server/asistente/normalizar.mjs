import v from '../../conocimiento/vocabulario/normalizar.json' with {type:'json'};
import { limpiar } from './texto.mjs';

const opciones = lista => lista.filter(x=>!x.startsWith('_')).sort((a,b)=>b.length-a.length)
    .map(s=>s.replace(/[.*+?^$()|{}\[\]\\]/g,'\\$&')).join('|');
const inicio = new RegExp('^(?:'+opciones(v.relleno_inicio)+')(?=[, ]+)');
const fin = new RegExp('[, ]+('+opciones(v.relleno_final)+')$');
const verbo = new RegExp('^(?:'+opciones(Object.values(v.verbos).flat())+')(?= |$)');
const marca = new RegExp('^(?:'+opciones(v.objetos_musica.cancion)+') ');
const destino = new RegExp(' (?:'+opciones(v.destinos_musica.preposiciones)+') (?:la |el |mi )?(?:'+
    opciones([...v.destinos_musica.palabras,...Object.keys(v.errores_whisper).filter(k=>/echo|alexa/.test(v.errores_whisper[k]))])+')\\b');
const mapa = {'en sentido':'encendida',...v.errores_whisper,...v.coloquial};
const palabras = new RegExp('\\b(?:'+opciones(Object.keys(mapa))+')(?=\\s|$|[,!?])','g');
const numeros = new RegExp('\\b('+opciones(Object.keys(v.numeros))+')\\b','g');
const plano = s => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'');
const canon = {revisar:'revisa',encender:'enciende',apagar:'apaga',subir:'sube',bajar:'baja',pausar:'pausa',
    seguir:'sigue',siguiente:'siguiente',anterior:'anterior',abrir:'abre',agregar:'agrega',recordar:'recuerdame'};

function accion(voz, objeto) {
    const es = k => v.verbos[k].includes(voz);
    if (es('buscar') && /^(mi|el|nuestro) presupuesto$/.test(objeto)) return 'revisar';
    if (es('agregar') && /\b(lista|agenda|calendario|cola)\b/.test(objeto) && !/^(la |mi )?lista\b/.test(objeto)) return 'agregar';
    if (es('abrir') && /^(?:la |el |mi )?(agenda|finanzas|gastos|compras|pagos|hogar|red|ajustes|inicio|proyectos|entretenimiento|dispositivos)$/.test(objeto)) return 'abrir';
    if (es('recordar') && !/alarma|recordatorio|despiertame|levantame|recuerdale/.test(voz)) return 'recordar';
    for (const k of ['subir','bajar']) if (es(k) && !(voz==='quitale' && !objeto.includes('volumen')) && /\b(volumen|ventilador|temperatura|echo|alexa|eco|aire)\b/.test(objeto)) return k;
    for (const k of ['pausar','seguir','siguiente','anterior'])
        if (es(k) && /^(?:(?:la )?(?:musica|cancion|spotify|reproduccion))?(?: en la echo)?$/.test(objeto)
            && (objeto || !['para','espera','otra','pasa','regresa','silencio'].includes(voz))) return k;
    if (es('poner_musica') && /^(?:quiero oir|quisiera escuchar|me gustaria escuchar|dejame escuchar|vamos a escuchar|hazme sonar|haz sonar|reproduceme|reproducir|sueltame|dale play a|play a)$/.test(voz) && objeto) return 'musica';
    if (es('poner_musica') && (marca.test(objeto) || destino.test(' '+objeto) || /^algo (pa|para|tranquilo|relajante)/.test(objeto))) return 'musica';
    if (/^(?:el |la )?(?:aire|tele|tv|teve|split|esplit|ac|televisor|television)$/.test(objeto)
        && ['pon','ponme','ponle'].includes(voz)) return 'encender';
    if (/^(quita|quitale)$/.test(voz) && /^(la )?(musica|cancion)$/.test(objeto)) return 'pausar';
    if (['quita','quitale'].includes(voz) && /^(todo|todos|todas)$/.test(objeto)) return;
    if (!/\b(gasto|compra|cita|evento|alarma|sonido|recordatorio|lista|pausa|dj|modo|musica|cancion)\b/.test(objeto))
        for (const k of ['encender','apagar']) if (es(k)) return k;
}

// Conserva las mayúsculas de los nombres y aísla las citas antes de aplicar el vocabulario.
export function normalizar(original, {soloCortesia=false}={}) {
    const fuente=String(original??'').normalize('NFC').trim();
    const citas=[];
    let texto=fuente.replace(/"[^"]*"|«[^»]*»|“[^”]*”|‘[^’]*’|(?<!\w)'[^']*'/g,s=>'\uE000'+(citas.push(s)-1)+'\uE001')
        .replace(/^[¿¡]+|[.!?]+$/g,'').replace(/\s+/g,' ');
    let m;
    while ((m=inicio.exec(plano(texto)))) {
        const resto=texto.slice(m[0].length).replace(/^[, ]+/,'');
        if (!resto || (/^(y|mira|escucha|fijate|dale|ya|una vez)$/.test(m[0]) && !verbo.test(plano(resto)))) break;
        texto=resto;
    }
    if ((m=fin.exec(plano(texto))) && !/^(no gracias|ok gracias|muchas gracias)$/i.test(texto)
        && (m[0].includes(',') || !/^(pon|reproduce|toca|la cancion|recuerdame) /i.test(plano(texto)) || /^por/.test(m[1])))
        texto=texto.slice(0,m.index);
    if (soloCortesia) return {texto};
    texto=texto.replace(/^me pones /i,'pon ');
    const voz=verbo.exec(plano(texto))?.[0] || '';
    let resto=texto.slice(voz.length).trim();
    const tipo=voz && accion(voz,limpiar(resto));
    let prefijo=canon[tipo] || texto.slice(0,voz.length);
    const musical=tipo==='musica' || (!voz && (marca.test(plano(resto)) || (destino.test(plano(resto)) && !/^(que|como|cuando|donde|clima|viaje|vivo|estoy|hay|tiempo|capital|precio|vacaciones|quiero ir)\b/.test(plano(resto))))) ||
        (!tipo && /^(pon|ponme|reproduce|toca|quiero escuchar)$/.test(voz) && !/\b(temperatura|aire|split|volumen|hdmi|hmi|hdml|tele|tv|modo|ventilador|alarma|lista|cola)\b/.test(plano(resto)));
    if (['anterior','siguiente'].includes(tipo) && /^(la )?cancion$/.test(limpiar(resto))) resto='';
    if (musical) {
        const donde=destino.exec(plano(resto));
        let titulo=donde ? resto.slice(0,donde.index) : resto;
        resto=donde ? resto.slice(donde.index).replace(/^ (?:por|desde|con|a trav[eé]s de) /i,'en ').trim() : '';
        const intro=marca.exec(plano(titulo))?.[0];
        if (intro && !/^(?:algo|música|musica|otra) de /i.test(titulo) && !/^la pista [123]$/i.test(titulo) && !/^(la cancion|una cancion|cancion) /.test(intro)) titulo='la canción '+titulo.slice(intro.length);
        if (/^algo (?:pa'? bailar|para bailar|tranquilo|relajante)$/i.test(titulo)) titulo='la canción '+v.coloquial[plano(titulo).replace("'","")];
        prefijo=[tipo==='musica'?'pon':prefijo,titulo].filter(Boolean).join(' ');
    }
    function sustituir(re, convertir) {
        const base=plano(resto);
        for(const x of [...base.matchAll(re)].reverse()){
            const valor=convertir(x[0],base.slice(0,x.index),base.slice(x.index+x[0].length));
            if(valor!=null && valor!==x[0]) resto=resto.slice(0,x.index)+valor+resto.slice(x.index+x[0].length);
        }
    }
    sustituir(palabras,(p,antes,despues)=>{
        // No corregir artículos de compra ni el contenido de una nota como si fueran órdenes.
        if (tipo==='agregar' && /\blista\b/.test(plano(resto))) return;
        if ((tipo==='recordar' || tipo==='agregar') && !/^(en la |manana temprano|el finde|finde)/.test(p)) return;
        if (/echo|alexa/.test(mapa[p]) && !musical && !/volumen|sube|baja|musica|suena|reproduciendo/.test(plano(texto)) && !['subir','bajar'].includes(tipo)) return;
        if (p==='ecuador' && !voz && !marca.test(plano(texto))) return;
        if (p==='la tv' && despues.startsWith(' de')) return;
        if (['hmi','hdml'].includes(p)) return; // conservan la confirmación de entrada
        if (/^(en la |manana temprano)/.test(p) && (!/recuerda|avisame|agenda|alarma|cita|despiertame|levantame|recordatorio/.test(plano(prefijo+' '+resto)) || /\d|las /.test(antes))) return;
        if (['si','no','bien','hola'].includes(mapa[p]) && (antes||despues)) return;
        if (p==='en sentido' && !/esta $/.test(antes)) return;
        return mapa[p];
    });
    sustituir(numeros,(p,antes,despues)=>{
        if (v.numeros[p]>=0 && !['medio','media','un cuarto'].includes(p) && /(?:^| )(?:a|al|en|las|hdmi|volumen|ventilador) $/.test(antes) && (!despues || /^ (grados|minutos?|horas?|de la)\b/.test(despues))) return v.numeros[p];
    });
    texto=[prefijo,resto].filter(Boolean).join(' ').replace(/\uE000(\d+)\uE001/g,(_,i)=>citas[i]);
    return {texto,cambios:texto===fuente?[]:[{antes:fuente,despues:texto}]};
}
