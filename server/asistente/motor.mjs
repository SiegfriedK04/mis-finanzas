import {crearDialogo} from './dialogo.mjs';
import {entrada,validarOrden} from './interprete.mjs';
import {leerOrden,volumenEcho} from './ordenes.mjs';
import { catalogo } from './entidades.mjs';
import { interpretar } from './interpretar.mjs';
import { crearPropuestas } from './propuestas.mjs';
import { corpus, indiceBase, intenciones } from './clasificador.mjs';
import { normalizar } from './normalizar.mjs';
import { crearTareas } from './acciones.mjs';
// Motor propio del asistente: entiende la pregunta, calcula con los datos de la casa y redacta la respuesta.
// No usa ningún modelo: responde en milisegundos, no inventa cifras y no toca la tarjeta gráfica.
// Lo que no entiende devuelve null (para que responda el modelo de respaldo) y queda anotado para enseñárselo.
import { crearConversacion } from './conversacion.mjs';
import { crearAprendizaje, sugerencias } from './aprendizaje.mjs';
import { panamaToday } from '../fechas.mjs';
import { ordenCasa, aclararOrden } from './contexto.mjs';
import { localPrioritaria, entender } from './entender.mjs';
import { crearHabilidades } from './habilidades.mjs';
import { crearElector, limpiar } from './texto.mjs';

export const MODELO_MOTOR = 'Casita';
const UMBRAL = 0.7;
const ACCIONES = new Set(['echo', 'agregar_compra', 'equipo_accion', 'musica_poner', 'crear_evento', 'cambiar_evento', 'recordatorio', 'ver_recordatorios', 'editar_gasto', 'borrar_gasto', 'abrir', 'escena']);

