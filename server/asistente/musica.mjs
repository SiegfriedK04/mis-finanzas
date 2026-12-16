import { crearDialogo } from './dialogo.mjs';
import { normalizar } from './normalizar.mjs';
// Música y controles del motor propio.
import { lista, limpiar } from './texto.mjs';
import { ordenar, limitar, TiempoMusica } from '../plazo-musica.mjs';

function opcionCorta(c) {
    if (!c.label || c.label.length <= 60) return c;
    return { ...c, label:c.label.slice(0,59).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + '…' };
}

const respuesta = (answer, evidence = [], extra = {}) => ({ answer, evidence, recommendations: [], caveat: null, ...extra,
    ...(extra.choices && { choices:extra.choices.map(opcionCorta) }) });
function controles(pausa = false) {
    return [
        pausa ? { tipo:'seguir', label:'Seguir', text:'Sigue la música' } : { tipo:'pausa', label:'Pausar', text:'Pausa la música' },
        { tipo:'siguiente', label:'Siguiente', text:'Siguiente canción' },
        { tipo:'anterior', label:'Anterior', text:'Canción anterior' },
    ];
}

const musicControls = [
    [/^(?:pausa(?:la|lo)?|pon pausa|deten(?:la|lo)?|para la musica)$/, 'pause', 'Música en pausa.'],
    [/^(?:continua|sigue|reanuda|dale play)$/, 'play', 'Listo, sigue la música.'],
    [/^(?:salta esta|pasa la cancion)$/, 'next', 'Pasé a la siguiente canción.'],
    [/^repite (?:esta|la) cancion$/, 'repeat', 'Repetiré esta canción.'],
    [/^pon aleatorio$/, 'shuffle', 'Activé el modo aleatorio.'],
    [/^(?:pausa|deten|para) (?:la )?(?:musica|cancion|reproduccion|spotify)$/, 'pause', 'Música en pausa.'],
    [/^(?:sigue|continua|reanuda|reproduce|ponme|pon) (?:con )?(?:la )?(?:musica|reproduccion|spotify)$/, 'play', 'Listo, sigue la música.'],
    [/^(?:(?:pasa a|ponme|pon|salta a) )?(?:la )?(?:siguiente(?: cancion)?|cancion siguiente)$/, 'next', 'Listo, pasé a la siguiente canción.'],
    [/^(?:(?:vuelve a|ponme|pon|pasa a) )?(?:la )?(?:anterior(?: cancion)?|cancion anterior)$/, 'previous', 'Listo, volví a la canción anterior.'],
];
const coincide=(a,b)=>limpiar(a).replace('echo dot','echo')===limpiar(b).replace('echo dot','echo');
function echoPerfil(lista,perfil,obtener) {
    if (lista.length===1) return lista[0];
    const p=perfiles(obtener).find(p=>p.id===perfil);
    const propias=lista.filter(d=>p && [p.name,...p.alias].some(n=>limpiar(d.name).endsWith(' de '+limpiar(n))));
    return propias.length===1 ? propias[0] : null;
}
const ECHO = /\b(echo|alexa|amazon)\b/i;
export function controlMusical(frase) {
    const t = limpiar(normalizar(frase).texto).replace(/^(?:(?:ok |oye |dime |por favor |casita )+)/, '').replace(/ (por favor|porfa|casita)$/, '');
    if (t==='pon musica') return null;
    const nombrada=t.match(/^(sube|baja) el volumen de (?:la )?(echo(?: dot)? de .+)$/);
    if (nombrada) return {eco:true,accion:'volume',destino:nombrada[2],delta:nombrada[1]==='sube'?10:-10,texto:t};
    const ecoVol = t.match(/^(sube|baja|pon|ajusta)?\s*(?:(?:el )?volumen (?:de |en |a )?)?(?:la |el )?(?:echo(?: dot)?|alexa|eco)(?: (?:a|al) (\d{1,3}) ?(%)?)?(?: en dispositivo (.+))?$/);
    if (ecoVol && (ecoVol[2] || ['sube','baja'].includes(ecoVol[1]))) {
        const n = Number(ecoVol[2]);
        return { eco:true, accion:'volume', destino:ecoVol[4], nivel:ecoVol[2] && (n <= 10 && !ecoVol[3] ? n*10 : n),
            delta:ecoVol[1] === 'sube' ? 10 : -10, texto:t };
    }
    const texto = t.replace(/ (?:(?:en|a) )?(?:la )?(?:echo|alexa)$/, '');
    const eco = texto !== t;
    const regla = musicControls.find(([re]) => re.test(texto));
    if (regla) return { eco, accion:regla[1], mensaje:regla[2], texto };
    const v = texto.match(/^(?:(sube|baja|pon|ajusta) )?(?:el )?volumen(?: (?:a|al) (\d{1,3}) ?%?)?$/);
    if (v && (v[2] || ['sube','baja'].includes(v[1]))) return { eco, accion:'volume', nivel:v[2] && Number(v[2]), delta:v[1] === 'sube' ? 10 : -10, texto };
}

