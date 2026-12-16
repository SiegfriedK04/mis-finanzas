import {intenciones} from './clasificador.mjs';
import {finanzas} from './contexto.mjs';
import {limpiar} from './texto.mjs';
import {panamaToday} from '../fechas.mjs';

const permitidas=Object.fromEntries(Object.entries(intenciones).filter(([id])=>
    /^(equipo_accion|equipo_estado|musica_poner|musica_control|musica_estado|clima_actual|ayuda|agenda|tareas|compras|ver_recordatorios)$/.test(id)));
const campos=['intencion','equipo','atributo','cancion','artista','destino','pregunta'];
// la intención va como clave exacta (enum): Codex Luna devolvía la etiqueta («Control de música») y se descartaba
const properties={...Object.fromEntries(campos.map(k=>[k,{type:'string'}])),intencion:{type:'string',enum:Object.keys(permitidas)},
    valor:{type:['string','number','boolean','null']},cola:{type:'boolean'},confianza:{type:'number'}};
export const esquema={type:'object',properties,required:Object.keys(properties),additionalProperties:false};
const privado=/[$€£@]|https?:|(?:\d+\.){3}\d+|(?:[\da-f]{2}[:-]){5}|::|(?:[\da-f]+:){3}|\d{4,}|\d+[.,]\d+|\b(?:usd|pab|dolares?|balboas?|centavos?|red|wifi|wi fi|ip|mac|router|internet|clave|token|contrasena|precios?|costos?|compre|cobro|transferencias?|bancos?|abono|inversion|compramos|cobrar|pague|monto|importe|cobran|bitcoin|efectivo|tarifa|credito|debito|prestamo|ganancias?|descuento|dolar|yappy|dns|ssid|ethernet|vpn|tailscale|subred|password|secret|bearer)\b/i;
const seguro=s=>typeof s==='string' && s.length<=300 && !privado.test(s) && !privado.test(limpiar(s)) && !finanzas.test(limpiar(s))?s:'';
export function entrada(frase,e={},lista=[]) {
    if (!seguro(frase)) return null;
    const equipos=lista.filter(d=>seguro(d.name)).map(d=>({nombre:d.name,
        atributos:(d.actions||[]).filter(a=>seguro(a.id)).map(({id,min,max,options})=>({
            id,min:Number.isFinite(min)?min:undefined,max:Number.isFinite(max)?max:undefined,
            opciones:options?.length?options.filter(x=>seguro(x)): (id==='power'?['POWER_ON','POWER_OFF']:undefined)
        }))}));
    return {frase,equipos,echos:(e.echos||[]).filter(seguro),intenciones:permitidas,
        controlesMusica:['pause','play','next','previous','volume 0-100'],
        tema:['equipo','musica'].includes(e.tema)?e.tema:'otro',equipo:seguro(e.equipo?.nombre),
        musica:{cancion:seguro(e.musica?.cancion),artista:seguro(e.musica?.artista),aparato:seguro(e.musica?.aparato?.name)},
        pendiente:seguro(e.pendiente?.dato),turnos:(e.turnos||[]).filter(t=>['equipo','musica'].includes(t.tema)
            && seguro(t.pregunta) && seguro(t.respuesta)).slice(-3).map(({pregunta,respuesta})=>({pregunta,respuesta}))};
}

// si el modelo devuelve la etiqueta de la intención en vez de su clave, se traduce a la clave
export function normalizar(o) {
    if (!o || typeof o.intencion!=='string' || Object.hasOwn(permitidas,o.intencion)) return o;
    const id=Object.keys(permitidas).find(k=>limpiar(String(permitidas[k]))===limpiar(o.intencion));
    return id?{...o,intencion:id}:o;
}

