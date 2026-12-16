import { randomUUID } from 'node:crypto';
import { panamaToday } from '../fechas.mjs';
import { limpiar, dinero } from './texto.mjs';
import { ahorro, opcionesPlan } from './planes/viaje.mjs';
import { plantillas } from './planes/casa.mjs';

const dia = 86400000;
const LIMITE_BUSQUEDA = 300000;   // igual al plazo de ai-providers (5 min)
const claves = {
    viaje:['hospedaje','vuelos','comida','lugares','transporte','requisitos','avisos'],
    compra:['modelos','tiendas'], recomendacion:['modelos','avisos']
};
claves.revision_plan = [...new Set(Object.values(claves).flat())];
const objeto = properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const texto = {type:'string'};
export const esquemas = Object.fromEntries(Object.entries(claves).map(([tipo,lista])=>[tipo,
    objeto({datos:{type:'array',items:objeto({
        clave:{type:'string',enum:lista}, nombre:texto, detalle:texto, zona:texto, horario:texto,
        precio:{type:['number','null']}, fuente:texto, consultado:texto
    })}})
]));
const fecha = s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s);
const monto = n=>Number.isFinite(n) && n>=0 && n<=1e6 && Math.abs(n*100-Math.round(n*100))<1e-6;
const exigir = ok=>{ if (!ok) throw Error('No pude verificar los datos, los precios o las fuentes.'); };
export function validar(tipo,json,hoy="9999-12-31") {
    exigir(Array.isArray(json?.datos) && json.datos.length>0 && json.datos.length<=100 && Object.keys(json).length===1);
    const campos = esquemas[tipo].properties.datos.items.required;
    const datos=json.datos.filter(d=>{
      try {
        exigir(d && Object.keys(d).length===campos.length && claves[tipo].includes(d.clave));
        for (const k of campos) if (k!=='precio')
            exigir(typeof d[k]==='string' && d[k].length<= (k==='fuente'?1500:500) && !/[<>\x00-\x1f]/.test(d[k]));
        exigir(d.nombre.trim() && fecha(d.consultado) && /^https:\/\/[^\s\\]+$/.test(d.fuente) && URL.canParse(d.fuente));
        const url = new URL(d.fuente);
        exigir(!url.username && !url.password && url.hostname.includes('.'));
        exigir(monto(d.precio) || (d.precio===null && !['hospedaje','vuelos','tiendas'].includes(d.clave)));
        if (['hospedaje','vuelos','tiendas'].includes(d.clave)) exigir(d.precio>0);
        return d.consultado<=hoy;
      } catch { return false; }
    });
    exigir(datos.length);
    return {datos};
}

