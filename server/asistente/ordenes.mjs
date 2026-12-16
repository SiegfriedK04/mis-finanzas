import {buscarEquipo, escalones, orden} from './hogar.mjs';
import {aproximar} from './entidades.mjs';
import {limpiar} from './texto.mjs';
import {normalizar} from './normalizar.mjs';

const atributos=[
    ['mode',/\bmodo\b/],['fan',/\b(velocidad|nivel|ventilador|ventilacion)\b/],
    ['temperature',/\b(temperatura|grados?)\b/],['volume',/\bvolumen\b/],
    ['mute',/\b(silencia|silencio|sonido)\b/],['input',/\b(hdmi\d*|entrada)\b/],
    ['app',/^abre /],['power',/^(enciende|apaga|prende)\b/]
];
const valor=/^(?:el |la |en |a |al |nivel )*(\d+|uno|dos|tres|cuatro|cinco|baj[ao]|medi[ao]|alt[ao]|automatic[ao]|auto|maxim[ao]|minim[ao]|frio|seco|calor|ventilador)\s*%?$/;
const nombres={fan:'ventilador',temperature:'temperatura',volume:'volumen',mode:'modo',input:'entrada'};
const verbo=/^(?:pon(?:lo|la|me)?|cambia|ajusta|sube(?:le)?|baja(?:le)?|enciende|prende|apaga|silencia|abre|un poco (?:mas|menos))\b/;

// Las Echo pueden venir de Spotify o Alexa. Solo usa los nombres ya vistos.
export function volumenEcho(t,estado,ahora) {
    const m=t.match(/^(?:pon|ajusta|sube|baja) (?:el )?volumen (?:de |en )?(?:la )?(.+?) (?:a|al|en) (\d{1,3})\s*(%)?$/);
    if (!m) return;
    const nombres=estado.echosHasta>ahora ? estado.echos : [];
    const nombre=aproximar(m[1],nombres,n=>[n]) || (/^(?:echo(?: dot)?|alexa|eco)(?: de .+)?$/.test(m[1]) && m[1]);
    if (!nombre) return;
    const destino=/^(echo(?: dot)?|alexa|eco)$/.test(nombre)?'':' en dispositivo '+limpiar(nombre);
    return 'pon volumen de echo al '+m[2]+(m[3]||'')+destino;
}

