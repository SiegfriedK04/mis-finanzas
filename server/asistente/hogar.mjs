// Equipos de la casa en el motor propio: encender, apagar, temperatura, modo, ventilador, volumen y «¿está prendido…?».
// Las órdenes a equipos se ejecutan directo (son seguras y reversibles) y la respuesta trae «Deshacer» con el estado anterior.
// Una orden puede traer varias acciones: «enciende a Ultron y ponlo en modo frío».
import { equipoMencionado, usoEquipo } from './entidades.mjs';
import { normalizar } from './normalizar.mjs';
import { lista, frases, limpiar } from './texto.mjs';

const respuesta = (answer, evidence = [], extra = {}) => ({ answer, evidence, recommendations: [], caveat: null, ...extra });
// Cómo se le dice a cada tipo de equipo en la casa.
const TIPOS = [
    { tipo: 'DEVICE_AIR_CONDITIONER', palabras: /\b(aire|aires|ac|clima|split|acondicionado)\b/ },
    { tipo: 'DEVICE_TV', palabras: /\b(estivi|entrada|tele|tv|television|televisor|pantalla|hdmi\d*|netflix|youtube|disney|plex|max|prime video)\b/ },
];
// Modos y velocidades del aire: palabras en español → fragmentos de los valores de LG ThinQ.
const MODOS = [['frio', 'COOL', 'frío'], ['enfriar', 'COOL', 'frío'], ['seco', 'DRY', 'seco'], ['deshumidificar', 'DRY', 'seco'], ['ventilador', 'FAN', 'ventilador'],
    ['ventilacion', 'FAN', 'ventilador'], ['auto', 'AUTO', 'automático'], ['automatico', 'AUTO', 'automático'], ['calor', 'HEAT', 'calor'], ['calefaccion', 'HEAT', 'calor'], ['ahorro', 'ENERGY', 'ahorro']];
const VELOCIDADES = [[/\b(bajo|baja|minimo|suave|lento)\b/, 'LOW', 'bajo'], [/\b(medio|media|normal)\b/, 'MID', 'medio'],
    [/\b(alto|alta|maximo|fuerte|rapido)\b/, 'HIGH', 'alto'], [/\b(auto|automatico)\b/, 'AUTO', 'automático']];
// Niveles «1–5» de la app ThinQ: las opciones sin AUTO, de menor a mayor (LG no garantiza el orden de la lista).
const RANGO = { SLOW: 0, LOW: 1, LOW_MID: 2, MID: 3, MID_HIGH: 4, HIGH_MID: 4, HIGH: 5, POWER: 6, TURBO: 6 };
const rango = (o, i) => { const v = String(o).toUpperCase(), n = v.match(/\d+/)?.[0];
    return v in RANGO ? RANGO[v] : n != null ? Number(n) : 100 + i; };
export const escalones = opciones => opciones.map((o, i) => [o, rango(o, i)]).filter(([o]) => !/AUTO|NATURE/i.test(o))
    .sort((a, b) => a[1] - b[1]).map(([o]) => o);
const opcionLG = (opciones, clave) => opciones.find(o => o.toUpperCase() === clave) || opciones.find(o => o.toUpperCase().includes(clave));
export const NOMBRE_MODO = v => MODOS.find(([, k]) => String(v).toUpperCase().includes(k))?.[2] || String(v).toLowerCase();
const NOMBRE_VEL = v => /AUTO|NATURE/i.test(v) ? 'automático'
    : RANGO[v]>=1 && RANGO[v]<=5 ? 'nivel '+RANGO[v] : descripcion(v);
const velocidades=opciones=>lista([...new Set([...escalones(opciones),...opciones.filter(o=>/AUTO|NATURE/i.test(o))].map(NOMBRE_VEL))]);
const descripcion = v => ({ LOW_MID:'medio bajo', MID_HIGH:'medio alto', HIGH_MID:'medio alto' })[v]
    || VELOCIDADES.find(([, k]) => v === k)?.[2] || String(v).toLowerCase().replaceAll('_', ' ');

const encendido = d => /encendid|en linea/.test(limpiar(d.state || ''));
const apagado = d => /apagad|sin conexion/.test(limpiar(d.state || ''));
const esTV = d => d.type === 'DEVICE_TV';
const pron = d => esTV(d) ? 'la' : 'lo';
const control = (d, id) => (d.actions || []).find(a => a.id === id);
const localTV = d => esTV(d) && (d.source === 'local' || d.id?.startsWith('webos:') || d.wake_available != null);

// ThinQ puede anunciar la misma pantalla sin controles. Conserva sus nombres para el dictado.
function unificarTV(equipos) {
    const locales = equipos.filter(localTV);
    if (locales.length !== 1) return equipos;
    const duplicadas = equipos.filter(d => esTV(d) && !localTV(d) && !d.actions?.length);
    if (!duplicadas.length) return equipos;
    const nombres = duplicadas.flatMap(d => [d.name, ...(d.alias || [])]);
    const apodo=locales[0].alias?.[0] || duplicadas.find(d=>d.alias?.length)?.alias[0];
    return equipos.filter(d => !duplicadas.includes(d)).map(d => d === locales[0]
        ? { ...d, apodo, alias:[...(d.alias || []), ...nombres] } : d);
}