export const intereses = ['comida','cultura','naturaleza','fiesta','compras','descanso'];
export const temas = ['hospedaje','comida','lugares','transporte','vuelos','requisitos de entrada','clima','eventos o feriados'];
const campos = {
    viaje:['destino','ciudad','ida','vuelta','viajeros','presupuesto','estilo','intereses','zona','investigar'],
    compra:['articulo','caracteristicas','presupuesto','marca'],
    recomendacion:['tema','tecnica']
};
export function armarFicha(tipo,datos) {
    const ficha = {tipo};
    for (const k of campos[tipo]) if (datos[k]!=null) ficha[k]=datos[k];
    if (tipo==='viaje') ficha.origen='Ciudad de Panamá';
    return ficha;
}
export function revisarPrivacidad(f,{perfiles=[],apodos=[]}={}) {
    const fallo = ()=>{ throw Error('Revisa la ficha. Usa solo datos genéricos y el presupuesto del plan.'); };
    if (!Object.hasOwn(campos,f?.tipo) || Object.keys(f).some(k=>!Object.hasOwn(armarFicha(f.tipo,f),k)) ||
        (f.tipo==='viaje' && f.origen!=='Ciudad de Panamá')) fallo();
    const nombres = [...perfiles,...apodos].flatMap(n=>typeof n==='string'?[n]:[n?.name,n?.callMe])
        .filter(Boolean).flatMap(n=>limpiar(n).split(/[\s-]+/)).filter(n=>n.length>=2 && !['de','la','el','del','los','las'].includes(n));
    const privado=v=>limpiar(v).split(/[\s-]+/).some(x=>nombres.includes(x));
    for (const [k,v] of Object.entries(f)) {
        if (k==='tipo' || k==='origen') continue;
        if (k==='presupuesto' && (v==='Recomiéndame' || (monto(v) && v>0))) continue;
        if (k==='viajeros' && Number.isInteger(v) && v>=1 && v<=20) continue;
        if (['ida','vuelta'].includes(k) && fecha(v)) continue;
        if (['investigar','intereses'].includes(k)) {
            const lista = k==='investigar'?temas:intereses;
            if (!Array.isArray(v) || !v.length || !v.every(x=>lista.includes(x) && !privado(x))) fallo();
            continue;
        }
        if (['presupuesto','viajeros','ida','vuelta'].includes(k)) fallo();
        if (typeof v!=='string' || v.length>65 || !v.trim()) fallo();
        const valor = ['tecnica','caracteristicas'].includes(k) ?
            v.replace(/\b\d{1,3} ?(?:kg|lb|cm|litros|pulgadas|gb|hz)\b/gi,' ') : v;
        if (!/^[\p{L} -]+$/u.test(valor) || /\b(saldo|ingreso|gasto|ahorro|dolar|usd|salario|sueldo|mil|cien)\w*\b/.test(limpiar(v))) fallo();
        if (privado(v) || /\b(?:[a-f]{2} ){5}[a-f]{2}\b/i.test(v)) fallo();
    }
    if (f.tipo==='viaje' && (!f.destino || !f.viajeros || !fecha(f.ida) || !fecha(f.vuelta) ||
        f.ida>=f.vuelta || Date.parse(f.vuelta)-Date.parse(f.ida)>60*dia)) fallo();
    if (f.tipo==='compra' && !f.articulo || f.tipo==='recomendacion' && !f.tema) fallo();
    return true;
}

const titulos = {hospedaje:'Hospedaje',vuelos:'Vuelos',comida:'Comida',lugares:'Lugares',transporte:'Transporte',
    requisitos:'Requisitos',avisos:'Avisos',modelos:'Modelos',tiendas:'Tiendas'};