// La foto y la ejecución pertenecen a Hogar. Aquí solo se completa una orden inequívoca.
export function leerOrden(texto,lista,estado) {
    if (estado.plantilla) {
        const {equipo,atributo,valor}=estado.plantilla;
        const d=lista.find(x=>x.name===equipo);
        if (d) return {objetivo:d.id,texto:'ajuste',ajuste:{id:atributo,value:valor}};
        return;
    }
    let t=limpiar(normalizar(texto).texto).replace(/\ba(\d+)\b/g,'a $1');
    const p=estado.pendiente;
    if (p?.dato==='valor') t=limpiar(normalizar('en '+t).texto).replace(/^en /,'');
    const respuesta=p?.dato==='valor' && valor.test(t);
    if (respuesta) t='pon '+nombres[p.atributo]+' en '+t.replace(/^(?:el |la |nivel )+/,'');
    if (!verbo.test(t) && !/^(?:velocidad|ventilador|temperatura|volumen|modo|nivel) /.test(t)
        && !/^[\w]+ a \d+$/.test(t)) return;
    if (/\b(?:y|luego|despues|musica|cancion|echo|alexa)\b/.test(t)) return;
    const anterior=lista.find(d=>d.id===(respuesta?p.id:estado.equipo?.id));
    const candidato=t.replace(verbo,'').trim().replace(/^(?:el |la )/,'').split(/ (?:a|en|al) /)[0];
    const directo=lista.filter(d=>[d.name,...(d.alias||[])].some(n=>n && (' '+t+' ').includes(' '+limpiar(n)+' ')));
    if (directo.length>1) return;
    const referencia=/^(ponlo|ponla|subele|bajale|un poco)\b/.test(t);
    const explicito=directo[0] || aproximar(candidato,lista);
    const tipo=/\b(aire|tele|television|tv|estivi|hdmi\d*)\b/.test(t);
    const implicito=referencia || /^(?:(?:pon|ajusta|cambia|sube|baja) )?(?:el |la )?(?:volumen|velocidad|modo|ventilador|temperatura|nivel)\b/.test(t);
    const d=respuesta ? anterior : explicito || (!tipo && implicito && anterior) || buscarEquipo(t,lista).equipo;
    if (!d || !d.id) return;
    let atributo=atributos.find(([,re])=>re.test(t))?.[0];
    const final=t.match(/(?:^| )(\d+|uno|dos|tres|cuatro|cinco|baj[ao]|medi[ao]|alt[ao]|automatic[ao]|auto|maxim[ao]|minim[ao]|frio|seco|calor|ventilador)\s*%?$/)?.[1];
    const relativo=/^(sube|baja|un poco)/.test(t);
    if (!atributo && (referencia || explicito || tipo) && (relativo || final)) {
        atributo=/^(frio|seco|calor|ventilador)$/.test(final)?'mode'
            : d.type==='DEVICE_TV'?'volume'
            : /^\d\d+$/.test(final)?'temperature'
            : final && !/^(maxim|minim)/.test(final)?'fan'
            : anterior===d && ['fan','temperature'].includes(estado.equipo.atributo)?estado.equipo.atributo:'temperature';
    }
    if (!atributo || (!explicito && !tipo && !referencia && !respuesta && !nombres[atributo])) return;
    const accion=d.actions?.find(a=>a.id===atributo);
    if (!accion && atributo==='volume' && final && (tipo || explicito || referencia))
        return {answer:d.name+' no permite fijar el volumen exacto.'};
    if (!accion && !(atributo==='volume' && relativo && d.actions?.some(a=>/^volume_/.test(a.id)))) return;
    const objetivo=d.id;
    if (['input','app','power','mute'].includes(atributo)) {
        if (!tipo && !explicito) return;
        return {texto:t,objetivo};
    }
    const nombre=nombres[atributo];
    if (atributo==='fan' && / (?:medio alto|medio bajo)$/.test(t)) return;
    let v=final?.replace(/^(automatic|maxim|minim)a$/,'$1o');
    if (atributo==='fan' && v==='ventilador') {
        if (/en ventilador$/.test(t)) return {texto:t,objetivo};
        v=null;
    }
    if (relativo && !v) {
        const subir=/^sube|mas$/.test(t);
        if (atributo==='volume' && Number.isFinite(accion?.value) && !d.actions.some(a=>a.id===(subir?'volume_up':'volume_down')))
            t='pon volumen en '+(accion.value+(subir?1:-1));
        else t=(subir?'sube ':'baja ')+(atributo==='temperature'?'la ':'el ')+nombre;
    } else if (v) {
        if (atributo!=='fan' && /^(maximo|minimo)$/.test(v)) v=accion?.[v==='maximo'?'max':'min'];
        if (v==null) return;
        if (atributo==='temperature' && !/^\d+$/.test(v)) return;
        t='pon '+nombre+' en '+v;
    } else if (new RegExp('\\b'+nombre+'\\b|\\b(velocidad|nivel)\\b').test(t)) {
        const opciones=accion?.options || [];
        const niveles=escalones(opciones);
        const ayuda=atributo==='fan' && niveles.length ? ' Del 1 al '+niveles.length+' (por ejemplo, nivel '+Math.min(2,niveles.length)+')'+(opciones.some(o=>/AUTO|NATURE/i.test(o))?' o automático.':'.'):'';
        return {answer:(atributo==='fan'?'¿A qué nivel?':'¿Qué '+nombre+' quieres?')+ayuda,
            pendiente:{tema:'equipo',dato:'valor',atributo,id:d.id,opciones}};
    }
    if (orden(t,d)) return {texto:t,objetivo};
}