function sinControl(d, o) {
    if (esTV(d) && !localTV(d))
        return `ThinQ no permite ${o.etiqueta} en ${d.name}. Enciende la TV con el control y actualiza Hogar para detectar webOS en la red local`;
    if (o.id === 'power_on')
        return `${d.name} no se puede encender desde Casita porque falta su dirección de red. Enciéndela con el control y actualiza Hogar con la TV en la misma red`;
    if (esTV(d) && apagado(d)) return `${d.name} está apagada o sin conexión. Enciéndela antes de intentar ${o.etiqueta}`;
    return `${d.name} no permite ${o.etiqueta} ahora. Revisa su estado en ${esTV(d) ? 'Hogar' : 'LG ThinQ'} y vuelve a intentarlo`;
}
// «la TV de la sala», «el aire del cuarto», pero «Ultron» sin artículo.
const nom = d => /^(tv|tele|televisor|television|pantalla)\b/i.test(d.name) ? 'la ' + d.name : /^(aire|ac|split)\b/i.test(d.name) ? 'el ' + d.name : d.name;

// Busca el equipo por su nombre («Ultron») o por cómo se le dice («el aire», «la tele»). Si hay varios, devuelve candidatos.
export function buscarEquipo(texto, equipos) {
    texto = limpiar(normalizar(texto).texto);
    texto=texto.replace(/\bdultron\b/g,'ultron');
    const porNombre = equipos.filter(d => [d.name, ...(d.alias || [])].some(n => limpiar(n) && (' ' + texto + ' ').includes(' ' + limpiar(n) + ' ')));
    if (porNombre.length) return porNombre.length === 1 ? { equipo: porNombre[0] } : { varios: porNombre };
    const parecido = equipoMencionado(texto,equipos);
    if (parecido) return {equipo:parecido};
    const tipo = TIPOS.find(t => t.palabras.test(texto)) || (/\b(calor|frio|ventilador|velocidad|modo|temperatura|grados)\b/.test(texto) ? TIPOS[0] : null);   // «tengo calor», «ventilador en 2» → el aire
    if (!tipo) return { ninguno: true };
    const delTipo = equipos.filter(d => d.type === tipo.tipo);
    return delTipo.length === 1 ? { equipo: delTipo[0] } : delTipo.length ? { varios: delTipo } : { faltaTipo: tipo.tipo };
}

// Divide una orden compuesta en partes: «enciende a Ultron y ponlo en modo frío» → dos partes.
export function partes(texto) {
    return texto.split(/\s*,\s*(?:y\s+)?(?:luego|despues)?\s*|\s+y\s+(?:luego\s+|despues\s+)?|\s+(?:luego|despues)\s+/).map(s => s.trim()).filter(Boolean);
}