async function controlar({ spotify, alexa, obtener }, { perfil, texto }) {
    if (!perfil) return respuesta('Abre tu perfil para controlar la música.');
    const { eco, accion, mensaje, nivel, delta, destino, texto:orden } = controlMusical(texto);
    if (nivel > 100) return respuesta('Elige un volumen de 0 a 100.');
    const args = accion === 'repeat' ? ['track'] : accion === 'shuffle' ? [true] : [];
    const listo = n => respuesta(mensaje || 'Volumen al ' + n + ' %.', [], { hecho:true, controles:controles(accion === 'pause') });
    const ajustar = actual => nivel ?? (Number.isInteger(actual) ? Math.max(0, Math.min(100, actual + delta)) : null);
    let motivo = 'Conecta Spotify para controlar la música.', pista;
    if (spotify?.[accion] && !(eco && accion === 'volume' && alexa?.volume)) {
        try {
            if (eco || (accion === 'volume' && nivel == null)) pista = await limitar('Spotify', () => spotify.nowPlaying?.(perfil));
            if (!eco || (ECHO.test(pista?.device?.name) && (!destino || coincide(destino,pista.device.name)))) {
                if (accion === 'volume') {
                    const n = ajustar(pista?.device?.volume);
                    if (n == null) throw Error('volumen');
                    args.push(n);
                }
                await ordenar('Spotify', () => spotify[accion](perfil,...args));
                return listo(args[0]);
            }
            motivo = 'Spotify no tiene una Echo activa.';
        } catch (e) {
            if (e instanceof TiempoMusica && !(accion==='volume' && alexa?.volume)) return respuesta(e.message);
            motivo = e.httpStatus === 403 ? 'Spotify rechazó la orden en ese aparato.'
                : e.httpStatus === 429 ? 'Spotify limitó las peticiones temporalmente.'
                : /red|network|fetch failed/i.test(e.message) ? 'No pude comunicarme con Spotify. Revisa la red.'
                : /conecta|configura/i.test(e.message) ? 'Conecta Spotify para controlar la música.'
                : /activa spotify|404|activo/i.test(e.message) ? 'No hay aparato activo en Spotify.'
                : /premium/i.test(e.message) ? 'Spotify requiere Premium para este control.'
                : e.message === 'volumen' ? 'No pude leer el volumen de Spotify.' : 'Spotify rechazó la orden.';
        }
    }
    if (!alexa?.devices) return respuesta(motivo);
    try {
        const disponibles = (await limitar('Alexa', () => alexa.devices())).filter(d => d.serial && d.online !== false);
        if (!disponibles.length && eco && accion==='volume' && alexa.volume && spotify?.volume) return controlar({spotify},{perfil,texto});
        if (!disponibles.length) return respuesta(motivo + ' La Echo está sin conexión.');
        if (!eco && !pista) pista = await limitar('Spotify', () => spotify?.nowPlaying?.(perfil).catch(() => null));
        const nombre = limpiar(pista?.device?.name);
        const propia=eco && accion==='volume' && !destino && obtener && echoPerfil(disponibles,perfil,obtener);
        if (eco && accion === 'volume' && !destino && !propia && disponibles.length > 1)
            return respuesta('¿En qué Echo ajusto el volumen?', [], { choices:disponibles.map(e =>
                ({ label:e.name, text:orden + ' en dispositivo ' + e.name })) });
        let d = propia || (destino ? disponibles.find(e=>coincide(destino,e.name)) : disponibles.find(e => nombre && limpiar(e.name) === nombre));
        if (destino && !d && accion==='volume' && alexa.volume && spotify?.volume) return controlar({spotify},{perfil,texto});
        if (destino && !d) return respuesta('Esa Echo ya no está disponible.');
        if (!d && disponibles.length === 1 && (eco || ECHO.test(nombre))) d = disponibles[0];
        if (!d) {
            const sonando = [];
            for (const e of disponibles) {
                const estado = await limitar('Alexa', () => alexa.nowPlaying?.(e.serial));
                if (estado?.state === 'PLAYING' || (accion === 'play' && estado?.state === 'PAUSED')) sonando.push(e);
            }
            if (sonando.length !== 1) return respuesta(motivo + (sonando.length ? ' Hay varias Echo activas.' : ' No detecté una Echo activa.'));
            d = sonando[0];
        }
        if (accion === 'volume') {
            const n = nivel ?? ajustar((await limitar('Alexa', () => alexa.nowPlaying?.(d.serial)))?.volume);
            if (n == null || !alexa.volume) {
                if (alexa.volume && spotify?.volume) return controlar({spotify},{perfil,texto});
                return respuesta('No pude leer el volumen de la Echo. Revisa que esté activa en Alexa.');
            }
            await ordenar('Alexa', () => alexa.volume(d.serial,n));
            return listo(n);
        }
        if (alexa.command && !args.length) {
            try { await ordenar('Alexa', () => alexa.command(d.serial,accion)); }
            catch (e) {
                if (e instanceof TiempoMusica || accion !== 'pause' || !alexa.textCommand) throw e;
                await ordenar('Alexa', () => alexa.textCommand(d.serial,'pausa'));
            }
        } else await ordenar('Alexa', () => alexa.textCommand(d.serial,orden));
        return listo();
    } catch (e) { return respuesta(e instanceof TiempoMusica ? e.message : motivo + ' La Echo no respondió a la orden.'); }
}
const CLASES = [
    { re: /\b(tv|tele|television|televisor|pantalla)\b/, es: d => /tv/i.test(d.type) || /\b(tv|tele|television|webos)\b/.test(limpiar(d.name)) },
    { re: /\b(echo|eco|alexa|bocina|parlante)\b/, es: d => d.echo || ECHO.test(d.name) },
    { re: /\b(telefono|celular|iphone|movil)\b/, es: d => /smartphone/i.test(d.type) },
    { re: /\b(computadora|laptop|pc|compu)\b/, es: d => /computer/i.test(d.type) },
];