function montar(store,hoy,id,f,{datos},indice,mes) {
    const viaje = f.tipo==='viaje', destino = f.ciudad==='Recomiéndame'?f.destino:f.ciudad||f.destino;
    const titulo = viaje?'Viaje a '+destino:f.tipo==='compra'?'Comprar '+f.articulo:'Recomendaciones de '+f.tema;
    const secciones=[], partes=[], fuentes=[];
    for (const clave of claves[f.tipo]) {
        const lista=datos.filter(d=>d.clave===clave);
        if (!lista.length) continue;
        const hotel=clave==='hospedaje';
        const elegido = hotel && lista.includes(datos[indice]) ? datos[indice] :
            clave==='tiendas'?lista.reduce((a,b)=>a.precio<=b.precio?a:b):lista[0];
        if ((clave!=='modelos'||f.tipo==='recomendacion') && elegido.precio!=null) partes.push({nombre:titulos[clave],monto:elegido.precio});
        const items=lista.map(d=>{
            fuentes.push({dato:d.nombre,url:d.fuente,consultado:d.consultado});
            const {nombre,detalle,precio,zona,horario}=d;
            return {nombre,detalle,precio,zona,horario,enlace:d.fuente,elegido:d===elegido,
                ...(hotel && {elegir:{text:'elegir hotel '+id+' '+lista.indexOf(d)}})};
        });
        secciones.push({clave,titulo:titulos[clave],items});
    }
    const total=Math.round(partes.reduce((n,p)=>n+p.monto,0)*100)/100;
    exigir(monto(total));
    const ida=f.ida || ((mes||new Date(Date.parse(hoy)+32*dia).toISOString().slice(0,7))+'-01'), dias=viaje?(Date.parse(f.vuelta)-Date.parse(ida))/dia+1:1;
    const ahorroLocal=total?ahorro(store,hoy,total,ida.slice(0,7),'el plan'):{mensual:0,meses:null,nota:'Falta verificar precios para calcular el ahorro.'};
    const quincenas=Math.max(1,Math.ceil((Date.parse(ida)-Date.parse(hoy))/(dia*15)));
    ahorroLocal.quincenal=Math.ceil(total*100/quincenas)/100;
    if (total) ahorroLocal.nota+=' Aparta '+dinero(ahorroLocal.quincenal)+' por quincena hasta el '+ida+'.';
    const lugares=datos.filter(d=>d.clave==='lugares');
    const itinerario=lugares.length?Array.from({length:dias},(_,i)=>{
        const diaSemana=new Date(Date.parse(ida)+i*dia).toLocaleDateString('es',{weekday:'long',timeZone:'UTC'});
        const lugar=lugares.find(d=>limpiar(d.horario).includes(limpiar(diaSemana)))||lugares[i%lugares.length];
        return {dia:i+1,titulo:diaSemana,actividades:[diaSemana+' · '+lugar.nombre+' '+lugar.detalle]};
    }):[];
    const plan={id,titulo,destino,investigado:hoy,fechas:{mes:ida.slice(0,7),ida,vuelta:f.vuelta||ida,dias},
        costos:{total,moneda:'USD',partes},secciones,fuentes,itinerario,clima:null,ahorro:ahorroLocal,
        aviso:'Estimación con la primera opción de cada rubro disponible, el hotel elegido o la oferta más barata. Confirma precios y disponibilidad.',
        pendientes:viaje?['Revisar documentos','Confirmar reservas','Preparar maletas']:['Confirmar garantía','Comparar ofertas','Coordinar entrega']};
    const hoteles=secciones.find(s=>s.clave==='hospedaje')?.items||[];
    const zona=hoteles.find(h=>h.elegido)?.zona;
    const balance=typeof f.presupuesto==='number'?(total<=f.presupuesto?', dentro del presupuesto':', por encima del presupuesto'):', sin presupuesto fijado';
    const faltan=claves[f.tipo].filter(k=>!datos.some(d=>d.clave===k)).map(k=>titulos[k]);
    const aviso=(faltan.length?'Falta verificar '+faltan.join(', ')+'. ':'')+(!total?'Sin precios verificados. ':'');
    if (aviso) plan.aviso=aviso+plan.aviso;
    const costo=!total?'':faltan.length?' con subtotal de '+dinero(total):' por unos '+dinero(total)+balance;
    const resumenVoz=aviso+titulo+costo+'. '+(zona?'Recomiendo '+zona+'. ':'')+'Te dejé el plan en pantalla.';
    const choices=(viaje?opcionesPlan:plantillas.compra_grande.opciones).filter(b=>total || b.tipo!=='meta').map(b=>({...b,text:'opcion de plan '+id+' '+b.tipo}));
    const zonas=[...new Set(hoteles.map(h=>h.zona).filter(Boolean))];
    if (zonas.length>1) for (const label of zonas) choices.push({label,...hoteles.find(h=>h.zona===label).elegir});
    return {plan,resumenVoz,answer:resumenVoz+(zonas.length>1?' ¿Qué zona prefieres?':''),choices};
}