// Qué orden pide una parte del texto para un equipo. Devuelve { id, value, hecho } o { error } o null.
export function orden(texto, d) {
    texto = limpiar(normalizar(texto).texto);
    const temp = control(d, 'temperature'), modo = control(d, 'mode'), vent = control(d, 'fan');
    if (vent && !/\bmodo\b/.test(texto) && /\bnivel \w+$/.test(texto))
        texto=texto.replace(/^.*\bnivel /,'ventilador en ');
    if (/\b(ventilador|velocidad)\b/.test(texto)) {
        texto=texto.replace(/\d+ o (medio|bajo|alto)$/, '$1').replace(/\ba(\d+)$/, 'a $1').replace(/(?:en el|(?:en |a )?nivel) (\w+)$/, 'en $1')
            .replace(/maxima$/, 'maximo').replace(/minima$/, 'minimo').replace(/automatica$/, 'automatico');
    }
    if (/ventilador (?:de |del |ultron|dultron)/.test(texto)) {
        const valor=texto.match(/ (?:a|al|en|velocidad) (\w+(?: alto| bajo)?)$/)?.[1]
            || texto.match(/ (maximo|minimo|automatico|auto)$/)?.[1];
        if (valor?.startsWith('medio ')) {
            const opcion=vent?.options?.find(o=>descripcion(o)===valor);
            if (opcion) return {id:'fan',value:opcion,etiqueta:'ajustar el ventilador',hecho:()=>d.name+' con el ventilador en '+NOMBRE_VEL(opcion)};
            return {error:'Elige entre '+velocidades(vent?.options||[])};
        }
        if (valor) texto='ventilador en '+valor;
        else if (!/^(sube|baja) /.test(texto)) return {error:'¿A qué velocidad? '+velocidades(vent?.options||[])};
    }
    if (/^(sube|baja) el ventilador\b/.test(texto)) {
        const niveles = escalones(vent?.options || []);
        const actual = niveles.indexOf(vent?.value);
        const valor = niveles[actual + (texto.startsWith('sube') ? 1 : -1)];
        if (actual < 0 || !valor) return { error:'No puedo ajustar más el ventilador desde ese nivel.' };
        return { id:'fan', value:valor, etiqueta:'ajustar el ventilador', hecho:() => 'puse el ventilador en ' + NOMBRE_VEL(valor) };
    }
    // Ventilador: «ventilador en 2», «ventilador medio», «velocidad alta».
    const velTexto = texto.match(/\b(?:ventilador|velocidad|ventilacion)\b(?: del aire)?\s+(?:(?:en|a|al)\s+)?(\w+)/)?.[1];
    const numero = ['','uno','dos','tres','cuatro','cinco'].indexOf(velTexto);
    const nivel = numero > 0 ? numero : /^\d+$/.test(velTexto) ? Number(velTexto) : null;
    const velocidad = VELOCIDADES.find(([re]) => re.test(velTexto));
    if (velocidad || nivel != null) {
        if (!vent) return { error: `${d.name} no permite ajustar el ventilador` };
        const opciones = vent.options || [];
        const nombre = velocidad?.[2] || velTexto;
        const niveles=escalones(opciones);
        const opcion = velTexto==='maximo' ? niveles.at(-1) : velTexto==='minimo' ? niveles[0]
            : velocidad?.[1]==='AUTO' ? opciones.find(o=>/AUTO|NATURE/i.test(o))
            : velocidad ? opcionLG(opciones, velocidad[1]) : niveles.find(o=>RANGO[o]===nivel) ?? (niveles.some(o=>RANGO[o]) ? undefined : niveles[nivel-1]);
        if (!opcion) return { error: `${d.name} no tiene la velocidad «${nombre}». Tiene ${velocidades(vent.options||[])}.` };
        return { id: 'fan', value: opcion, etiqueta: `poner el ventilador en ${NOMBRE_VEL(opcion)}`, hecho: ya => ya ? `le puse el ventilador en ${NOMBRE_VEL(opcion)}` : `${d.name} con el ventilador en ${NOMBRE_VEL(opcion)}` };
    }
    // Modo: «modo frío», «ponlo en seco», «en ventilador».
    const palabraModo = MODOS.find(([p]) => new RegExp(`\\b(modo|en|a) ${p}\\b`).test(texto) || (new RegExp(`\\bmodo\\b.*\\b${p}\\b`).test(texto)));
    if (modo && palabraModo) {
        const opcion = opcionLG(modo.options || [], palabraModo[1]);
        if (!opcion) return { error: `${d.name} no tiene modo ${palabraModo[2]}. Tiene ${lista((modo.options || []).map(NOMBRE_MODO))}.` };
        return { id: 'mode', value: opcion, etiqueta: `poner el modo ${NOMBRE_MODO(opcion)}`, hecho: ya => ya ? `${pron(d)} puse en modo ${NOMBRE_MODO(opcion)}` : `puse ${nom(d)} en modo ${NOMBRE_MODO(opcion)}` };
    }
    const volumen=texto.match(/\bvolumen (?:al? |en )?(\d+)\s*%?$/);
    if (volumen && control(d,'volume')) return {id:'volume',value:Number(volumen[1]),etiqueta:'ajustar el volumen',hecho:()=>d.name+' al '+volumen[1]+' %'};
    const grados = texto.match(/\b(\d{2})\b(?: ?(grados|°))?/);
    if (temp && grados && /\b(pon|ponlo|ponla|ponme|ajusta|ajustalo|deja|dejalo|cambia|coloca|colocalo|a)\b/.test(texto)) {
        const v = Number(grados[1]);
        if (v < temp.min || v > temp.max) return { error: `${d.name} acepta entre ${temp.min} y ${temp.max} °C.` };
        return { id: 'temperature', value: v, etiqueta: `poner ${v} °C`, hecho: ya => ya ? `${pron(d)} puse a ${v} °C` : `puse ${nom(d)} a ${v} °C` };
    }
    const actual = Number(temp?.value);
    if (temp && Number.isFinite(actual) && /\b(sube|subele|aumenta)\b.*\b(temperatura|grados?|aire)\b|\b(tengo|hace|que) frio\b/.test(texto))
        return { id: 'temperature', value: actual + 1, etiqueta: 'subir la temperatura', hecho: ya => ya ? `${pron(d)} subí a ${actual + 1} °C` : `subí ${nom(d)} a ${actual + 1} °C` };
    if (temp && Number.isFinite(actual) && /\b(baja|bajale|disminuye)\b.*\b(temperatura|grados?|aire)\b|\b(tengo|hace|que) calor\b/.test(texto)) {
        if (/calor/.test(texto) && apagado(d) && control(d, 'power')) return { id: 'power', value: 'POWER_ON', etiqueta: 'encender', hecho: ya => ya ? `${pron(d)} encendí` : `encendí ${nom(d)}` };
        return { id: 'temperature', value: actual - 1, etiqueta: 'bajar la temperatura', hecho: ya => ya ? `${pron(d)} bajé a ${actual - 1} °C` : `bajé ${nom(d)} a ${actual - 1} °C` };
    }
    if (/\bsube\b.*\bvolumen\b|\bvolumen\b.*\b(mas alto|arriba)\b/.test(texto)) return { id: 'volume_up', etiqueta: 'subir el volumen', hecho: ya => ya ? 'le subí el volumen' : `subí el volumen de ${nom(d)}` };
    if (/\bbaja\b.*\bvolumen\b|\bvolumen\b.*\b(mas bajo|abajo)\b/.test(texto)) return { id: 'volume_down', etiqueta: 'bajar el volumen', hecho: ya => ya ? 'le bajé el volumen' : `bajé el volumen de ${nom(d)}` };
    if (/\b(silencia|silencialo|silenciala|mutea|quita el sonido)\b/.test(texto)) return { id: 'mute', value: true, etiqueta: 'silenciar', hecho: ya => ya ? `${pron(d)} silencié` : `silencié ${nom(d)}` };
    if (/\b(activa|pon|devuelve) el sonido\b/.test(texto)) return { id: 'mute', value: false, etiqueta: 'activar el sonido', hecho: ya => ya ? 'le activé el sonido' : `activé el sonido de ${nom(d)}` };
    if (/\b(apaga|apagar|apagame|apagalo|apagala)\b/.test(texto)) return apagar(d);
    if (/\b(enciende|prende|encender|prender|enciendeme|prendeme|prendelo|prendela|enciendelo|enciendela)\b/.test(texto))
        return { ...(esTV(d) ? { id: 'power_on' } : { id: 'power', value: 'POWER_ON' }), etiqueta: 'encender', hecho: ya => ya ? `${pron(d)} encendí` : `encendí ${nom(d)}` };
    return null;
}