// «reproduce la canción Crushed de Freya Skye en la Echo» → { cancion: 'Crushed', artista: 'Freya Skye', destino: 'la echo' }
export function pedidoMusical(original, pistas = [], ecos = []) {
    const t = normalizar(String(original || "").replace(/^no me gusta ninguna(?: de esas canciones)?[.,! ]+(?=pon|reproduce)/i,'')).texto.normalize('NFC').replace(/^[¿¡\s]+|[.!?\s]+$/g, '').replace(/^(?:(?:ok|oye|casita|por favor)[, ]+)*/i, '');
    const m = t.match(/^(?:reproduce|reproducir|reproduceme|toca|tocame|pongo|pon|ponme|quiero escuchar|quiero oir|escuchemos)\s+(.+)$/i);
    const sinVerbo = /^(?:(?:con )?una canci[oó]n|algo|m[uú]sica|otra) de .+/i.test(t) || /^(?:la )?canci[oó]n\s+\S/i.test(t)
        || (/\s+en (?:la |mi )?echo\b/i.test(t) && !/^[¿]|[?]$/u.test(String(original).trim())
            && !/^(?:que|qué|como|cómo|sube|baja|pausa|para|apaga|enciende|ponla|ponlo|dime|hay|está|esta|suena|volumen)\b/i.test(t));
    if (!m && !sinVerbo) return null;
    let resto = (m?.[1] || t).replace(/,?\s+por favor$/i, '');
    // Aísla el título citado también de «luego», «en» y de los cortes de artista.
    const cita = resto.match(/^((?:(?:la |una |el )?(?:canci[oó]n|tema|rola) )?)[«“"'](.+?)[»”"'](?= |$)/i);
    if (cita) resto=cita[1]+'__titulo__'+resto.slice(cita[0].length);
    const partes = resto.split(/,?\s+(?:y\s+)?(?:luego|despu[eé]s)[, ]+(?:de eso[, ]+)?/i);
    resto = partes.shift();
    const siguientes = partes.map(p => pedidoMusical(/^(reproduce|ponme|pon|toca) /i.test(p) ? p : 'Reproduce ' + p, pistas, ecos));
    if (siguientes.some(p => !p)) return null;
    const excluir = resto.match(/,?\s+no en (?:el |la )?(?:dispositivo )?(.+)$/i);
    if (excluir) resto = resto.slice(0, excluir.index);
    const porArtista = /^(?:(?:(?:con )?(?:una )?canci[oó]n|algo|m[uú]sica|otra) de |a (?=.+))/i.exec(resto);
    const tieneMarca = porArtista || /^(?:la |una |el )?(canci[oó]n|tema|rola)\b/i.test(resto);
    if (!tieneMarca && /^pongo /i.test(t)) return null;
    if ((!tieneMarca || /^a /i.test(resto)) && /^(pon|ponme)\s/i.test(t) && /\b(modo|grados|compras|super|lista|tarea|alarma|recordatorio|presupuesto|gasto|luces|luz|temperatura|clima|ac)\b| (?:a|en) \d+$/i.test(resto)) return null;
    if (!tieneMarca && /^(?:el |la )?(aire|tele|tv|televisor|ventilador|volumen|alarma|recordatorio|musica|música|spotify|lista|playlist)\b/i.test(resto)) return null;
    resto = porArtista ? resto.slice(porArtista[0].length) : resto.replace(/^(?:la |una |el )?(?:canci[oó]n|tema|rola)\s+(?:de\s+)?/i, '');
    let destino = null;
    const en = resto.match(/\s+en\s+((?:la |el |mi )?(?:echo|eco|ecuador$|alexa|bocina|parlante|tv|tele(?:visor|visi[oó]n)?|pantalla|celular|tel[eé]fono|iphone|m[oó]vil|pc|compu(?:tadora)?|laptop)\b[^,]*)$/i);
    if (en) { destino = en[1].trim().replace(/^(?:ecuador|eco)\b/i, 'Echo'); resto = resto.slice(0, en.index); }
    if (!en && !cita) {
        const lugar = resto.match(/^(.+) en (?:la |el )?(.+)$/i);
        const eco = lugar && aproximar(lugar[2],ecos,n=>[n]);
        if (eco) { destino=eco; resto=lugar[1]; }
    }
    if (porArtista && resto.trim()) return { porArtista:true, cancion:resto.trim().slice(0,80),
        destino:destino || siguientes.at(-1)?.destino || null, siguientes, excluir:excluir?.[1] };
    const originalCompleto = resto.slice(0, 180);
    let artista = null;
    const de = resto.match(/^(.+?)\s+(?:de|por)\s+(.+)$/i);
    if (de) { resto = de[1]; artista = de[2].trim(); }
    const cancion = cita ? cita[2] : resto.replace(/^[«“"']|[»”"']$/g, '').trim();
    const pedido = cancion.length >= 2 ? { cancion: cancion.slice(0, 100), artista: artista?.slice(0, 80) || null, destino:destino || siguientes.at(-1)?.destino || null,
        ...(excluir && { excluir:excluir[1] }), ...(siguientes.length && { siguientes }) } : null;
    if (pedido && artista && !cita) {
        const cortes = [{ cancion:originalCompleto, artista:null }];
        for (const m of originalCompleto.matchAll(/\s+(?:de|por)\s+/gi))
            cortes.push({ cancion:originalCompleto.slice(0,m.index), artista:originalCompleto.slice(m.index+m[0].length) });
        pedido.cortes = cortes;
    }
    if (pedido && pistas.length && !cita) {
        const corte = resolverCortes(pedido.cortes || [pedido], pistas);
        if (corte) {
            Object.assign(pedido,corte);
            if (pedido.cortes) pedido.cortes.unshift(corte);
        }
    }
    return pedido;
}

// Una mención de «cola» en la lista de compras no es una orden musical.
export function pedidoCola(texto) {
    const despues = texto.match(/^pon(?:me)? (.+) despues$/);
    const luego=texto.match(/^(?:luego|despues) de (?:esta|esa)(?: cancion)? (?:(?:pon(?:me)?|reproduce) )?(.+)$/) || texto.match(/^reproduce luego (.+)$/);
    if (luego) {
        const artista=luego[1].match(/^una (?:cancion )?de (.+)$/);
        return {termino:artista?.[1] || luego[1].replace(/^la cancion (?:de )?/,''),limite:1,exacta:!artista,porArtista:!!artista};
    }
    if (despues) return { termino:despues[1], limite:1, exacta:true };
    const varias = texto.match(/^(?:haz|crea|arma) (?:una |la )?cola con (?:canciones de )?(.+)$/);
    const cantidad = texto.match(/^pon(?:me)? (\d+) canciones de (.+)$/);
    const una = texto.match(/^(?:agrega|anade|mete|pon) (.+) (?:a|en) (?:la )?cola$/);
    if (cantidad) return { termino:cantidad[2], limite:Number(cantidad[1]) };
    if (varias) return { termino:varias[1], limite:10 };
    if (una) return { termino:una[1], limite:1, exacta:true };
    if (/^(ponla|agregala) (en|a) (la )?cola$/.test(texto)) return { anterior:true };
    return null;
}

import { recordarPistas, aproximar, distancia, resolverCortes, catalogo, perfiles, usoEquipo } from './entidades.mjs';

// La popularidad desempata, nunca sustituye una coincidencia de título o artista.
export function ordenarPistas(tracks, pedido) {
    const comparar = (a,b) => Number(b.segura)-Number(a.segura) || b.puntos-a.puntos;
    const cortes = pedido.cortes || [pedido];
    return tracks.map(pista => cortes.map(corte => puntuar(pista,corte)).sort(comparar)[0]).sort(comparar);
}

function calidad(p) {
    const datos=limpiar([p.title,...(p.artists||[]),p.album].join(' '));
    const version=/\b(covers?|karaoke|tribute|instrumental|version|in the style of|originally performed|lullaby|piano|8 ?bit|made famous)\b/.test(datos);
    return (p.popularity||0)/5 - (version ? 120 : 0);
}

function puntuar(pista, pedido) {
    const titulo = limpiar(pedido.cancion), artista = limpiar(pedido.artista);
    const palabras = titulo.split(' ');
    const nombre = limpiar(pista.title);
    const aciertos = palabras.filter(p => nombre.split(' ').includes(p)).length;
    const exacta = nombre === titulo;
    const coincide = !artista || pista.artists?.some(n => limpiar(n) === artista);
    const completa = aciertos === palabras.length;
    const dt = distancia(titulo, nombre);
    const da = coincide ? 0 : Math.min(...(pista.artists || []).map(n => distancia(artista, limpiar(n))));
    const cercana = dt <= (titulo.length >= 5 && artista ? 2 : titulo.length >= 5 ? 1 : 0)
        && da <= (artista.length >= 5 ? 1 : 0);
    const puntos = cercana ? 160 - 12*dt - 6*da + (exacta && coincide ? (pista.popularity || 0)/10 : 0) : (exacta ? 100 : completa ? 60 : 25*aciertos/palabras.length)
        + (coincide ? 50 : 0) + (pista.popularity || 0)/10;
    return { pista, puntos:puntos+calidad(pista), segura:cercana || coincide && (exacta || (completa && palabras.length > 1 && nombre.startsWith(titulo + ' '))) };
}

export function crearMusica({ fuentes, store, now = Date.now }) {
    const obtener=(k,d)=>store?.getSetting(k,d) ?? d;
    const dialogo=fuentes.dialogo || crearDialogo(now);
    const confirmaciones=new Map();

    const pendiente=perfil=>{
        const p=dialogo.leer(perfil).pendiente;
        return p?.tema==='musica' ? p : null;
    };
    const preguntar=(perfil,p)=>dialogo.preguntar(perfil,{tema:'musica',dato:p.opciones?'pista':p.reintentar?'reintento':'aparato',...p});

    async function destinos(perfil) {
        const {spotify,alexa} = fuentes;
        const [vistos,echos] = await Promise.all([
            spotify?.devices ? limitar('Spotify', () => spotify.devices(perfil)).catch(() => []) : [],
            alexa?.devices
                ? limitar('Alexa', () => alexa.devices().catch(() => [])) : [],
        ]);
        const aparatos = vistos.filter(d => d.id).map(({id,name,type,active}) => ({id,name,type,active:!!active,via:'spotify'}));
        for (const e of echos) {
            if (e.online === false || !e.serial) continue;
            const visto = aparatos.find(d => !d.serial && limpiar(d.name) === limpiar(e.name));
            if (visto) { visto.echo = true; visto.serial = e.serial; }
            else aparatos.push({serial:e.serial, name:e.name, type:'Speaker', echo:true, via:'alexa'});
        }
        dialogo.anotar(perfil,{echos:aparatos.filter(d=>d.echo||ECHO.test(d.name)).map(d=>d.name),echosHasta:now()+60000});
        return aparatos;
    }

    function elegir(destino, lista_, perfil) {
        if (!destino) return null;
        const t = limpiar(destino).replace(/^(la|el|mi)\s+/, '').replace(/^(eco|ecuador)\b/, 'echo');
        if (t==='echo dot') {
            const ecos=lista_.filter(CLASES[1].es);
            const propia=echoPerfil(ecos,perfil,obtener);
            return propia?[propia]:ecos;
        }
        if (/^(echo|alexa|eco)$/.test(t)) return lista_.filter(CLASES[1].es);
        const exactas = lista_.filter(d => limpiar(d.name) === t);
        if (exactas.length) return exactas;
        const alias = lista_.filter(d => CLASES[1].es(d) && limpiar(d.name).replace(/^echo dot de /,'echo de ') === t);
        if (alias.length) return alias;
        const propietario = t.match(/^(?:echo|alexa)(?: dot)? de (.+)$/);
        const persona = propietario && aproximar(propietario[1],perfiles(obtener));
        const nombre = persona ? 'echo de '+limpiar(persona.name) : t;
        const parecido = aproximar(nombre,lista_,d=>[d.name,limpiar(d.name).replace(/^echo dot de /,'echo de ')]);
        if (parecido) return [parecido];
        if (propietario) return [];
        const porNombre = lista_.filter(d => limpiar(d.name).includes(t) || t.includes(limpiar(d.name)));
        if (porNombre.length) return porNombre;
        const clase = CLASES.find(c => c.re.test(t));
        return clase ? lista_.filter(clase.es) : [];
    }

    async function poner(perfil, pista, d) {
        let demorada=false;
        try {
            if (d.via === 'alexa') await ordenar('Alexa', () => fuentes.alexa.playMusic(d.serial, `${pista.title}${pista.artists?.[0] ? ' de ' + pista.artists[0] : ''}`));
            else await ordenar('Spotify', () => fuentes.spotify.playPlaylist(perfil, pista.uri, d.id));
        } catch (e) {
            if (d.via==='spotify' && d.serial && fuentes.alexa?.playMusic)
                return poner(perfil,pista,{...d,via:'alexa'});
            if (!(e instanceof TiempoMusica)) throw e;
            demorada=true;
        }
        recordar(perfil,pista,d);
        const solicitud=Symbol();
        confirmaciones.set(perfil,solicitud);
        if (CLASES[1].es(d)) {
            dialogo.anotar(perfil,{ultimaEcho:d.serial || d.id});
            usoEquipo(store,[d.name]);
        }
        const quien = pista.artists?.length ? ` de ${lista(pista.artists.slice(0, 2))}` : '';
        async function comprobarEcho() {
            const actual=await limitar('Alexa',()=>fuentes.alexa.nowPlaying?.(d.serial,5),5);
            return actual?.state==='PLAYING' && limpiar(actual.title)===limpiar(pista.title)
                && (!actual.artist || !pista.artists?.length || pista.artists.some(a=>limpiar(actual.artist).includes(limpiar(a))));
        }
        async function comprobar() {
            try {
                if (d.via==='alexa') return await comprobarEcho();
                const actual = await limitar('Spotify', () => fuentes.spotify.nowPlaying?.(perfil, undefined, true),5).catch(()=>null);
                if (!actual && d.serial && fuentes.alexa?.nowPlaying) return await comprobarEcho();
                return actual?.playing && (actual.device?.id ? actual.device.id === d.id : actual.device?.name === d.name)
                    && (actual.uri ? actual.uri === pista.uri : actual.title===pista.uri || limpiar(actual.title) === limpiar(pista.title));
            } catch { return false; }
        }
        const fin=now()+40000;
        const confirmado=!demorada && Boolean(await comprobar());
        const detalle='«'+pista.title+'»'+quien+' en '+d.name;
        if (!confirmado && fuentes.publicarMusica) {
            const revisar=async intento=>{
                if (confirmaciones.get(perfil)!==solicitud) return;
                const suena=await comprobar();
                if (!suena && now()<fin && intento<14) return programar(intento+1);
                if (confirmaciones.get(perfil)===solicitud)
                    fuentes.publicarMusica(perfil,suena?'Ya suena '+detalle+'.':'Todavía no la oigo en '+destino+'; ¿la revisas?');
            };
            const programar=i=>setTimeout(()=>revisar(i).catch(()=>{}),3000).unref();
            programar(1);
        }
        const destino = CLASES[1].es(d) ? 'la Echo' : d.name;
        const mensaje = demorada ? 'Se lo pedí a '+destino+'; a veces tarda unos segundos. Te aviso cuando suene.' : confirmado ? `Listo: suena «${pista.title}»${quien} en ${/^echo\b/i.test(d.name) ? "la " : ""}${d.name}.`
            : 'Mandé «'+pista.title+'»'+quien+' a '+destino+'. '+(pista.album?'Es del álbum «'+pista.album+'». ':'')
                +(fuentes.publicarMusica?'Te aviso cuando suene.':'Todavía no detecto la reproducción.');
        return respuesta(mensaje, [`Aparato: ${d.name}`], {
            hecho:true, confirmado, controles:controles(), cancion:{ title:pista.title, artist:(pista.artists || []).join(', '),
                image:pista.image ?? null, serial:d.serial ?? null, device:d.name } });
    }

    const error = e => {
        if (e instanceof TiempoMusica) return respuesta(e.message);
        const m = String(e?.message || e || '');
        if (e?.httpStatus===429 || /límite|esperar antes/i.test(m)) return respuesta('Spotify limitó las solicitudes. Espera un momento antes de intentarlo.');
        if (e?.httpStatus===404 || /activa spotify|no respondió|dormido/i.test(m)) return respuesta('El aparato está en reposo o no está disponible. Abre Spotify en él.');
        if (/red|fetch failed|network|ECONN|ENOTFOUND/i.test(m)) return respuesta('No pude comunicarme con Spotify. Revisa la conexión de red.');
        if (/premium/i.test(m)) return respuesta('Necesitas Spotify Premium para poner música desde Casita.');
        if (e?.httpStatus===401 || /conecta|configur|token|401/i.test(m)) return respuesta('Conecta tu cuenta de Spotify en Entretenimiento y vuelve a pedírmela.');
        return respuesta(`No pude ponerla: ${m.slice(0, 140) || 'Spotify no respondió'}.`);
    };

    const recordar = (perfil,pista,aparato=pista.device) => dialogo.anotar(perfil,{tema:'musica',enCola:null,musica:{pista,cancion:pista.title,artista:pista.artists?.join(', ') || pista.artist,uri:pista.uri,aparato:aparato || dialogo.leer(perfil).musica?.aparato}});

    async function encolar(perfil, pistas, destino, iniciar = false) {
        const [primera] = pistas;
        const aparato = iniciar ? destino.id : destino;
        let cancion, answer;
        if (iniciar) {
            ({ cancion, answer } = await poner(perfil, primera, destino));
            dialogo.resolver(perfil);
        }
        const resto = iniciar ? pistas.slice(1) : pistas;
        let queued = 0;
        try {
            if (resto.length) ({ queued } = await ordenar('Spotify', () => fuentes.spotify.queue(perfil, resto.map(p => p.uri), aparato)));
        } catch (e) {
            if (!iniciar) throw e;
            return respuesta(`${answer} Además, no pude completar la cola. ${error(e).answer}`, [], { hecho:true, cancion, controles:controles() });
        }
        const titulos = lista(resto.slice(0, queued).map(p => '«' + p.title + '»'));
        dialogo.resolver(perfil);
        if (iniciar) recordar(perfil, primera,destino);
        else dialogo.anotar(perfil,{enCola:primera});
        const inicio = iniciar ? `${answer} ` : '';
        if (iniciar && queued === 1 && resto.length === 1) return respuesta(inicio + "Después viene " + titulos + ".", [], { hecho:true, cancion, controles:controles() });
        return respuesta(inicio + `Agregué ${queued} ${queued === 1 ? 'canción' : 'canciones'} a la cola` + (titulos ? ': ' + titulos : '') + '.', [], { hecho: iniciar || queued > 0, ...(iniciar && { cancion, controles:controles() }) });
    }

    function seleccionar(perfil, tracks, pedido, enCola) {
        const ranking = ordenarPistas(tracks,pedido);
        const empate = ranking.some((r,i) => i && r.segura && r.puntos === ranking[0].puntos &&
            limpiar(r.pista.title + r.pista.artists) !== limpiar(ranking[0].pista.title + ranking[0].pista.artists));
        if (ranking[0]?.segura && !empate) return { pista:ranking[0].pista };
        if (!ranking.length) return { aviso:respuesta('No encontré «' + pedido.cancion + '» en Spotify.') };
        return ofrecer(perfil,ranking.map(r=>r.pista),{destino:pedido.destino,enCola,artista:pedido.artista});
    }

    function ofrecer(perfil,pistas,contexto) {
        const opciones = pistas.slice(0,3);
        if (!opciones.length) return {aviso:respuesta('No encontré más canciones. ¿Buscamos otra artista?')};
        preguntar(perfil,{...contexto, opciones, resto:pistas.slice(3), hasta:now()+600000});
        const choices = opciones.map((p,i)=>({label:[p.title,p.artists?.[0]].filter(Boolean).join(' · '),text:'Elijo la pista '+(i+1)}));
        const de = contexto.artista ? ' de '+contexto.artista : '';
        return {aviso:respuesta('¡Claro! Encontré estas'+de+'. ¿Cuál pongo?',[],{choices})};
    }

    function eleccion(perfil,t) {
        const p=pendiente(perfil);
        if (p?.opciones?.length===1 && t==='si') return 1;
        if (!p?.opciones || p.hasta<=now()) return;
        if (/^(?:no me gusta )?ninguna(?: de esas(?: canciones)?)?$|^otras$/.test(t)) return 'otras';
        const m=t.match(/^(?:elijo )?(?:la )?(?:pista )?(1|2|3|primera|segunda|tercera|esa|ultima)$/);
        if (m) return ({primera:1,segunda:2,tercera:3,esa:1,ultima:p.opciones.length})[m[1]] || Number(m[1]);
        const titulo=t.replace(/^elijo /,'');
        const exacta=p.opciones.findIndex(o=>limpiar(o.title)===titulo);
        if (exacta>=0) return exacta+1;
        const parciales=p.opciones.filter(o=>titulo.length>=3 && (' '+limpiar(o.title)+' ').includes(' '+titulo+' '));
        if (parciales.length===1) return p.opciones.indexOf(parciales[0])+1;
    }

    async function resolverArtista(perfil,termino) {
        const [primera]=await limitar('Spotify',()=>fuentes.spotify.searchArtists(perfil,termino));
        if (!primera) return;
        if (aproximar(termino,[primera])) return primera;
        // Permitir tres cambios en nombres largos solo para ofrecer opciones.
        if (termino.length>=10 && distancia(limpiar(termino),limpiar(primera.name))<=3) return primera;
    }

    function artistaLocal(perfil,n,extras=[]) {
        const nombres=[...new Set([...catalogo(obtener,perfil),...extras].flatMap(p=>p.artists||[]))];
        const abreviar=x=>limpiar(x).split(' ').map(w=>w.replace(/[aeiou]$/i,'')).join(' ');
        const compatibles=nombres.filter(x=>abreviar(x)===limpiar(n) || limpiar(x).startsWith(limpiar(n)+' '));
        return aproximar(n,compatibles,x=>[x,x.split(' ')[0],abreviar(x)]) || n;
    }

    async function buscar(perfil,pedido,anterior,otras) {
        if (pedido.porArtista) pedido={...pedido,cancion:artistaLocal(perfil,pedido.cancion)};
        else {
            if (pedido.artista) pedido={...pedido,artista:artistaLocal(perfil,pedido.artista)};
            const elegida=catalogo(obtener,perfil).find(p=>p.elegida && p.uri && limpiar(p.title)===limpiar(pedido.cancion)
                && (!pedido.artista || p.artists.some(n=>limpiar(n)===limpiar(pedido.artista))));
            if (elegida && !otras) return {pista:elegida};
        }
        const spotify=fuentes.spotify;
        const consulta=q=>limitar('Spotify',()=>spotify.search(perfil,q));
        const termino=pedido.cortes?.[0].cancion || pedido.cancion;
        if (pedido.porArtista && spotify.searchArtists) {
            const artista=await resolverArtista(perfil,termino);
            if (!artista) return {reintentar:true,aviso:respuesta('No reconocí a «'+termino+'». ¿Cómo se escribe el nombre?')};
            const {tracks=[]}=await consulta('artist:"'+artista.name.replaceAll('"','')+'"');
            const ultima=anterior || dialogo.leer(perfil).musica?.pista || catalogo(obtener,perfil).find(p=>p.veces);
            const vistas=new Set([limpiar(ultima?.title)]);
            const pistas=tracks.filter(p=>p.artists?.some(n=>limpiar(n)===limpiar(artista.name)))
                .sort((a,b)=>calidad(b)-calidad(a))
                .filter(p=>!vistas.has(limpiar(p.title)) && vistas.add(limpiar(p.title)));
            if (otras || !pistas.length || distancia(limpiar(termino),limpiar(artista.name))>1)
                return ofrecer(perfil,pistas,{artista:artista.name,destino:pedido.destino});
            return {pista:pistas[0]};
        }
        let {tracks=[]}=await consulta(termino);
        if (pedido.artista && !ordenarPistas(tracks,pedido)[0]?.segura) {
            const libre=await consulta(pedido.cancion+' '+pedido.artista).catch(()=>null);
            const vistas=new Set(tracks.map(p=>p.uri));
            tracks=tracks.concat((libre?.tracks||[]).filter(p=>!p.uri || !vistas.has(p.uri)));
        }
        if (pedido.artista) {
            if (tracks.some(p=>limpiar(p.title)===limpiar(termino) && limpiar(termino)!==limpiar(pedido.cancion)))
                return seleccionar(perfil,tracks,pedido,false);
            pedido={...pedido,artista:artistaLocal(perfil,pedido.artista,tracks)};
            let mismas=tracks.filter(p=>aproximar(pedido.artista,p.artists||[],n=>[n]));
            if (!mismas.length) {
                // Spotify admite el filtro album. Si devuelve metadatos, comprueba también el nombre.
                const album=await consulta(pedido.cancion+' album:"'+pedido.artista.replaceAll('"','')+'"');
                const normal=s=>limpiar(s).replace(/[^a-z0-9]/g,'');
                const bandaSonora=p=>normal(p.album).includes('kpopdemonhunters') && normal(pedido.artista).startsWith('kpop') ? 80 : 0;
                const banda=[...(album.tracks||[]),...tracks].filter(p=>limpiar(p.title)===limpiar(pedido.cancion)
                    && (p.album ? normal(p.album).includes(normal(pedido.artista)) :
                        album.tracks?.length===1 && album.tracks[0]===p && !Object.hasOwn(p,'album')));
                banda.sort((a,b)=>bandaSonora(b)+calidad(b)-bandaSonora(a)-calidad(a));
                if (banda.length) return {pista:banda[0]};
            }
            if (!mismas.length && spotify.searchArtists) {
                const artista=await resolverArtista(perfil,pedido.artista);
                if (!artista) return {reintentar:true,aviso:respuesta('No reconocí a «'+pedido.artista+'». ¿Cómo se escribe el nombre?')};
                const exactas=await consulta(pedido.cancion+' artist:"'+artista.name.replaceAll('"','')+'"');
                mismas=(exactas.tracks||[]).filter(p=>p.artists?.some(n=>limpiar(n)===limpiar(artista.name)));
                if (distancia(limpiar(artista.name),limpiar(pedido.artista))>1)
                    return ofrecer(perfil,mismas,{artista:artista.name,destino:pedido.destino});
            } else if (!mismas.length) {
                const ranking=ordenarPistas(tracks,pedido);
                return ofrecer(perfil,ranking.map(r=>r.pista),{destino:pedido.destino});
            }
            tracks=mismas;
            const nombre=aproximar(pedido.artista,tracks[0]?.artists||[],n=>[n]);
            if (nombre) pedido={...pedido,artista:nombre,cortes:[{cancion:pedido.cancion,artista:nombre},...(pedido.cortes||[])]};
        }
        return seleccionar(perfil,tracks,pedido,false);
    }

    async function cola(perfil, pedido, previa) {
        const { termino, limite } = pedido;
        let pistas;
        if (termino) {
            if (limite < 1 || limite > 20) return respuesta('Pídeme entre 1 y 20 canciones.');
            const detalle = pedido.exacta && pedidoMusical('Reproduce la canción ' + termino);
            const artista=pedido.porArtista && artistaLocal(perfil,termino);
            const query = artista ? 'artist:"'+artista.replaceAll('"','')+'"' : detalle?.cortes?.[0].cancion || detalle?.cancion || termino;
            const { tracks = [] } = await limitar('Spotify', () => fuentes.spotify.search(perfil, query));
            if (artista) {
                pistas=tracks.filter(p=>p.artists?.some(n=>limpiar(n)===limpiar(artista))).sort((a,b)=>calidad(b)-calidad(a)).slice(0,1);
            } else if (detalle) {
                if (detalle.artista) {
                    detalle.artista=artistaLocal(perfil,detalle.artista,tracks);
                    detalle.cortes=[{cancion:detalle.cancion,artista:detalle.artista}];
                }
                if (detalle.artista && !tracks.some(p=>aproximar(detalle.artista,p.artists||[],n=>[n])))
                    return respuesta('No encontré «'+detalle.cancion+'» de '+detalle.artista+' para la cola.');
                const r = seleccionar(perfil,tracks,detalle,true);
                if (r.aviso) return r.aviso;
                pistas = [r.pista];
            } else pistas = tracks.slice(0,limite);
            if (!pistas.length) return respuesta(`No encontré «${termino}» en Spotify.`);
        } else {
            const e=dialogo.leer(perfil);
            const pista = previa?.pista || e.enCola || e.musica?.pista;
            if (!pista) return respuesta('¿Qué canción agrego a la cola?');
            pistas = [pista];
        }
        const actual = await limitar('Spotify', () => fuentes.spotify.nowPlaying?.(perfil).catch(() => null));
        if (actual?.playing) return encolar(perfil, pistas, actual.device?.id);
        const opciones = (await limitar('Spotify', () => fuentes.spotify.devices(perfil))).filter(d => d.id);
        if (!opciones.length) return respuesta('Abre Spotify en un aparato para iniciar la cola.');
        preguntar(perfil, { pistas, opcionesDestino:opciones.slice(0,5).map(d=>limpiar(d.name)), pista:pistas[0], hasta:now() + 600_000 });
        return respuesta('¿Dónde inicio la cola?', [], { choices:opciones.slice(0, 5).map(d => ({ label:d.name, text:'Ponla en ' + d.name })) });
    }

    fuentes.nombresEcho=async perfil=>{
        if (!(dialogo.leer(perfil).echosHasta>now())) await destinos(perfil);
        return dialogo.leer(perfil).echos;
    };
    const habilidades={
        eleccion,
        opcionesMusica(perfil) {
            const p=pendiente(perfil);
            if (p?.hasta>now() && p.opciones) return ofrecer(perfil,[...p.opciones,...p.resto],p).aviso;
            return respuesta('No hay opciones pendientes. Cuando pides una canción de un artista para después, agrego la más popular a la cola.');
        },
        reintento:perfil=>pendiente(perfil)?.hasta>now() && pendiente(perfil).reintentar,
        async echo({perfil,texto,pregunta}) {
            const ecos=(await destinos(perfil)).filter(d=>d.echo||ECHO.test(d.name));
            const alexa=fuentes.alexa;
            if (texto.startsWith('haz que alexa diga ')) {
                const disponibles=ecos.filter(d=>d.serial);
                if (!alexa?.say || !disponibles.length) return respuesta('No hay una Echo conectada a Alexa.');
                if (disponibles.length!==1) return respuesta('¿En qué Echo? '+lista(disponibles.map(d=>d.name)));
                const mensaje=pregunta.split(/\bdiga\s+/i).slice(1).join(' diga ').trim();
                if (!mensaje) return respuesta('¿Qué quieres que diga Alexa?');
                try {
                    await ordenar('Alexa',()=>alexa.say(disponibles[0].serial,mensaje));
                    return respuesta('Envié el anuncio a '+disponibles[0].name+'.',[],{hecho:true});
                } catch { return respuesta('Alexa no pudo enviar el anuncio.'); }
            }
            if (texto.startsWith('detectas')) {
                const d=texto==='detectas a echo dot' ? echoPerfil(ecos,perfil,obtener) : ecos.find(e=>coincide(texto.replace(/^detectas a (la )?/,''),e.name));
                if (!d) return respuesta('No detecto esa Echo ahora.');
                const r=await habilidades.musica_estado({perfil,texto});
                return respuesta('Sí, detecto '+d.name+'. '+r.answer);
            }
            return respuesta('Alexa '+(alexa?.status?.().connected?'está conectada':'está desconectada')+'. '+(lista(ecos.map(d=>d.name))||'No veo ninguna Echo')+'.');
        },
        musica_control: ctx => controlar({...fuentes,obtener},ctx),
        async musica_estado({ perfil, texto }) {
            const { spotify, alexa } = fuentes;
            const tv = CLASES[0].re.test(texto), echo = CLASES[1].re.test(texto);
            const solicitada=texto.match(/echo(?: dot)? de .+?(?= esta sonando|$)/)?.[0];
            const acepta=n=>!solicitada || coincide(solicitada,n);
            const describir = (pista, artista, origen) => respuesta(`Suena «${pista.title}»${artista ? ' de ' + artista : ''} en ${origen}.`,[],{sonando:true});
            let consultado = false;
            if (spotify?.nowPlaying) {
                try {
                    const pista = await limitar('Spotify', () => spotify.nowPlaying(perfil));
                    consultado = true;
                    if (acepta(pista?.device?.name) && pista?.playing && pista.title && (!tv || (pista.device && CLASES[0].es(pista.device))) && (!echo || (pista.device && CLASES[1].es(pista.device)))) {

                        const ultima=dialogo.leer(perfil).musica?.pista;
                        const tema=ultima && pista.title===ultima.uri ? ultima : pista;
                        recordar(perfil,tema,pista.device);
                        return describir(tema, tema.artists?.join(', '), 'Spotify' + (pista.device?.name ? ' · ' + pista.device.name : ''));
                    }
                } catch (e) { if (e instanceof TiempoMusica && (tv || !alexa?.devices)) return respuesta(e.message); }
            }
            if (!tv && alexa?.devices) try {
                for (const e of await limitar('Alexa', () => alexa.devices().catch(() => []))) {
                    if (!acepta(e.name) || !e.serial || e.online === false || !alexa.nowPlaying) continue;
                    const pista = await limitar('Alexa', () => alexa.nowPlaying(e.serial).catch(() => null)).catch(()=>null);
                    if (pista) consultado = true;
                    if (pista?.state === 'PLAYING' && pista.title) {
                        recordar(perfil,pista,e.name);
                        return describir(pista, pista.artist, 'Alexa · ' + e.name);
                    }
                }
            } catch (e) { return error(e); }
            return respuesta(consultado ? !tv && !echo ? 'Ahora no suena nada en ningún aparato.' : 'Ahora mismo no detecto música sonando en ese aparato.' : 'Comprueba la conexión de Spotify o Alexa.');
        },
        async musica_poner({ texto, pregunta, perfil, tituloAlternativo }) {
            if (/^(pon musica|reproduce una cancion)$/.test(texto)) return respuesta('¿Qué canción o artista quieres escuchar?');
            // El DJ de Spotify no se puede abrir desde fuera: la Echo ponía canciones que se llaman «DJ». Se explica y no se busca nada.
            if (/^(?:(?:reproduce|pon|activa) )?(?:(?:a|el) )?dj(?: fabi)?(?:(?: en| de) spotify)?$/.test(texto) || /^(pon|activa) (el )?dj\b/.test(texto))
                return respuesta('El DJ de Spotify solo se abre desde la app de Spotify. Si quieres, dime una canción, un artista o una lista.');
            if (!fuentes.spotify) return respuesta('Conecta Spotify para poner música.');
            if (!perfil) return respuesta('Abre tu perfil para poner música.');
            // «Ponla en la Echo»: elegir aparato para la canción pendiente
            const p = pendiente(perfil);
            const opcion = eleccion(perfil,texto);
            if (opcion==='otras') return ofrecer(perfil,p.resto,p).aviso;
            if (opcion || /^(?:elijo )?la pista [123]$/.test(texto)) {
                const pista = p?.opciones?.[opcion-1];
                if (!pista) return respuesta('Esa opción no está disponible. Pídeme la canción otra vez.');
                dialogo.resolver(perfil);
                recordarPistas(store,perfil,[{...pista,elegida:true}],true);
                if (p.enCola) return cola(perfil,{}, { pista }).catch(error);
            }
            if (!opcion && p?.hasta>now() && p.opciones && /^no me gusta ninguna/.test(texto) && p.artista) {
                const nuevo=pedidoMusical(pregunta);
                if (nuevo?.porArtista && aproximar(nuevo.cancion,[p.artista],n=>[n]))
                    return ofrecer(perfil,p.resto,p).aviso;
            }
            const solicitud = !opcion && pedidoCola(texto);
            if (solicitud) return cola(perfil, solicitud, p?.hasta > now() ? p : null).catch(error);
            const soloDestino = !opcion && /^(ponla|ponlo|en)\b/.test(texto);
            if (soloDestino && (!p?.pista || p.hasta < now())) return respuesta('No tengo ninguna canción esperando. Dime cuál quieres poner.');
            let pista = soloDestino ? p.pista : null, destino = soloDestino ? pregunta.replace(/^.*?\ben\s+/i, '').replace(/[.!?]+$/, '') : null;
            if (opcion) { pista = p.opciones[opcion-1]; destino = p.raiz?.destino || p.destino; }
            try {
                const serie = opcion ? [...p.previas, pista] : [];
                const raiz = opcion ? p.raiz : soloDestino ? null : pedidoMusical(pregunta,catalogo(obtener,perfil),obtener('vocabulario:echo',[]));
                if (!pista && !raiz) return null;
                if (raiz) {
                    destino = raiz.destino;
                    if (!opcion) dialogo.resolver(perfil);
                }
                const faltan = opcion ? p.faltan : raiz ? [raiz, ...(raiz.siguientes || [])] : [];
                if (faltan.length > 20) return respuesta('Pídeme hasta 20 canciones.');
                while (faltan.length) {
                    const pedido = faltan.shift();
                    let r = await buscar(perfil,pedido,serie.at(-1),/^no me gusta ninguna/i.test(pregunta));
                    if (r.reintentar && tituloAlternativo) {
                        const titulo=pedidoMusical('Reproduce la canción '+tituloAlternativo);
                        if (titulo) r=await buscar(perfil,{...titulo,destino});
                    }
                    if (r.aviso) {
                        if (r.reintentar) preguntar(perfil,{reintentar:pregunta,hasta:now()+120000});
                        if (serie.length && !r.aviso.choices && !pendiente(perfil)?.reintentar) {
                            const disponibles=(await destinos(perfil)).filter(d=>d.id);
                            const candidatos=raiz.destino ? elegir(raiz.destino,disponibles,perfil) : disponibles;
                            if (candidatos.length===1) {
                                const inicio=serie.length===1 ? await poner(perfil,serie[0],candidatos[0]) : await encolar(perfil,serie,candidatos[0],true);
                                inicio.answer+=' '+r.aviso.answer;
                                return inicio;
                            }
                        }
                        if (r.aviso.choices) Object.assign(pendiente(perfil), { previas:serie, faltan, raiz });
                        return r.aviso;
                    }
                    serie.push(r.pista);
                }
                if (soloDestino && p.pistas) {
                    const disponibles = (await destinos(perfil)).filter(d => d.id);
                    const nombre = limpiar(destino).replace(/^(la|el) /, '');
                    const coincidencias = elegir(nombre, disponibles,perfil);
                    const aparato = disponibles.find(d => limpiar(d.name) === nombre)
                        || (coincidencias.length === 1 && coincidencias[0]);
                    if (!aparato) return respuesta('Ya no veo ese aparato en Spotify.');
                    return await encolar(perfil, p.pistas, aparato, true);
                }
                if (serie.length) pista = serie[0];
                recordar(perfil, pista);
                let todos = await destinos(perfil);
                if (serie.length > 1) todos = todos.filter(d => d.id);
                if (raiz?.excluir) {
                    const clave = n => limpiar(n).split(' de ')[0];
                    todos = todos.filter(d => !clave(d.name).includes(clave(raiz.excluir)));
                }
                if (!todos.length) return respuesta('No veo ningún aparato disponible para poner música. Abre Spotify en uno o revisa que la Echo esté en línea.');
                const ecos = todos.filter(CLASES[1].es);
                let candidatos = destino ? elegir(destino, todos,perfil) : ecos.length ? ecos : todos.length === 1 ? todos : [];
                if (soloDestino && p.opcionesDestino?.includes(limpiar(destino)))
                    candidatos = todos.filter(d => limpiar(d.name) === limpiar(destino));
                if (serie.length > 1 && !ecos.length && !destino && todos.some(d => d.active)) candidatos = todos.filter(d => d.active);
                if (serie.length > 1 && candidatos.length === 1) return await encolar(perfil, serie, candidatos[0], true);
                if (candidatos.length === 1) { dialogo.resolver(perfil); return await poner(perfil, pista, candidatos[0]); }
                const opciones = candidatos.length ? candidatos : todos.slice(0, 5);
                const soloEchos = opciones.every(CLASES[1].es);
                const favorita = soloEchos && (opciones.find(d => (d.serial || d.id) === dialogo.leer(perfil).ultimaEcho) || opciones.find(d => d.active));
                if (favorita) opciones.unshift(...opciones.splice(opciones.indexOf(favorita), 1));
                preguntar(perfil, { pista, opcionesDestino:opciones.map(d => limpiar(d.name)),
                    ...(serie.length > 1 && { pistas:serie }), hasta: now() + 600000 });
                if (soloEchos) {
                    const frases = opciones.map(d => '«en la ' + d.name + '»');
                    return respuesta('¿En cuál Echo?', [], {
                        resumenVoz:'¿En cuál Echo? Di ' + new Intl.ListFormat('es', { type:'disjunction' }).format(frases) + '.',
                        choices:opciones.map(d => ({ label:d.name, text:'Ponla en ' + d.name, primary:d === favorita })),
                    });
                }
                const quien = pista.artists?.length ? ' de ' + lista(pista.artists.slice(0, 2)) : '';
                return respuesta(`${destino && !candidatos.length ? `No encontré «${destino}». ` : ''}¿Dónde pongo «${pista.title}»${quien}?`, [],
                    { choices: opciones.map(d => ({ label: d.name, text: `Ponla en ${d.name}`, primary: d.active })) });
            } catch (e) { return error(e); }
        },
    };
    return habilidades;
}

export async function reproducirLista(spotify, profile, order) {
    if (!spotify) return 'Conecta tu cuenta de Spotify en Entretenimiento.';
    const { playlists = [] } = await limitar('Spotify', () => spotify.search(profile, order.term.slice(0, 100)));
    const termino = limpiar(order.term);
    const candidatas = playlists.filter(p => termino && limpiar(p.title).startsWith(termino));
    const list = candidatas.find(p => limpiar(p.title) === termino) || (candidatas.length === 1 && candidatas[0]);
    if (!list) return 'No encontré esa lista en Spotify.';
    const targets = (await limitar('Spotify', () => spotify.devices(profile))).filter(d => d.id && (order.tv
        ? /tv|television/i.test(d.type) || /\b(tv|tele|television|webos)\b/.test(limpiar(d.name))
        : /\b(echo|alexa|amazon)\b/i.test(d.name)));
    if (!targets.length) return order.tv
        ? 'En Entretenimiento, busca la lista, toca «Poner» y elige la TV para abrir Spotify.'
        : 'Vincula tu cuenta de Spotify en la app de Alexa para que aparezca la bocina.';
    const target = targets.length === 1 ? targets[0] : targets.find(d => d.active);
    if (!target) return 'Hay varios aparatos, elige uno con «Poner» en Entretenimiento.';
    await ordenar('Spotify', () => spotify.playPlaylist(profile, list.uri, target.id));
    return `Pedí reproducir «${list.title}» en la ${order.tv ? 'TV' : 'Alexa'}.`;
}