export function crearInvestigador({store,now=Date.now,consultar,nombres,publicar,avisar,conversacion}) {
    const {db}=store;
    const sql=s=>db.prepare(s);
    const limpiarViejas=()=>{
        sql('DELETE FROM ai_investigacion WHERE creado<?').run(now()-90*dia);
        sql("UPDATE ai_investigacion SET estado='error',error='Se interrumpió la búsqueda.' WHERE estado='buscando' AND creado<?").run(now()-LIMITE_BUSQUEDA);
    };
    limpiarViejas();
    // Al arrancar Casita: lo que quedó «buscando» murió con el proceso anterior.
    function alArrancar() {
        return sql("UPDATE ai_investigacion SET estado='error',error='Se interrumpió por un reinicio; vuelve a pedirla.',terminado=? WHERE estado='buscando'")
            .run(now()).changes;
    }
    const obtener=(perfil,id)=>sql('SELECT * FROM ai_plan WHERE perfil=? AND id=?').get(perfil,id);
    function resultado(perfil,id) {
        const r=sql('SELECT estado,error,mensaje FROM ai_investigacion WHERE perfil=? AND id=?').get(perfil,id);
        return r && {estado:r.estado,mensaje:r.error?{answer:r.error}:JSON.parse(r.mensaje)};
    }
    function guardar(perfil,r,anterior,trabajo) {
        const {plan}=r;
        const hechas=JSON.parse(anterior?.hechas||'{}');
        plan.ahorro.metaId=hechas.meta||null;
        r.choices=r.choices.filter(b=>!hechas[b.tipo]);
        sql('UPDATE ai_plan SET plan=?, investigado=?, actualizado=? WHERE perfil=? AND id=?')
            .run(JSON.stringify(plan),plan.investigado,now(),perfil,plan.id);
        conversacion?.recibir(perfil,r,hechas,trabajo);
        return r;
    }
    function investigar(perfil,f,{anterior,automatico=false,mes}={}) {
        revisarPrivacidad(f,{perfiles:nombres()});
        limpiarViejas();
        const ficha=JSON.stringify(f), creado=now(), hoy=panamaToday(creado);
        const pendiente=sql("SELECT id,creado FROM ai_investigacion WHERE perfil=? AND ficha=? AND (? IS NULL OR plan_id=?) AND estado='buscando'").get(perfil,ficha,anterior?.id||null,anterior?.id||null);
        const estado='buscando';
        if (pendiente) return {id:pendiente.id,estado,desde:new Date(pendiente.creado).toISOString()};
        const cache=!anterior && sql("SELECT resultado,terminado FROM ai_investigacion WHERE ficha=? AND estado='lista' AND cache=0 AND terminado>? ORDER BY terminado DESC LIMIT 1").get(ficha,creado-2*dia);
        const inicio=Date.parse(hoy+'T00:00:00-05:00');
        if (!cache && sql('SELECT COUNT(*) n FROM ai_investigacion WHERE creado>=? AND cache=0').get(inicio).n>=15)
            throw Error('Ya usamos las 15 búsquedas de hoy. Intenta mañana.');
        const id=randomUUID(), planId=anterior?.id||randomUUID(), tipo=anterior?'revision_plan':f.tipo;
        sql('INSERT INTO ai_investigacion(id,perfil,tipo,ficha,estado,creado,plan_id,cache) VALUES(?,?,?,?,?,?,?,?)')
            .run(id,perfil,tipo,ficha,estado,creado,planId,Number(!!cache));
        setImmediate(()=>store.asProfile(perfil,async()=>{
            try {
                const json=validar(f.tipo,cache?JSON.parse(cache.resultado):await consultar(f,esquemas[f.tipo]),panamaToday(now()));
                const previo=anterior && obtener(perfil,planId);
                const viejo=previo && JSON.parse(previo.plan);
                const antes=viejo?.secciones.find(s=>s.clave==='hospedaje')?.items.find(i=>i.elegido);
                const indice=json.datos.findIndex(d=>d.clave==='hospedaje' && d.nombre===antes?.nombre);
                const r=montar(store,hoy,planId,f,json,indice,viejo?.fechas.mes||mes);
                if (cache) r.plan.investigado=panamaToday(cache.terminado);
                const baja=viejo && r.plan.costos.total>0 && r.plan.costos.total<viejo.costos.total;
                if (viejo) {
                    const cambios=r.plan.secciones.filter(s=> {
                        const previa=viejo.secciones.find(a=>a.clave===s.clave);
                        return JSON.stringify(s.items)!==JSON.stringify(previa?.items);
                    }).map(s=>s.titulo);
                    for (const s of viejo.secciones) if (!r.plan.secciones.some(a=>a.clave===s.clave)) cambios.push(s.titulo);
                    if (r.plan.costos.total && viejo.costos.total) r.answer='Antes '+dinero(viejo.costos.total)+', ahora '+dinero(r.plan.costos.total)+'. '+
                        (cambios.length?'Cambió la información de '+cambios.join(', ')+'. ':'Sin cambios. ')+r.answer;
                }
                db.exec('SAVEPOINT investigado');
                try {
                    if (!anterior) sql('INSERT INTO ai_plan(id,perfil,tipo,titulo,ficha,plan,investigado,actualizado) VALUES(?,?,?,?,?,?,?,?)')
                        .run(planId,perfil,f.tipo,r.plan.titulo,ficha,JSON.stringify(r.plan),r.plan.investigado,now());
                    if (!automatico || previo.siguiente) {
                        if (!automatico || baja) {
                            guardar(perfil,r,previo,id);
                            publicar(perfil,r);
                        } else sql('UPDATE ai_plan SET plan=?,investigado=?,actualizado=? WHERE perfil=? AND id=?')
                            .run(JSON.stringify(r.plan),hoy,now(),perfil,planId);
                    }
                    sql("UPDATE ai_investigacion SET estado='lista',resultado=?,terminado=?,mensaje=? WHERE id=?")
                        .run(JSON.stringify(json),now(),JSON.stringify(r),id);
                    db.exec('RELEASE investigado');
                } catch(e) { db.exec('ROLLBACK TO investigado; RELEASE investigado'); throw e; }
                if (!automatico || (baja && previo.siguiente))
                    Promise.resolve().then(()=>avisar?.(perfil,automatico?'Bajó el precio de '+f.articulo:'Tu plan de '+(r.plan.destino||f.articulo||f.tema)+' está listo',id)).catch(()=>{});
            } catch {
                const error='No pude verificar los datos, los precios o las fuentes. Intenta buscar de nuevo.';
                sql("UPDATE ai_investigacion SET estado='error',error=?,terminado=? WHERE id=?").run(error,now(),id);
                if (!automatico) publicar(perfil,{answer:error});
            }
        }));
        return {id,estado,desde:new Date(creado).toISOString()};
    }
    function revisar(perfil,id,automatico=false) {
        const anterior=obtener(perfil,id);
        return anterior && investigar(perfil,JSON.parse(anterior.ficha),{anterior,automatico});
    }
    function elegir(perfil,id,i) {
        const fila=obtener(perfil,id);
        if (!fila) return;
        const viejo=JSON.parse(fila.plan);
        let cursor=0;
        const datos=viejo.secciones.flatMap(s=>s.items.map(d=>({...d,clave:s.clave,fuente:d.enlace,
            consultado:viejo.fuentes[cursor++].consultado})));
        const hotel=viejo.secciones.find(s=>s.clave==='hospedaje')?.items.find(d=>d.elegir.text==='elegir hotel '+id+' '+i);
        if (!hotel) return;
        const r=montar(store,panamaToday(now()),id,JSON.parse(fila.ficha),{datos},datos.findIndex(d=>d.elegir?.text===hotel.elegir.text));
        r.plan.investigado=viejo.investigado;
        return guardar(perfil,r,fila);
    }
    function seguir(perfil,activo) {
        const fila=sql("SELECT id,titulo FROM ai_plan WHERE perfil=? AND tipo='compra' AND (? OR siguiente IS NOT NULL) ORDER BY actualizado DESC,rowid DESC LIMIT 1").get(perfil,Number(activo));
        if (!fila) return {answer:activo?'Primero busca una compra.':'No hay seguimiento activo.'};
        sql('UPDATE ai_plan SET siguiente=? WHERE perfil=? AND id=?').run(activo?now()+7*dia:null,perfil,fila.id);
        return {answer:fila.titulo+'. '+(activo?'Revisaré el precio cada semana y te avisaré si baja.':'Dejé de seguir el precio.')};
    }
    function pendientes() {
        limpiarViejas();
        for (const {perfil,id} of sql('SELECT perfil,id FROM ai_plan WHERE siguiente<=?').all(now())) {
            try {
                revisar(perfil,id,true);
                sql('UPDATE ai_plan SET siguiente=? WHERE id=?').run(now()+7*dia,id);
            } catch { /* Sin cuota o ficha bloqueada. Se reintentará en el próximo ciclo. */ }
        }
    }
    async function visa() {
        if (!consultar) return null;
        const ficha={tipo:'viaje',destino:'Estados Unidos',origen:'Panamá',investigar:['requisitos de entrada'],
            consulta:'Tarifa de solicitud de visa de turismo B1/B2 para panameños en USD por persona. Usa travel.state.gov y la clave requisitos.'};
        let timer;
        try {
            const json=await Promise.race([consultar(ficha,esquemas.viaje),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),5000);})]);
            return validar('viaje',json).datos.find(d=>d.clave==='requisitos' && /visa|B1/i.test(d.nombre)
                && new URL(d.fuente).hostname==='travel.state.gov' && d.consultado<=panamaToday(now()) && d.precio>0)?.precio;
        } catch { return null; }
        finally { clearTimeout(timer); }
    }
    return {visa,investigar,alArrancar,resultado,revisar,elegir,seguir,pendientes,obtener,
        listar:perfil=>sql('SELECT id,titulo,tipo,investigado,actualizado FROM ai_plan WHERE perfil=? ORDER BY actualizado DESC').all(perfil)};
}