const palabras=new Set(limpiar(corpus.map(f=>f.texto).join(' ')).split(' '));
export function ruido(texto) {
    const t=limpiar(texto);
    if (/^(?:en hun er hun er hun|quien quiere hacerlo|risas)$/.test(t) || /^www\.\S+$/i.test(texto)) return true;
    return !/[\p{L}\d]/u.test(t) ||
        (/[*[(]/.test(texto) && t.replace(/[*[\]]/g,' ').trim().split(/\s+/)
            .every(p=>/^(?:laughs?|risas?|musica|aplausos|music|laughter|silencio|ruido)$/.test(p))) ||
        /^(?:gracias por ver(?: el video)?|subtitulos (?:por|de|realizados por)\b.*)$/.test(t) ||
        /^(\p{L}+)(?: \1)+$/u.test(t);
}
function desconocido(t) {
    const partes=t.split(' ');
    return partes.length<=4 && partes.every(p=>/^\p{L}+$/u.test(p) && (p==='ya'||!palabras.has(p)));
}

export function crearMotor({ store, fuentes = {}, azar = Math.random, now = Date.now } = {}) {
    const aprendizaje = crearAprendizaje(store.db, now);
    indiceBase();
    const vocabulario=crearPropuestas(store.db,now);
    aprendizaje.conectar(vocabulario);
    aprendizaje.cobertura=vocabulario.cobertura;
    const dialogo=crearDialogo(now);
    fuentes.dialogo=dialogo;
    const recordar=(perfil,equipo=null)=>dialogo.anotar(perfil,{equipo,tema:equipo?'equipo':'musica',recienteHasta:now()+600000});
    const conversacion = crearConversacion({ store, now, fuentes, aprendizaje });
    fuentes.tareas = crearTareas(store,now);
    fuentes.conversacion = conversacion;
    fuentes.aprendizaje = aprendizaje;
    const elegir = crearElector(azar);
    const habilidades = crearHabilidades({ store, elegir, fuentes, now });
    store.db.exec(`CREATE TABLE IF NOT EXISTS ai_desconocida (id INTEGER PRIMARY KEY, profile TEXT NOT NULL, text TEXT NOT NULL,
        intencion TEXT, confianza REAL, created INTEGER NOT NULL)`);

    if (!store.db.prepare('PRAGMA table_info(ai_desconocida)').all().some(c => c.name === 'respondio'))
        store.db.exec('ALTER TABLE ai_desconocida ADD COLUMN respondio TEXT');

    function anotar(perfil, pregunta, resultado = {}, respondio = null) {
        const fila = store.db.prepare('INSERT INTO ai_desconocida(profile,text,intencion,confianza,created,respondio) VALUES(?,?,?,?,?,?)')
            .run(perfil || 'anon', String(pregunta).slice(0, 300), resultado.intencion || null, resultado.confianza || 0, now(), respondio);
        store.db.prepare('DELETE FROM ai_desconocida WHERE id <= (SELECT MAX(id)-300 FROM ai_desconocida)').run();
        return fila.lastInsertRowid;
    }

    // Lo que no entendió, agrupado por texto, para revisarlo en Ajustes › Asistente.
    function desconocidas(limite = 50) {
        return store.db.prepare(`SELECT text, COUNT(*) veces, MAX(created) ultima, intencion, respondio FROM ai_desconocida
            GROUP BY lower(text) ORDER BY ultima DESC LIMIT ?`).all(Math.min(200, Math.max(1, Number(limite) || 50)));
    }
    const olvidar = () => store.db.prepare('DELETE FROM ai_desconocida').run();

    const activa=perfil=>conversacion.activa(perfil) || fuentes.tareas.esperaMeta(perfil);
    async function responder(ctx) {
        const perfil=ctx.perfil || 'anon';
        if (/^(repeat|repite|repitelo|que dijiste)$/.test(limpiar(ctx.pregunta).replaceAll('*','').replace(/^casita /,''))) {
            const anterior=store.db.prepare("SELECT 1 FROM sqlite_master WHERE name='ai_message'").get() && store.db.prepare("SELECT text FROM ai_message WHERE profile=? AND role='assistant' AND status='ok' ORDER BY id DESC LIMIT 1").get(perfil);
            const answer=dialogo.leer(perfil).ultima || anterior?.text || 'Aún no tengo una respuesta que repetir.';
            dialogo.anotar(perfil,{turno:{pregunta:ctx.pregunta,respuesta:answer}});
            return {model:MODELO_MOTOR,intencion:'repetir',answer};
        }
        const antes=dialogo.leer(perfil).pendiente;
        const r=await resolver(ctx);
        if (antes && antes===dialogo.leer(perfil).pendiente && !['ruido','musica_poner'].includes(r?.intencion))
            dialogo.resolver(perfil);
        if (r?.choices?.length && (r.intencion==='confirmar_hdmi' ||
            r.intencion==='equipo_accion' && !r.hecho || r.intencion==='musica_control' && !r.hecho))
            dialogo.preguntar(perfil,{tema:'equipo',dato:'eleccion',opciones:r.choices});
        const id=r?.intencion || '';
        const tema=id.startsWith('musica_')?'musica'
            : id.startsWith('equipo_')?'equipo'
            : id==='viaje'?'viaje'
            : /^(gastos|pagos|disponible|ingresos|comparar|proyeccion)/.test(id)?'finanzas':'otro';
        dialogo.anotar(perfil,{tema,turno:{tema,pregunta:ctx.pregunta,respuesta:r?.answer},...(r?.answer?{ultima:r.answer}:{})});
        return r;
    }
    async function resolver({ pregunta, registro = {}, perfil = null, nombre = '', soloAcciones = false, hoy = panamaToday(), horaPanama = Number(new Date(now() - 5 * 3600000).toISOString().slice(11, 13)) }) {
        let texto = String(pregunta || '').trim();
        const profile = perfil || 'anon';
        if (!texto) return null;
        if (ruido(texto)) return {model:MODELO_MOTOR,intencion:'ruido',answer:'No te escuché bien, ¿me lo repites?'};
        const frase=limpiar(texto).replace(/^casita /,'');
        if (/^(?:hablame sobre la aplicacion|que puedes hacer|que es casita|que sabes hacer)$/.test(frase))
            return {model:MODELO_MOTOR,intencion:'ayuda',answer:'Soy Casita, tu asistente de casa.\nHogar · Controlo equipos y música.\nOrganización · Llevo la agenda, las compras y los proyectos.\nFinanzas · Resumo gastos y pagos.'};
        if (frase==='por que no me entiendes') {
            const ultima=store.db.prepare('SELECT text FROM ai_desconocida WHERE profile=? ORDER BY id DESC LIMIT 1').get(profile);
            return {model:MODELO_MOTOR,intencion:'ayuda',answer:(ultima?'No entendí «'+ultima.text+'». ':'')+'Prueba con una sola acción y el nombre del equipo, por ejemplo «enciende Ultron».'};
        }
        if (/^(literalmente )?se escribe como lo escribiste$/.test(frase)) {
            const anterior=habilidades.reintento(perfil);
            if (!anterior) return {model:MODELO_MOTOR,intencion:'musica_poner',answer:'¿Qué canción o artista quieres que vuelva a buscar?'};
            texto=anterior;
        }
        const estado=dialogo.leer(profile);
        const pendiente=estado.pendiente;
        async function traducir(plantilla) {
            const duda=answer=>{
                registro.dudaIA=true;
                return {model:MODELO_MOTOR,answer:answer || '¿Qué quisiste decir?'};
            };
            if (!entrada(pregunta)) return duda();
            const hogar=habilidades.hogar;
            let reloj;
            try {
                await Promise.race([Promise.allSettled([hogar.precargar(),fuentes.nombresEcho?.(perfil)]),
                    new Promise(resolve=>{reloj=setTimeout(resolve,350);})]);
            } finally {clearTimeout(reloj);}
            const lista=hogar.foto();
            const c=entrada(pregunta,{...dialogo.leer(profile),pendiente},lista);
            const {orden:o,answer}=plantilla?{orden:plantilla}:await registro.interpretar(profile,c,registro.signal);
            if (registro.signal?.aborted || !validarOrden(o,c)) return duda(answer);
            const id=o.intencion;
            if (!habilidades[id]) return duda();
            if (['musica_poner','musica_control','equipo_accion'].includes(id) && /\b(no|nunca|tampoco|excepto)\b/.test(frase)) return duda();
            let pedido=pregunta;
            let partes={};
            if (id==='equipo_accion') {
                partes=leerOrden(texto,lista,{plantilla:o});
                if (!partes?.objetivo) return duda();
            }
            if (id==='equipo_estado') pedido='estado de '+o.equipo;
            if (id==='musica_control') {
                if (o.destino && !c.echos.includes(o.destino)) return duda();
                pedido=o.atributo==='volume'?(o.destino?'pon el volumen de echo al '+o.valor+'% en dispositivo '+o.destino:'pon el volumen al '+o.valor+'%')
                    :({pause:'pausa',play:'reanuda la música',next:'siguiente canción',previous:'canción anterior'})[o.atributo];
            }
            if (id==='musica_poner') pedido=(o.cola?'Luego de esta canción pon ':'Reproduce ')+
                (o.cancion||'una canción')+(o.artista?' de '+o.artista:'')+(o.destino?' en '+o.destino:'');
            const r=await habilidades[id]({perfil:profile,hoy,nombre,horaPanama,entidades:{},pregunta:pedido,texto:limpiar(pedido),...partes});
            if (!r?.answer) return duda(o.pregunta);
            registro.interpretada=true;
            if (r.ultimoEquipo) recordar(profile,r.ultimoEquipo);
            if (!plantilla && r.hecho && r.confirmado!==false && !/no pude/i.test(r.answer))
                aprendizaje.aprender(profile,pregunta,id,'ia',o);
            return {...r,model:MODELO_MOTOR,intencion:id};
        }
        const aprendida=aprendizaje.plantilla(profile,pregunta);
        if (aprendida) return traducir(aprendida);
        if (pendiente?.dato==='eleccion' || pendiente?.opcionesDestino) {
            const opciones=pendiente.opcionesDestino?.map(label=>({label,text:'Ponla en '+label})) || pendiente.opciones;
            const num=frase.replace(/^(?:la |el )/,'');
            const indice=({primera:1,primero:1,segunda:2,segundo:2,tercera:3,tercero:3,si:opciones.length===1?1:0})[num] || Number(num);
            const opcion=opciones[indice-1] || opciones.find(o=>limpiar(o.label)===frase);
            if (opcion) texto=opcion.text;
        }
        const normal=limpiar(normalizar(texto).texto);
        const continuar=pendiente?.tema==='musica' && (habilidades.eleccion(perfil,normal)
            || /^(?:ponla en|ponlo en|en |no veo las opciones|no me gusta|literalmente se escribe|se escribe|agrega.*cola)/.test(normal));
        if (pendiente?.dato==='cancion' && !continuar && /^[\p{L}\d' -]{2,65}$/u.test(frase)
            && !/^(?:no|si|gracias|hola|cancelar?|pon\w*|reproduce|abre|dime|que|como|cuanto|cuando|tengo|quiero|recuerdame|anota|crea|apaga|prende|enciende|estado|sube\w*|baja\w*|pausa|agenda|gaste|ayuda)\b/.test(frase)
            && !/\b(ventilador|volumen|modo|velocidad|temperatura|hdmi|entrada|agenda|compras|gastos|pagos|visa|hotel|presupuesto)\b/.test(frase)
            && !localPrioritaria(texto) && !ordenCasa(texto)) {
            const destino=pendiente.destino?' en '+pendiente.destino:'';
            const pedido='Reproduce una canción de '+texto+destino;
            dialogo.resolver(profile);
            const r=await habilidades.musica_poner({perfil,pregunta:pedido,texto:limpiar(pedido),tituloAlternativo:texto});
            if (r) {
                return local('musica_poner',r);
            }
        }
        if (!continuar) dialogo.resolver(profile);
        function local(intencion,r) {
            if (r?.ultimoEquipo || r?.sonando || intencion.startsWith('musica_') && r?.hecho) recordar(profile,r.ultimoEquipo);
            if (r?.hecho) aprendizaje.observar(profile,texto,intencion,r);
            return {...r,intencion,model:intencion==='musica_control'?'Acción local':MODELO_MOTOR};
        }
        const musica=frase.match(/^(?:pon|reproduce) (?:musica|una cancion)(?: en ((?:la )?(?:echo|alexa|eco|tv|television)\b.*))?$/);
        if (musica) {
            dialogo.preguntar(profile,{tema:'musica',dato:'cancion',destino:musica[1]});
            return local('musica_poner',{answer:'¿Qué canción o artista quieres escuchar?'});
        }
        if (/^crea una lista de spotify\b/.test(frase))
            return local('musica_poner',{answer:'No puedo crear esa lista en Spotify desde aquí. Puedo poner las canciones en cola.'});
        if (/^(?:tengo (?:alguna )?cancion reproduciendo|echo(?: dot)?(?: de .+)? esta sonando)$/.test(frase))
            return local('musica_estado',await habilidades.musica_estado({perfil,texto:frase}));
        if (/^(?:dime |hablame del |cual es )?(?:el )?estado (?:de|del) |^(?:la |el )?[\w ]+ esta (?:en sentido|encendid[ao]|prendid[ao])$/.test(frase)
            && !/\b(alexa|echo|red|internet|spotify)\b/.test(frase) && fuentes.devices) {
            const r=await habilidades.equipo_estado({texto:frase.replace(/en sentido$/,'encendida'),soloMencion:true});
            if (r) return local('equipo_estado',r);
        }
        const volumen=volumenEcho(normal,estado,now());
        if (volumen) return local('musica_control',await habilidades.musica_control({perfil,texto:volumen}));
        if (fuentes.devices && (/^(?:modo |temperatura |nivel |volumen |pon|ajusta|sube|baja|cambia|enciende|apaga|prende|abre|silencia|velocidad |ventilador |un poco )/.test(normal)
            || pendiente?.tema==='equipo' || /^\w+ a ?\d+$/.test(normal))) {
            const hogar=habilidades.hogar;
            const carga=hogar.precargar();
            if (carga) {
                let reloj;
                try { await Promise.race([carga,new Promise(r=>{reloj=setTimeout(r,350);})]); }
                finally { clearTimeout(reloj); }
            }
            const partes=leerOrden(texto,hogar.foto(),{...estado,pendiente});
            if (partes?.answer && !partes.pendiente) return local('equipo_accion',{answer:partes.answer});
            if (partes?.pendiente) {
                dialogo.preguntar(profile,partes.pendiente);
                return local('equipo_accion',{answer:partes.answer});
            }
            if (partes?.objetivo) {
                const r=await hogar.equipo_accion({...partes,pregunta:texto,perfil});
                return local('equipo_accion',r);
            }
        }
        if (estado.tema==='viaje' && /^(?:eso|sigamos con eso)$/.test(frase)) texto='Sigamos con el viaje';
        const enGuia=conversacion.activa(profile);
        const esperaMeta=fuentes.tareas.esperaMeta(profile);
        // Preguntas abiertas claras salen del plan en curso (no son respuestas a él).
        const abierta=/^(?:recomiendame|recomiendanos|explicame|cuentame|que es|quien es|quien fue|como se hace|dime un chiste|dame una receta|que significa) \S/.test(limpiar(normalizar(texto,{soloCortesia:true}).texto));
        const orden=(enGuia || esperaMeta) && (abierta || localPrioritaria(texto) || /^(?:pongas|pon|ajusta|cambia|sube|baja|reproduce|detectas|haz que alexa)\b/.test(limpiar(normalizar(texto).texto)) || ordenCasa(texto) || /^(?:recuerdame|anota|agrega|abre|avisa|avisale|crea una tarea|cancela la tarea|gaste|compre)\b/.test(limpiar(texto)));
        function respuestaGuiada(guiada) {
            const intencion=guiada.intencion || guiada.guia?.plantilla || (guiada.action?.type==='plan_crear'?'plan':'viaje');
            if (guiada.action) aprendizaje.observar(profile,texto,intencion,guiada);
            return {...guiada,model:MODELO_MOTOR,intencion};
        }
        if (estado.tema==='viaje' && !enGuia && /\b(visa|presupuesto|gastar|personas|fechas|hotel)\b/.test(frase)) {
            const guia=await conversacion.responder(profile,texto,hoy);
            if (guia) return respuestaGuiada(guia);
        }
        if (esperaMeta && !orden) {
            if (/^\$?\d+(?:[.,]\d{1,2})?$/.test(texto)) texto='meta de '+texto;
            if (!/^(?:meta (?:de )?\$?\d+(?:[.,]\d{1,2})?|cancelar(?: tarea)?)$/i.test(texto))
                return {model:MODELO_MOTOR,intencion:'tarea_crear',answer:'¿Qué monto quieres para la meta del proyecto? También puedes cancelar.'};
        }
        if (enGuia && !esperaMeta && !orden) {
            const guia=await conversacion.responder(profile,texto,hoy);
            if (guia) return respuestaGuiada(guia);
        }
        if (/^otra cosa: /i.test(texto)) { registro.id = anotar(perfil,texto.slice(11)); return null; }
        const corto=limpiar(normalizar(texto,{soloCortesia:true}).texto).replace(/^(?:una vez|mira|escucha|fijate|dale|ya|y) (?=pasa$|otra$|regresa$)/,'');
        const pista={pasa:'siguiente canción',otra:'siguiente canción','la siguiente':'siguiente canción',
            'la de antes':'canción anterior',regresa:'canción anterior',
            'mas bajo':'baja el volumen','mas alto':'sube el volumen',bajale:'baja el volumen',subele:'sube el volumen'};
        if (Object.hasOwn(pista,corto) && !conversacion.activa(profile)) {
            const reciente=dialogo.leer(profile);
            const d=reciente?.equipo;
            if (!(reciente.recienteHasta>now()) || (d && !/volumen/.test(pista[corto])))
                return {model:MODELO_MOTOR,answer:'¿Te refieres a la música o a un equipo de la casa?'};
            texto=pista[corto];
            if (d) texto=(d.tipo==='DEVICE_AIR_CONDITIONER'?texto.replace('el volumen','la temperatura'):texto)+' de '+d.nombre;
        }
        if (/^no veo las opciones de la cancion/.test(corto))
            return local('musica_poner',habilidades.opcionesMusica(perfil));
        if (corto.startsWith('ayuda para ')) {
            const tema=Object.values(intenciones).find(n=>limpiar(n)===corto.slice(11));
            if (tema) return {model:MODELO_MOTOR,answer:'Para '+tema.toLowerCase()+', dime la acción y los detalles que quieres usar.'};
        }
        const reciente=dialogo.leer(profile);
        if (/^ponlo en (velocidad|modo|temperatura|nivel) /.test(corto) && reciente?.equipo && reciente.recienteHasta>now())
            texto='pon '+reciente.equipo.nombre+' en '+corto.slice(9);
        const limpio=limpiar(normalizar(texto).texto);
        const equipo=/\b(ventilador|velocidad|nivel|temperatura|modo|volumen|hdmi|entrada)\b/.test(limpio)
            || [...habilidades.hogar.nombres(),...Object.values(store.getSetting('equipos:alias',{})).flat()].some(n=>n && (' '+limpio+' ').includes(' '+limpiar(n)+' '));
        const seleccion = !equipo && habilidades.eleccion(perfil,limpiar(normalizar(texto).texto));
        if (seleccion) {
            const r=await habilidades.musica_poner({perfil,pregunta:texto,texto:limpiar(normalizar(texto).texto)});
            if (r?.hecho) recordar(profile);
            return {...r,model:MODELO_MOTOR,intencion:'musica_poner'};
        }
        const aviso=await habilidades.avisarPerfil(perfil,texto);
        if (aviso) return {...aviso,model:MODELO_MOTOR,intencion:'aviso'};
        const tarea = fuentes.tareas.responder(texto,profile);
        if (tarea) {
            if (tarea.action?.type==='tarea_crear') aprendizaje.observar(profile,texto,'tarea_crear',tarea);
            return {...tarea,model:MODELO_MOTOR,intencion:'tarea_crear'};
        }
        const prioritaria = localPrioritaria(texto);
        if (prioritaria) {
            if (prioritaria.startsWith('musica_')) dialogo.anotar(profile,{previo:{ intencion:prioritaria, entidades:{}, musicaHasta:now()+120000 }});
            const r = await habilidades[prioritaria]({ perfil, hoy, nombre:nombre || store.getSetting("profile:"+perfil,{})?.name || ({owner:"Gabriel",member:"Stephany"})[perfil], texto:limpiar(normalizar(texto).texto) });
            if (prioritaria==='musica_control' && r?.hecho) recordar(profile);
            return { ...r, model:prioritaria === 'musica_control' ? 'Acción local' : MODELO_MOTOR, intencion:prioritaria };
        }
        const categorias = store.categories();
        habilidades.hogar?.precargar();
        // Un título breve con artículo solo continúa el turno musical reciente del mismo perfil.
        const anterior = dialogo.leer(profile).previo;
        const titulo = anterior?.musicaHasta > now() && /^(el|la|los|las) [\p{L}\d]+[.!]?$/iu.test(texto)
            && !/^(?:el|la) (?:[123]|ultima|aire|tele|tv|clima|hora|agenda|lista|red|luz|siguiente|anterior|canción|pista|primera|segunda|tercera|otro|otra|música)$/iu.test(texto);
        let pedido = titulo ? 'Reproduce la canción ' + texto : texto;
        const opciones={categorias,hoy,equipos:[...habilidades.hogar.nombres(), ...Object.values(store.getSetting('equipos:alias', {})).flat().map(limpiar)]};
        let resultado=entender(pedido,{...opciones,buscarEjemplo:frase=>vocabulario.vigente(profile,frase,aprendizaje.buscar(profile,frase)),previo:dialogo.leer(profile).previo||null});
        if (equipo && !/^ponla en /.test(limpio) && (resultado.intencion==='musica_poner' || /^pon(?:lo)? .*?\b(?:velocidad|ventilador|nivel)\b/.test(limpio)))
            resultado={intencion:'equipo_accion',confianza:1,texto:limpio};
        if (/^echo dot(?: de .+)?$/.test(limpio) && !limpio.endsWith('esta sonando')) resultado={intencion:'echo',confianza:1,texto:'detectas a '+limpio};
        if (!enGuia && resultado.intencion!=='abrir') {
            const guiada=await conversacion.responder(profile,texto,hoy,resultado.intencion);
            if (guiada) return respuestaGuiada(guiada);
        }
        if (!resultado.intencion && !resultado.abierta && desconocido(limpiar(texto)))
            return {model:MODELO_MOTOR,intencion:'incomprensible',answer:'No te entendí, ¿me lo dices de otra forma?'};
        if (resultado.confianza<0.45 && !resultado.abierta) {
            opciones.musica=()=>catalogo((k,d)=>store.getSetting(k,d),perfil);
            const intento=interpretar(texto,opciones,vocabulario,profile,registro);
            if (intento.respuesta) return registro.interpretar?traducir():intento.respuesta;
            if (intento.resultado) ({pedido,resultado}=intento);
        }
        if (registro.interpretar && resultado.confianza < UMBRAL &&
            (registro.ordenCasa || ordenCasa(texto) || (!resultado.abierta && (equipo || resultado.confianza>=0.45)))) return traducir();
        if (resultado.confianza < UMBRAL && ordenCasa(texto)) return aclararOrden(texto);
        if (resultado.confianza >= 0.45 && resultado.confianza < UMBRAL)
            return { ...sugerencias(resultado.intencion,texto,resultado.segunda), model:MODELO_MOTOR };
        const habilidad = resultado.intencion && habilidades[resultado.intencion];
        const financiera = resultado.confianza === 1 && ['gastos','gastos_categoria','comparar','disponible','proyeccion','pagos','ingresos_mes'].includes(resultado.intencion);
        if (soloAcciones && !registro.clasificador && !financiera && !ACCIONES.has(resultado.intencion)) return null;   // modo Profundo: el análisis lo hace la suscripción
        if (!habilidad || resultado.confianza < UMBRAL) { registro.id = anotar(perfil, texto, resultado); return null; }
        const respuesta = await habilidad({ entidades: resultado.entidades, nombre: String(nombre || '').trim(), hoy, horaPanama, perfil, pregunta: pedido, texto: resultado.texto || limpiar(texto) });
        if (!respuesta) {
            if (['equipo_accion','equipo_estado','escena'].includes(resultado.intencion))
                return {model:MODELO_MOTOR,answer:'No pude consultar los equipos. Revisa la conexión en Hogar.'};
            if (registro.clasificador || resultado.intencion.startsWith('musica_'))
                return registro.interpretar?traducir():{...sugerencias(resultado.intencion,texto,null,intenciones),model:MODELO_MOTOR};
            registro.id = anotar(perfil, texto, resultado);
            return null;
        }
        if (!['saludo', 'gracias', 'ayuda'].includes(resultado.intencion)) dialogo.anotar(profile,{previo:{ intencion: resultado.intencion, entidades: resultado.entidades,
            musicaHasta: resultado.intencion.startsWith('musica_') ? now() + 120000 : 0 }});
        if (respuesta.ultimoEquipo) recordar(profile,respuesta.ultimoEquipo);
        if (resultado.intencion.startsWith('musica_') && (respuesta.hecho || resultado.intencion==='musica_estado' && respuesta.sonando)) recordar(profile);
        aprendizaje.observar(profile,texto,resultado.intencion,respuesta);
        return { ...respuesta, model: MODELO_MOTOR, intencion: resultado.intencion };
    }

    function registrarRespuesta(perfil, pregunta, proveedor, registro) {
        if (registro.id != null) {
            store.db.prepare('UPDATE ai_desconocida SET respondio=? WHERE id=? AND profile=? AND text=?')
                .run(proveedor, registro.id, perfil, pregunta.slice(0, 300));
        } else anotar(perfil, pregunta, {}, proveedor);
    }
    function borrarContexto(perfil) {
        conversacion.borrar(perfil);
        dialogo.olvidar(perfil);
    }
    return { dialogo, alConfirmar:fn=>{fuentes.publicarMusica=fn;}, vocabulario, aprendizaje, conversacion, borrarContexto, activa, registrarRespuesta, responder, desconocidas, olvidar, agenda: habilidades.recordatorios };
}