const apagar = d => ({ ...(esTV(d) ? { id: 'power_off' } : { id: 'power', value: 'POWER_OFF' }), etiqueta: 'apagar', hecho: ya => ya ? `${pron(d)} apagué` : `apagué ${nom(d)}` });

const encender = d => ({ ...(esTV(d) ? { id: 'power_on' } : { id: 'power', value: 'POWER_ON' }), etiqueta: 'encender', hecho: ya => ya ? `${pron(d)} encendí` : `encendí ${nom(d)}` });

// La orden contraria, para «Deshacer». null si no se puede volver atrás.
function contraria(d, o) {
    if (o.id === 'power') return { id: 'power', value: o.value === 'POWER_ON' ? 'POWER_OFF' : 'POWER_ON' };
    if (o.id === 'power_on') return { id: 'power_off' };
    if (o.id === 'power_off') return d.wake_available ? { id: 'power_on' } : null;
    if (o.id === 'volume_up') return { id: 'volume_down' };
    if (o.id === 'volume_down') return { id: 'volume_up' };
    if (o.id === 'mute') return { id: 'mute', value: !o.value };
    const antes = control(d, o.id)?.value;
    return antes != null ? { id: o.id, value: antes } : null;
}

// Si la orden no cambia nada (ya está así), se dice en vez de enviarla.
function yaEsta(d, o) {
    if ((o.id === 'power' && o.value === 'POWER_ON') || o.id === 'power_on') return encendido(d) && `${d.name} ya estaba encendid${esTV(d) ? 'a' : 'o'}`;
    if ((o.id === 'power' && o.value === 'POWER_OFF') || o.id === 'power_off') return apagado(d) && `${d.name} ya estaba apagad${esTV(d) ? 'a' : 'o'}`;
    if (['temperature', 'mode', 'fan'].includes(o.id)) return String(control(d, o.id)?.value) === String(o.value) && `${d.name} ya estaba ${o.id === 'temperature' ? `a ${o.value} °C` : o.id === 'mode' ? `en modo ${NOMBRE_MODO(o.value)}` : `con el ventilador en ${NOMBRE_VEL(o.value)}`}`;
    return false;
}
const disponible = (d, o) => o.id === 'power_on' ? !!d.wake_available : !!control(d, o.id) || (o.id === 'power' && !!control(d, 'power'));

const FOTO_VIGENTE_MS = 60000;   // la última foto de los equipos sirve si es de menos de 60 s
const PLAZO_ORDEN_MS = 8000;     // ninguna orden hace esperar más que esto