export function validarOrden(o,c) {
    if (!o || !c || !Object.hasOwn(permitidas,o.intencion) || !Number.isFinite(o.confianza) || o.confianza<0.6 || o.confianza>1
        || campos.some(k=>typeof o[k]!=='string' || o[k]!==seguro(o[k])) || typeof o.cola!=='boolean'
        || !['string','number','boolean'].includes(typeof o.valor) && o.valor!==null
        || !Object.hasOwn(o,'valor') || Object.keys(o).some(k=>!Object.hasOwn(properties,k))) return false;
    const candidatos=c.equipos.filter(d=>d.nombre===o.equipo);
    if ((o.equipo || o.intencion.startsWith('equipo_')) && candidatos.length!==1) return false;
    if (o.destino && !c.echos.includes(o.destino) && !c.equipos.some(d=>d.nombre===o.destino)) return false;
    if (o.intencion!=='musica_poner' && (o.cola || o.cancion || o.artista)) return false;
    if (o.intencion==='musica_control') {
        if (o.atributo==='volume') return Number.isInteger(o.valor) && o.valor>=0 && o.valor<=100;
        return ['pause','play','next','previous'].includes(o.atributo) && o.valor===null && !o.destino;
    }
    if (o.intencion==='equipo_accion') {
        const a=candidatos[0].atributos.find(a=>a.id===o.atributo);
        if (!a || !['power','power_on','power_off','temperature','mode','fan','volume','volume_up','volume_down','mute','switch_input'].includes(a.id)) return false;
        if (a.opciones) return a.opciones.includes(o.valor);
        if (a.id==='mute') return typeof o.valor==='boolean';
        if (['power_on','power_off','volume_up','volume_down'].includes(a.id)) return o.valor===null;
        return Number.isFinite(a.min) && Number.isFinite(a.max) && Number.isFinite(o.valor) && o.valor>=a.min && o.valor<=a.max;
    }
    if (o.intencion==='musica_poner') return !o.atributo && (o.valor===null || o.valor==='') && !!(o.cancion.trim()||o.artista.trim());
    return !o.atributo && (o.valor===null || o.valor==='');
}

export function crearInterprete({store,cli,log,now=Date.now,plazo=8000}) {
    const {db}=store;
    let activas=0;
    function disponible(p) {
        if (!p.interpretar || p.available?.()===false) return false;
        if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='ai_quota_snapshot'").get()) return true;
        const w=db.prepare("SELECT * FROM ai_quota_snapshot WHERE agent=? AND window='5h' ORDER BY id DESC LIMIT 1").get(p.id);
        return !w || w.resets_at<=now() || w.used_percent<=75;
    }
    return async (profile,c,signal)=>{
        const duda={answer:'¿Qué quisiste decir?'};
        if (!c || signal?.aborted) return duda;
        const inicio=now(),desde=Date.parse(panamaToday(inicio)+'T00:00:00-05:00');
        const usadas=db.prepare("SELECT count(*) n FROM ai_call WHERE module='interprete' AND stamp>=?").get(desde).n;
        if (usadas+activas>=Number(store.getSetting('interprete:tope',300))) return duda;
        const opciones=cli.filter(disponible);
        // Claude Haiku primero; Codex Luna solo si Claude no está disponible o le queda poca cuota
        const p=opciones.find(p=>p.id==='claude') || opciones[0];
        if (!p) return duda;
        const control=new AbortController();
        const combinado=signal?AbortSignal.any([signal,control.signal]):control.signal;
        const reloj=setTimeout(()=>control.abort(),plazo);
        let ok=false,usage;
        activas++;
        try {
            const r=await Promise.race([p.interpretar(c,esquema,combinado),
                new Promise((_,reject)=>combinado.addEventListener('abort',()=>reject(combinado.reason),{once:true}))]);
            combinado.throwIfAborted();
            usage=r.usage;
            const o=normalizar(typeof r.orden==='string'?JSON.parse(r.orden):r.orden);
            ok=validarOrden(o,c);
            return ok?{orden:o}:{answer:seguro(o?.pregunta)||duda.answer};
        } catch {return duda;}
        finally {
            clearTimeout(reloj);
            activas--;
            const tokens=usage && ['input_tokens','output_tokens','cache_creation_input_tokens','cache_read_input_tokens']
                .reduce((s,k)=>s+(Number.isSafeInteger(usage[k])?usage[k]:0),0);
            log({profile,module:'interprete',task:tokens==null?'orden':'tokens='+tokens,provider:p.id,route:'cli',via:'interprete',ms:now()-inicio,ok,tokens});
        }
    };
}
