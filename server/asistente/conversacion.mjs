import { iniciarViaje, iniciarCompra, avance, tarjeta } from './planes/ficha.mjs';
import { armarFicha, temas, intereses } from './investigar.mjs';
import { randomUUID } from 'node:crypto';
import { limpiar, dinero } from './texto.mjs';
import { plantillas, planCasa } from './planes/casa.mjs';
import { recomendarPresupuesto, tarifaVisa, pasos as pasosViaje, duracionViaje, planViaje, opcionesPlan } from './planes/viaje.mjs';

const vigencia = 30*60000;
const inicio = /\b(planear|planea|planeemos|planifica|organicemos|organizar|ayudame|quiero|vamos)\b.*\b(viaje|viajar|vacaciones)\b/;
const seguir = /^(sigamos|retoma|retomemos|continuemos|continua)\b.*(viaje|vacaciones|plan)/;
const cancelar = /^(cancelar?|olvida|salir|deten)( todo| (el |la )?(plan|viaje|guia|conversacion))?$/;
const botonesGuia = [opcionesPlan,...Object.values(plantillas).map(p=>p.opciones)].flat();
const textosBotones = new Set(botonesGuia.map(b=>limpiar(b.text)));
const mostrar = (p,v) => p.campo === 'presupuesto' ? dinero(v) : String(v);