export function crearHogar({ fuentes, store, plazoOrdenMs = PLAZO_ORDEN_MS, fotoVigenteMs = FOTO_VIGENTE_MS }) {
    let cache, pendiente, version = 0, turno=0;
    async function equipos() {
        if (!fuentes.devices) return null;
        if (cache && !cache.invalida && Date.now() - cache.ts < fotoVigenteMs) return cache.lista;
        const solicitud = ++version;
        try {
            const lista = unificarTV(await fuentes.devices.entities()).map(d=>{
                if (localTV(d) && d.encendidoReciente) d={...d,online:true,state:'En línea'};
                const alias=store?.getSetting?.('equipos:alias',{})?.[d.id] || [];
                const apodo=alias[0] || ('apodo' in d ? d.apodo : d.alias?.[0]);
                return apodo ? {...d,name:apodo,alias:[d.name,...alias,...(d.alias||[])]} : d;
            });
            if (solicitud === version) cache = { ts: Date.now(), lista };
            return lista;
        } catch { return []; }
    }
    function actualizar() {
        if (pendiente) return pendiente;
        const carga=equipos().finally(()=>{if (pendiente===carga) pendiente=null;});
        return pendiente=carga;
    }
    function elegirEquipo(varios, pregunta) {
        const choices = varios.slice(0, 4).map(d => {
            const verbo = limpiar(pregunta).match(/^(?:casita )?(enciende|prende|apaga) (?:la |el )?(?:tele|television|tv|televisor|aire)(?: por favor)?$/)?.[1];
            return { label:d.name, text:verbo ? `${verbo} ${nom(d)}` : `${pregunta} ${d.name}` };
        });
        const nombres = lista(varios.map(d => d.name));
        const tipo = varios.every(esTV) ? 'televisores' : 'equipos';
        return respuesta(`Hay ${varios.length} equipos que encajan: ${nombres}. ¿Cuál?`, [],
            { choices, resumenVoz:`Tengo ${varios.length} ${tipo}, ${nombres}. Di «${choices[0].text}» para elegir el primero.` });
    }

    // Ejecuta los pasos en orden; se detiene en el primero que falla y cuenta lo que sí se hizo.
    async function ejecutar(pasos) {
        const hechos = [], deshacer = [];
        for (const p of pasos) {
            const c = contraria(p.d, p.o);   // antes de enviar: el estado anterior es el que hay que recordar
            try {
                let timer;
                const SIN_CONFIRMAR = Symbol('sin confirmar');
                const r = await Promise.race([
                    fuentes.devices.act({ entity_id: p.d.id, action: p.o.id, value: p.o.value ?? null, confirmed: true }),
                    new Promise(resolve => { timer = setTimeout(() => resolve(SIN_CONFIRMAR), plazoOrdenMs); timer.unref?.(); }),
                ]).finally(() => clearTimeout(timer));
                if (r === SIN_CONFIRMAR) {
                    if (cache) cache.invalida = true;
                    return { hechos, deshacer, fallo: { p, sinConfirmar: true, error: 'Le mandé la orden a LG; aún no confirma.' } };
                }
                if (r?.ok === false) throw new Error(r.detalle || r.detail || 'El equipo no confirmó la orden.');
                if (p.o.id === 'power_on' && !encendido(r?.device || {})) {
                    p.o = { ...p.o, etiqueta:'enviar señal', hecho:() => 'mandé la señal para encender ' + nom(p.d) };
                }
                hechos.push(p);
                if (p.d.alias?.length) usoEquipo(store,p.d.alias);
                if (c) deshacer.unshift({ entity_id: p.d.id, name: p.d.name, device_action: c.id, value: c.value ?? null });
            } catch (error) {
                return { hechos, deshacer, fallo: { p, error: String(error?.message || error).slice(0, 160) } };
            }
        }
        if (hechos.length) { version++; if (cache) cache.invalida = true; }   // estado viejo, pero los nombres siguen sirviendo para entender()
        return { hechos, deshacer };
    }
    // «encendí Ultron y lo puse en modo frío»: la primera mención de cada equipo lleva su nombre; las siguientes, «lo/la».
    const relato = hechos => {
        // «apagué Ultron y la TV de la sala»: si todo es encender o apagar, un solo verbo.
        const etiqueta = hechos[0]?.o.etiqueta;
        if (hechos.length > 1 && ['encender', 'apagar'].includes(etiqueta) && hechos.every(h => h.o.etiqueta === etiqueta))
            return `${etiqueta === 'apagar' ? 'apagué' : 'encendí'} ${lista(hechos.map(h => nom(h.d)))}`;
        return lista(hechos.map((h, i) => h.o.hecho(hechos.slice(0, i).some(x => x.d.id === h.d.id))));
    };

    return {
        // Para que entender() reconozca equipos por su nombre propio. Usa lo que ya está en memoria (no espera a la red).
        foto:()=>cache?.lista || [],
        nombres: () => (cache?.lista || []).flatMap(d => [d.name, ...(d.alias || [])]).map(limpiar).filter(Boolean),
        // Refresca los nombres cada minuto como mucho, sin hacer esperar a la pregunta.
        precargar: () => { if (fuentes.devices && (!cache || Date.now() - cache.ts >= fotoVigenteMs)) return actualizar(); },

        async equipo_accion({ texto, pregunta, perfil, objetivo, ajuste }) {
            const todos = await equipos();
            if (todos === null) return null;
            if (!todos.length) return respuesta('No pude ver los equipos de la casa ahora mismo. Revisa la conexión en Hogar y vuelve a intentarlo.');
            // «Apaga todo»
            if (/\bapaga(r|me)?\b.*\b(todo|todos|todas)\b/.test(texto)) {
                const prendidos = todos.filter(d => encendido(d) && (control(d, 'power') || control(d, 'power_off')));
                if (!prendidos.length) return respuesta('No había nada encendido.');
                const r = await ejecutar(prendidos.map(d => ({ d, o: apagar(d) })));
                return resultado(r);
            }
            const pasos = [], avisos = [];
            let ultimo = null;
            for (const parte of partes(texto)) {
                const b = objetivo ? {equipo:todos.find(d=>d.id===objetivo)} : buscarEquipo(parte, todos);
                if (b.varios) return elegirEquipo(b.varios, pregunta.replace(/[?.!]+$/, ''));
                const d = b.equipo || ultimo;
                if (!d) continue;
                const hdmi = parte.match(/\b(?:hdmi|entrada)\s*([1-9]\d?)\b/) ||
                    (/\bhdmi\b/.test(parte) && String(store.getSetting('tv:entrada:'+d.id,'HDMI_2')).match(/^HDMI_([1-9]\d?)$/));
                const app = /\bvolumen\b/.test(parte) ? null : parte.match(/^(?:abre|pon|inicia) (?:la app (?:de )?)?(.+?)(?: en .+)?$/)?.[1];
                if (esTV(d) && (hdmi || (app && !/^(el )?sonido$/.test(app)))) {
                    if (d.online === false && fuentes.devices.tvStatus) {
                        const real=await fuentes.devices.tvStatus(d.id).catch(()=>null);
                        if (real?.online || real?.encendidoReciente) d.online=true;
                    }
                    if (d.online === false) return respuesta(`Enciende primero ${d.name}.`);
                    if (hdmi) {
                        const entrada = 'HDMI ' + hdmi[1];
                        if (store.getSetting('tv:entrada:'+d.id,null)==null) store.setSetting('tv:entrada:'+d.id,'HDMI_2');
                        pasos.push({ d, o: { id:'switch_input', value:'HDMI_' + hdmi[1], etiqueta:'cambiar a ' + entrada, hecho:() => `puse ${entrada} en ${d.name}` } });
                    } else {
                        const clave = n => limpiar(n).replace(/plus|\+|\s/g, '');
                        const apps = await fuentes.devices.apps?.(d.id).catch(() => null);
                        if (!apps && !fuentes.devices.apps && app==='spotify' && localTV(d)) {
                            pasos.push({d,o:{id:'launch',value:'spotify',etiqueta:'abrir Spotify',hecho:()=>'abrí Spotify en '+d.name}});
                            continue;
                        }
                        if (!apps) return respuesta(`No pude consultar las aplicaciones de ${d.name}.`);
                        const elegida = apps.find(a => clave(a.name) === clave(app) || app==='spotify' && /^spotify\b/i.test(a.name));
                        if (!elegida) return respuesta(`No encontré esa aplicación en ${d.name}.`);
                        pasos.push({ d, o: { id:'launch', value:elegida.id, etiqueta:'abrir ' + elegida.name, hecho:() => `abrí ${elegida.name} en ${d.name}` } });
                    }
                    continue;
                }
                const o = ajuste ? {...ajuste,etiqueta:'ajustar '+d.name,hecho:()=> 'ajusté '+d.name} : orden(parte, d);
                if (ajuste) {
                    const a=control(d,o.id);
                    if (!a || (a.options?.length && !a.options.includes(o.value)) || (typeof o.value==='number' && !(o.value>=a.min && o.value<=a.max))) return respuesta('Ese ajuste ya no está disponible.');
                }
                if (!o) continue;
                ultimo = d;
                if (o.error) { avisos.push(o.error); continue; }
                const rango=control(d,o.id);
                if (typeof o.value==='number' && ((rango?.min!=null && o.value<rango.min) || (rango?.max!=null && o.value>rango.max))) {
                    avisos.push('Ese valor está fuera del rango de '+d.name); continue;
                }
                const ya = yaEsta(d, o);
                if (ya) { avisos.push(ya); continue; }
                if (!disponible(d, o)) { avisos.push(sinControl(d, o)); continue; }
                pasos.push({ d, o });
            }
            // Si la primera mención no nombró equipo y no hubo ninguno, se explica qué hay.
            if (!pasos.length && !avisos.length) {
                const b = buscarEquipo(texto, todos);
                if (b.faltaTipo) return respuesta('No tengo ese tipo de equipo conectado a Casita.');
                if (!b.equipo) return respuesta(`No sé a qué equipo te refieres. Los que tengo son ${lista([...todos.map(d => d.name), ...await fuentes.nombresEcho?.(perfil).catch(()=>[]) || []])}.`);
                const d = b.equipo;
                if (/ventilador/.test(texto)) return respuesta('¿A qué velocidad? '+velocidades(control(d,'fan')?.options||[]));
                return respuesta(turno++%2 ? '¿Qué ajuste quieres para '+d.name+'?' : '¿Qué hacemos con '+d.name+'?');
            }
            if (!pasos.length) return respuesta(frases(...avisos));
            const ejecucion = await ejecutar(pasos);
            const r = resultado(ejecucion, avisos);
            const ultimoPaso = ejecucion.hechos.at(-1);
            if (!ultimoPaso) return r;
            const { d, o } = ultimoPaso;
            Object.defineProperty(r,'ultimoEquipo',{value:{id:d.id,nombre:d.name,tipo:d.type,atributo:o.id}});
            if (['switch_input','launch'].includes(o.id)) {
                const entradas = d.inputs || await fuentes.devices.inputs?.(d.id).catch(() => null);
                r.controles = (entradas || ['HDMI_1','HDMI_2','HDMI_3','HDMI_4'])
                    .map(e => e.id || e).filter(id => /^HDMI_[1-9]\d?$/.test(id) && id !== o.value)
                    .map(id => ({ tipo:'entrada', label:id.replace('_',' '), text:'Pon ' + id.replace('_',' ') + ' en ' + d.name }));
            } else if (d.type === 'DEVICE_AIR_CONDITIONER') {
                r.controles = ['subir','bajar'].flatMap(tipo => {
                    const verbo = tipo === 'subir' ? 'Sube' : 'Baja';
                    return [['temperature','la temperatura'],['fan','el ventilador']].filter(([id]) => control(d,id))
                        .map(([,nombre]) => ({ tipo, label:verbo + ' ' + nombre, text:verbo + ' ' + nombre + ' de ' + d.name }));
                });
            }
            return r;
        },

        // Escenas: «ya llegué» enciende el aire y la TV; «me voy a dormir» apaga la TV y deja el aire; «me voy» apaga todo.
        async escena({ texto }) {
            const todos = await equipos();
            if (todos === null) return null;
            if (!todos.length) return respuesta('No pude ver los equipos de la casa ahora mismo.');
            const cual = /llegu|estoy en casa|estamos en casa/.test(texto) ? 'llegue' : /dormir|buenas noches/.test(texto) ? 'dormir' : 'salir';
            const pasos = [];
            for (const d of todos) {
                if (cual === 'llegue' && !encendido(d) && (esTV(d) ? d.wake_available : control(d, 'power'))) pasos.push({ d, o: encender(d) });
                if (cual === 'dormir' && esTV(d) && encendido(d)) pasos.push({ d, o: apagar(d) });
                if (cual === 'salir' && encendido(d) && (control(d, 'power') || control(d, 'power_off'))) pasos.push({ d, o: apagar(d) });
            }
            const aire = todos.find(d => d.type === 'DEVICE_AIR_CONDITIONER');
            const nota = cual === 'dormir' && aire && encendido(aire) ? `${aire.name} se queda encendido.` : '';
            if (!pasos.length) return respuesta(frases({ llegue: 'Todo ya estaba encendido.', dormir: 'La TV ya estaba apagada.', salir: 'No había nada encendido.' }[cual], nota));
            const r = resultado(await ejecutar(pasos), nota ? [nota] : []);
            return { ...r, answer: ({ llegue: 'Bienvenido a casa. ', dormir: 'Que descanses. ', salir: '' }[cual]) + r.answer };
        },

        async equipo_estado({ texto, soloMencion }) {
            let lectura;
            for (let intento=0;intento<2;intento++) {
                let timer;
                lectura=await Promise.race([intento ? equipos() : actualizar(),
                    new Promise(resolve=>{timer=setTimeout(()=>resolve([]),2500);})
                ]).finally(()=>clearTimeout(timer));
                if (lectura===null || lectura.length || (cache?.lista.length && !cache.invalida)) break;
                if (pendiente) pendiente=null;
                if (cache && !cache.lista.length) cache.invalida=true;
            }
            const anterior = !lectura?.length && cache?.lista.length && !cache.invalida;
            const todos = anterior ? cache.lista : lectura;
            const minutos = anterior && Math.floor((Date.now() - cache.ts) / 60000);
            const aviso = anterior ? 'Según lo último que vi hace ' + (minutos ? minutos + ' min' : 'menos de un minuto') + ', ' : '';
            const informar = (frase, ...args) => {
                const r=respuesta(aviso + frase,...args);
                if (b.equipo) Object.defineProperty(r,'ultimoEquipo',{value:{id:b.equipo.id,nombre:b.equipo.name,tipo:b.equipo.type}});
                return r;
            };
            if (todos === null) return null;
            if (!todos.length) return respuesta('No pude ver los equipos de la casa ahora mismo.');
            const b = buscarEquipo(texto, todos);
            if (soloMencion && b.ninguno) return null;
            if (b.equipo && texto.includes('modos de ventilador'))
                return informar('Velocidades de '+b.equipo.name+' disponibles en ThinQ. '+velocidades(control(b.equipo,'fan')?.options||[])+'.');
            if (b.equipo?.type==='DEVICE_AIR_CONDITIONER' && /sabes que es|reconoces/.test(texto))
                return informar(b.equipo.name+' es tu aire acondicionado LG. Ahora está '+b.equipo.state.toLowerCase()+'.');
            const detalle = d => {
                const meta = control(d, 'temperature')?.value, m = control(d, 'mode')?.value, f = control(d, 'fan')?.value;
                const ambiente = (d.readings || []).find(r => /^temperatura( actual)?$/i.test(r.label))?.value;
                return [meta != null && `puesto a ${meta} °C`, m && `en modo ${NOMBRE_MODO(m)}`, f && `con el ventilador en ${NOMBRE_VEL(f)}`, ambiente && `con ${ambiente} en el cuarto`].filter(Boolean);
            };
            if (b.equipo) {
                let d=b.equipo;
                if (localTV(d) && fuentes.devices.tvStatus && !anterior) {
                    let reloj;
                    try {
                        const real=await Promise.race([fuentes.devices.tvStatus(d.id),new Promise(resolve=>{reloj=setTimeout(resolve,1800);})]);
                        if (real) d={...d,online:real.online||real.encendidoReciente,state:real.online||real.encendidoReciente?'En línea':real.state};
                    } catch { /* Conserva la última lectura de Hogar. */ }
                    finally { clearTimeout(reloj); }
                }
                const det = detalle(d), a = esTV(d) ? 'a' : 'o';
                const verbo = anterior ? 'estaba' : 'está';
                const estado = encendido(d) ? `${verbo} encendid${a}` : apagado(d) ? `${verbo} apagad${a}` : d.online === false ? (anterior ? 'no respondía' : 'no responde ahora mismo') : `${verbo} «${d.state}»`;
                const deteccion=texto.startsWith('detectas') ? (encendido(d)?'Sí, está conectada. ':'No confirmo la conexión. ') : '';
                return informar(deteccion+frases(`${d.name} ${estado}${det.length && encendido(d) ? ', ' + lista(det) : ''}`), [`Estado: ${d.state}`],
                    encendido(d) ? { choices: [{ label: esTV(d) ? 'Apagarla' : 'Apagarlo', text: `Apaga ${d.name}`, primary: true }] }
                        : apagado(d) && (control(d, 'power') || d.wake_available) ? { choices: [{ label: esTV(d) ? 'Encenderla' : 'Encenderlo', text: `Enciende ${d.name}`, primary: true }] } : {});
            }
            const grupo=b.varios || (b.faltaTipo ? [] : todos);
            const prendidos = grupo.filter(encendido);
            if (!prendidos.length) return informar(anterior ? 'no había ningún equipo encendido.' : 'No hay ningún equipo encendido ahora mismo.', grupo.map(d => `${d.name}: ${d.state}`));
            return informar(`${prendidos.length === 1 ? (anterior ? 'estaba encendido' : 'Está encendido') : (anterior ? 'estaban encendidos' : 'Están encendidos')} ${lista(prendidos.map(d => d.name))}.`, grupo.map(d => `${d.name}: ${d.state}`),
                { choices: [...prendidos.slice(0, 3).map(d => ({ label: `Apagar ${d.name}`, text: `Apaga ${d.name}` })), !b.varios && prendidos.length > 1 && { label: 'Apagar todo', text: 'Apaga todo', primary: true }].filter(Boolean) });
        },
    };

    function resultado({ hechos, deshacer, fallo }, avisos = []) {
        const partesTexto = [];
        if (hechos.length) partesTexto.push(hechos[0].o.id === 'power_on'
            ? relato(hechos).replace(/^mandé/, 'Mandé') : `Listo: ${relato(hechos)}`);
        if (fallo?.sinConfirmar) partesTexto.push(fallo.error);
        else if (fallo) partesTexto.push(`${hechos.length ? 'Pero no' : 'No'} pude ${fallo.p.o.etiqueta}${/^(encender|apagar|silenciar)$/.test(fallo.p.o.etiqueta) ? ' ' : ' en '}${fallo.p.d.name}: ${fallo.error}`);
        partesTexto.push(...avisos);
        const extra = hechos.length && deshacer.length
            ? { action: { type: 'devices_undo', done: true, doneLabel: 'Hecho', label: 'Deshacer', summary: relato(hechos), steps: deshacer } } : {};
        return respuesta(frases(...partesTexto), hechos.map(h => `${h.d.name}: ${h.o.etiqueta}`), { ...extra, hecho: hechos.length > 0 });
    }
}