export function crearConversacion({ store, now, aprendizaje, fuentes }) {
    const { db } = store, memoria = new Map();
    const clima = async()=>null; // Nueva York se calcula sin consultar la red.
    db.exec(`CREATE TABLE IF NOT EXISTS ai_conversacion(profile TEXT PRIMARY KEY, estado TEXT NOT NULL, actualizado INTEGER NOT NULL)`);
    function borrar(perfil) {
        memoria.delete(perfil);
        db.prepare('DELETE FROM ai_conversacion WHERE profile=?').run(perfil);
    }
    function leer(perfil) {
        const fila = memoria.get(perfil) || db.prepare('SELECT * FROM ai_conversacion WHERE profile=?').get(perfil);
        if (!fila) return null;
        if (now()-fila.actualizado >= vigencia) { borrar(perfil); return null; }
        memoria.set(perfil,fila);
        return JSON.parse(fila.estado);
    }
    function guardar(perfil, estado) {
        fuentes?.dialogo?.anotar(perfil,{tema:estado.plantilla==='viaje'?'viaje':'otro'});
        const fila = { estado:JSON.stringify(estado), actualizado:now() };
        db.prepare('INSERT OR REPLACE INTO ai_conversacion(profile,estado,actualizado) VALUES(?,?,?)')
            .run(perfil,fila.estado,fila.actualizado);
        memoria.set(perfil,fila);
    }
    function activa(perfil) { const c = leer(perfil); return !!c && !c.plan; }

    let servicio;
    function recibir(perfil,r,hechas,trabajo) {
        const c=leer(perfil);
        if (trabajo && c && c.plan?.id!==r.plan.id && c.buscando!==trabajo) return;
        guardar(perfil,{id:randomUUID(),plantilla:r.plan.destino?'viaje':'compra_grande',datos:{},hechas,
            plan:r.plan,answer:r.answer,investigado:true});
    }
    async function responder(perfil, pregunta, hoy, intencion) {
        const t = limpiar(pregunta);
        let c = leer(perfil), aviso = '';
        if (c && cancelar.test(t)) { borrar(perfil); return { answer:'Cancelé la guía.' }; }
        const guardado=t.match(/^opcion de plan ([a-f0-9-]{36}) (agenda|meta|proyecto|avisos)$/);
        if (guardado) {
            if (c?.plan?.id!==guardado[1]) return {answer:'Ese botón corresponde a otro plan. Abre el plan y revísalo para activarlo.'};
            const b=(plantillas[c.plantilla]?.opciones||opcionesPlan).find(b=>b.tipo===guardado[2]);
            return b?responder(perfil,b.text,hoy):{answer:'Esa opción no está disponible.'};
        }
        const orden=t.match(/^(buscar|cambiar) ficha ([\da-f-]+)$/);
        if (orden) {
            if (!c?.ficha || orden[2]!==c.id) return {answer:'La ficha venció o cambió.'};
            if (orden[1]==='buscar') {
                if (!servicio) return {answer:'Búsqueda no disponible.'};
                try {
                    const investigacion=servicio.investigar(perfil,c.ficha,{mes:c.datos.mes||new Date(Date.parse(hoy)+32*864e5).toISOString().slice(0,7)});
                    c.buscando=investigacion.id;
                    guardar(perfil,c);
                    return {answer:'Estoy investigando, te aviso.',investigacion};
                } catch(e) {return {answer:e.message};}
            }
            c={id:randomUUID(),plantilla:c.plantilla,datos:{},hechas:c.hechas,web:true};
            guardar(perfil,c);
            return avance(c,null,hoy);
        }
        const hotel=t.match(/^elegir hotel ([\da-f-]+) (\d+)$/);
        if (hotel) return servicio?.elegir(perfil,hotel[1],Number(hotel[2]))||{answer:'No encontré ese hotel.'};
        if (/^(avisame si baja|deja de seguir)\b/.test(t) && servicio) return servicio.seguir(perfil,t.startsWith('avisame'));
        const lectura=/leeme (el )?hospedaje/.test(t)?'hospedaje':/que hay para comer/.test(t)?'comida':/que hacemos el sabado/.test(t)?'sabado':null;
        if (lectura && servicio) {
            const fila=servicio.listar(perfil)[0];
            if (fila) {
                const plan=JSON.parse(servicio.obtener(perfil,fila.id).plan);
                const lineas=lectura==='sabado'?plan.itinerario.flatMap(d=>d.actividades).filter(a=>limpiar(a).includes('sabado')):
                    plan.secciones.find(s=>s.clave===lectura)?.items.map(d=>d.nombre+' '+d.detalle+(d.precio!=null?' '+dinero(d.precio):''));
                return {answer:lineas?.join('\n')||'No tengo esa sección.',resumenVoz:lineas?.[0]||'No tengo esa sección.'};
            }
        }
        const delViaje=c?.plantilla==='viaje';
        const sinVisa=delViaje && /^no (?:tengo|tenemos) (?:la )?visa\b/.test(t);
        const importe=delViaje && pregunta.match(/\b(?:gastar|presupuesto)(?: no)?(?: m[aá]s)? de \$?(\d+(?:,\d{3})*(?:\.\d{1,2})?)(?: d[oó]lares)?[.!]?$/i);
        const limite=importe && Number(importe[1].replaceAll(',',''));
        if (delViaje && (sinVisa || limite)) {
            if (sinVisa) c.datos.conVisa=false;
            if (limite) c.datos.presupuesto=limite;
            if (!c.web || (sinVisa && c.datos.destino!=='Nueva York')) {
                guardar(perfil,c);
                const nota=sinVisa?'Anoté que no tienen visa.':'Anoté un presupuesto máximo de '+limite+' dólares.';
                const siguiente=await responder(perfil,'Sigamos con el viaje',hoy);
                return {...siguiente,answer:nota+(siguiente?.answer?' '+siguiente.answer:'')};
            }
        }
        if (c?.plantilla==='viaje' && !c.plan && !c.buscando && /presupuesto.*recomienda|recomiendame (?:un|el) presupuesto/.test(t)) {
            const nota=recomendarPresupuesto(c.datos);
            if (nota) {
                const paso=c.web?avance(c,null,hoy):null;
                guardar(perfil,c);
                const r=paso || await responder(perfil,'sigamos con el viaje',hoy);
                return {...r,answer:nota+(r?.answer||'')};
            }
        }
        const nueva = Object.keys(plantillas).find(k=>plantillas[k].inicio.test(t));
        // La guía local de Nueva York también admite fechas dadas en varios turnos.
        if (c?.plantilla==='viaje' && !c.web && !c.plan && c.datos.destino && !c.datos.mes &&
            (duracionViaje(t) || /\b(?:puente|semana de|del \d+|el \d+ de)\b/.test(t))) c.web=true;
        const viaje=iniciarViaje(t,hoy);
        const destino=c?.plantilla==='viaje' && !c.datos.destino && !c.investigado && !seguir.test(t) && !pasosViaje[0].validar(t) && t!=='no se';
        if (viaje || nueva==='compra_grande') {
            c={id:randomUUID(),plantilla:viaje?'viaje':'compra_grande',web:true,hechas:{},
                datos:viaje||iniciarCompra(t.match(plantillas.compra_grande.inicio)[1])};
            const r=avance(c,null,hoy);
            guardar(perfil,c);
            return r;
        }
        if (c?.web && c.plantilla==='compra_grande' && ['no se','solo plan local'].includes(t) && !c.datos.caracteristicas && c.datos.articulo) {
            c.web=false;
            c.datos.nombre='Comprar '+c.datos.articulo;
            if (t==='solo plan local') {
                guardar(perfil,c);
                return responder(perfil,'sigamos con el plan',hoy);
            }
        }
        if (c?.buscando && servicio?.resultado(perfil,c.buscando)?.estado==='buscando' && !nueva && !inicio.test(t)) return {answer:'Sigo investigando. Te aviso al terminar.'};
        if (c?.web && ['musica_poner','equipo_accion','equipo_estado','musica_estado'].includes(intencion)) return null;
        if ((c?.web||destino) && !nueva && !inicio.test(t)) {
            c.web=true;
            const d=c.datos;
            const ny=c.plantilla==='viaje' && d.destino==='Nueva York';
            if (ny && /\bvisa\b/.test(t)) {
                const precio=await servicio?.visa?.();
                d.visa=precio || tarifaVisa;
                d.verificada=!!precio;
            }
            const r=avance(c,seguir.test(t)||limite?null:pregunta,hoy);
            if (r && limite) r.answer='Anoté un presupuesto máximo de '+limite+' dólares. '+r.answer;
            if (!r) return null;
            if (ny && d.viajeros && d.mes && d.dias && (d.visa || d.estilo)) {
                const estimado=await planViaje({store,hoy,clima,datos:{...d,personas:d.viajeros,
                    hospedaje:d.estilo==='economico'?'hotel económico':'hotel medio',ritmo:'moderado',intereses:d.intereses||[]}});
                r.answer+=' '+estimado.answer;
                r.plan=estimado.plan;
            }
            guardar(perfil,c);
            return r;
        }
        const plantilla = nueva || (inicio.test(t) ? 'viaje' : c?.plantilla || 'viaje');
        const ficha = plantillas[plantilla];
        const pasos = ficha?.pasos || pasosViaje, opcionesGuia = ficha?.opciones || opcionesPlan;
        const boton = opcionesGuia.find(b => limpiar(b.text) === t);
        if (!boton && textosBotones.has(t))
            return {answer:'Ese botón pertenece a otro plan o ya venció.'};
        if (!c && (seguir.test(t) || boton)) return { answer:'No hay un plan activo.' };
        if (c?.plan && boton) {
            const respuesta = propuesta(c,boton);
            if (respuesta.action) {
                c.confirmacion = {tipo:boton.tipo,id:randomUUID()};
                respuesta.action.confirmacion = c.confirmacion.id;
                guardar(perfil,c);
            }
            return respuesta;
        }
        if (c?.investigado && !nueva && !inicio.test(t)) return seguir.test(t)?
            {answer:c.answer,plan:c.plan,choices:opcionesGuia.filter(b=>!c.hechas[b.tipo])}:null;
        if (boton) return { answer:'Primero terminemos de preparar el plan.' };
        const empieza = nueva || inicio.test(t) || (!ficha && intencion === 'viaje');
        if (empieza) {
            c = { id:randomUUID(), plantilla, datos:{}, hechas:{} };
            if (ficha) {
                const nombre = t.match(ficha.inicio)[1];
                if (nombre) c.datos.nombre = (plantilla==='compra_grande'?'Comprar ':'')+
                    pregunta.trim().replace(/[.!?]+$/,'').slice(-nombre.length).slice(0,90);
            } else {
                const destino = pasos[0].validar(t);
                if (destino) c.datos.destino = destino;
            }
            aprendizaje.aprender(perfil,pregunta,plantilla,'guiada');
        }
        if (!c) return null;
        const datos = c.datos;
        if (!empieza && !seguir.test(t)) {
            if (!ficha && /^(ya )?(tengo|tenemos) visa/.test(t)) datos.conVisa = true;
            else {
                const cambio = /^(mejor|cambia|prefiero|en realidad)\b/.test(t);
                if (!cambio && ['equipo_accion','equipo_estado','musica_poner','musica_estado'].includes(intencion)) return null;
                if (c.plan && !cambio) return null;
                const actual = pasos.find(p=>datos[p.campo] == null);
                const p = (cambio && pasos.find(p=>p.pista.test(t))) || actual;
                if (!p) return null;
                const defecto = /^(no (lo )?se|no estoy segur[oa]|decide tu|me da igual)$/.test(t);
                const entrada = defecto ? p.defecto : pregunta;
                const valor = p.validar(limpiar(entrada),hoy,entrada);
                if (valor == null) aviso = 'No reconocí el dato de '+p.nombre.toLowerCase()+'. '+(p === actual ? '' : p.pregunta+' ');
                else {
                    datos[p.campo] = valor;
                    if (!defecto) aprendizaje.aprender(perfil,pregunta,plantilla+'.'+p.campo,'guiada');
                    if (defecto || cambio) aviso = 'Usaré '+mostrar(p,valor)+' para '+p.nombre.toLowerCase()+'. ';
                }
            }
        }
        const i = pasos.findIndex(p=>datos[p.campo] == null);
        if (i < 0) {
            if (!c.plan || !seguir.test(t)) {
                c.id = randomUUID();
                const r = ficha ? planCasa({plantilla,datos,store,hoy}) : await planViaje({ datos, store, hoy, clima });
                c.plan = r.plan;
                if (Object.keys(c.hechas).length) aviso += "Los cambios no modifican lo que ya guardaste. ";
                c.plan.ahorro.metaId = c.hechas.meta || null;
                c.answer = r.answer;
            }
            if (!ficha && datos.dias>1) {
                const ida=datos.mes+'-01';
                c.ficha=armarFicha('viaje',{destino:datos.destino,ciudad:datos.destino,ida,
                    vuelta:new Date(Date.parse(ida)+(datos.dias-1)*864e5).toISOString().slice(0,10),viajeros:datos.personas,
                    presupuesto:datos.presupuesto,estilo:datos.hospedaje,intereses:intereses.filter(x=>datos.intereses.includes(x)),
                    zona:'Recomiéndame',investigar:temas});
                if (!c.ficha.intereses.length) c.ficha.intereses=['cultura'];
            }
            guardar(perfil,c);
            if (c.ficha && servicio) {
                const r=tarjeta(c,Object.entries(c.ficha).filter(([k])=>!['tipo','origen'].includes(k)).map(([k,v])=>k+' · '+v));
                return {...r,answer:c.answer,plan:c.plan,choices:[...opcionesGuia.filter(b=>!c.hechas[b.tipo]),...r.choices]};
            }
            return { answer:aviso+c.answer, plan:c.plan, intencion:plantilla, choices:opcionesGuia.filter(b=>!c.hechas[b.tipo]) };
        }
        guardar(perfil,c);
        const p = pasos[i], opciones = [...p.opciones,'No sé'].map(text=>({label:text,text}));
        const resumen = pasos.filter(p=>datos[p.campo]!=null).map(p=>({campo:p.nombre,valor:mostrar(p,datos[p.campo])}));
        return { answer:aviso+p.pregunta, choices:opciones,
            guia:{ id:c.id, plantilla, titulo:c.datos.nombre || ficha?.titulo || (datos.destino?'Viaje a '+datos.destino:'Viaje'), paso:i+1, total:pasos.length,
                pregunta:p.pregunta, opciones, resumen, puedeCancelar:true } };
    }

    // La tarjeta identifica una versión del plan. Nunca se aceptan importes ni fechas del navegador.
    function fechas(c) {
        const { mes,dias=1 } = c.plan.fechas;
        const ida = c.plan.fechas.ida || mes+'-01', vuelta = new Date(Date.parse(ida)+(dias-1)*864e5).toISOString().slice(0,10);
        return { ida,vuelta };
    }
    function avisos(c) {
        const salida = Date.parse(fechas(c).ida+'T09:00:00-05:00');
        const textos = plantillas[c.plantilla] ? c.plan.pendientes : ['Revisar documentos','Confirmar reservas','Preparar maletas'];
        const plazos = plantillas[c.plantilla] && salida-864e5<=now() ? [30,7,0] : [30,7,1];
        return plazos.map((dias,i)=>({ at:salida-dias*864e5, texto:textos[i] }))
            .filter(a=>a.at>now());
    }
    function propuesta(c,{tipo,label}) {
        if (c.hechas[tipo]) return { answer:'Eso ya está guardado.' };
        const {ida,vuelta} = fechas(c);
        const resumen = {
            meta:'Meta compartida de '+dinero(c.plan.costos.total)+' para el '+ida,
            proyecto:c.hechas.meta ? 'Agregar '+c.plan.pendientes.length+' tareas al proyecto compartido existente' : 'Proyecto compartido con '+c.plan.pendientes.length+' tareas y meta de '+dinero(c.plan.costos.total)+' para el '+ida,
            agenda:'Fechas tentativas compartidas del '+ida+' al '+vuelta,
            avisos:avisos(c).map(a=>a.texto+' el '+new Date(a.at).toISOString().slice(0,10)+' a las 9 a. m.').join(', '),
        }[tipo];
        if (!resumen) return { answer:'Ya pasaron las fechas de los avisos previos al plan.' };
        return { answer:resumen+'. ¿Confirmas?', choices:[{ label:'Volver al plan', text:'Sigamos con el plan' }], action:{ type:plantillas[c.plantilla]?'plan_crear':'viaje_crear', label, summary:resumen, planId:c.id, tipo } };
    }
    function ejecutar(accion,perfil) {
        const c = leer(perfil), tipo = accion.tipo;
        if (!c?.plan || c.id !== accion.planId || c.confirmacion?.tipo!==tipo ||
            !c.confirmacion || c.confirmacion.id!==accion.confirmacion ||
            !(plantillas[c.plantilla]?.opciones || opcionesPlan).some(b=>b.tipo===tipo) || c.hechas[tipo])
            throw Error('El plan cambió, venció o ya se guardó.');
        const { ida,vuelta } = fechas(c), { titulo,costos,pendientes } = c.plan;
        db.exec('SAVEPOINT viaje');
        try {
            if (tipo==='meta' || tipo==='proyecto') {
                c.hechas.meta ||= store.saveProject({ name:titulo, target_amount:costos.total, deadline:ida });
                c.plan.ahorro.metaId = c.hechas.meta;
                if (tipo==='proyecto') for (const title of pendientes) store.saveTask({ project_id:c.hechas.meta,title });
            } else if (tipo==='agenda') {
                store.saveCalendarEvent({title:titulo,date:ida});
                store.saveCalendarEvent({title:'Regreso de '+c.plan.destino,date:vuelta});
            } else {
                const lista = avisos(c);
                if (!lista.length) throw Error('Ya pasaron las fechas de los avisos.');
                for (const a of lista) db.prepare('INSERT INTO ai_recordatorio(profile,texto,at,alarma,created) VALUES(?,?,?,0,?)')
                    .run(perfil,titulo+' · '+a.texto,a.at,now());
            }
            c.hechas[tipo] ||= true;
            if (c.plan.id) db.prepare('UPDATE ai_plan SET hechas=?,plan=? WHERE perfil=? AND id=?')
                .run(JSON.stringify(c.hechas),JSON.stringify(c.plan),perfil,c.plan.id);
            delete c.confirmacion;
            guardar(perfil,c);
            db.exec('RELEASE viaje');
            return { ok:true, message:'Listo, guardé los datos del plan.' };
        } catch (e) {
            db.exec('ROLLBACK TO viaje; RELEASE viaje');
            memoria.delete(perfil);
            throw e;
        }
    }
    return { conectar:s=>{servicio=s;}, recibir, activa, responder, ejecutar, borrar };
}
