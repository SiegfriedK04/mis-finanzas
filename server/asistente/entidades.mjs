import { limpiar } from './texto.mjs';

export const fonetica = s => limpiar(s).replace(/h/g,'').replace(/v/g,'b').replace(/z|c(?=[ei])/g,'s').replace(/ll/g,'y');

export function distancia(a,b) {
    let fila = Array.from({ length:b.length + 1 }, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
        const nueva = [i + 1];
        for (let j = 0; j < b.length; j++)
            nueva.push(Math.min(fila[j+1]+1, nueva[j]+1, fila[j]+Number(a[i] !== b[j])));
        fila = nueva;
    }
    return fila[b.length];
}

export function coste(a,b) {
    a=limpiar(a); b=limpiar(b);
    if (!a || !b) return Infinity;
    if (a===b) return 0;
    if (Math.min(a.length,b.length)<4 || a.replace(/\D/g,'')!==b.replace(/\D/g,'')) return Infinity;
    const x=fonetica(a), y=fonetica(b);
    const max=Math.min(x.length,y.length)>=9?2:1;
    if (Math.abs(x.length-y.length)>max) return Infinity;
    const d=distancia(x,y);
    return d<=max ? d+0.25 : Infinity;
}

// Un empate nunca decide a qué aparato mandar una orden.
export function aproximar(texto, lista, nombres=d=>[d.name,...(d.alias||[])]) {
    let mejor=Infinity, elegido=null;
    for (const d of lista) {
        const n=Math.min(...nombres(d).map(x=>coste(texto,x)));
        if (n<mejor) { mejor=n; elegido=d; }
        else if (n===mejor) elegido=null;
    }
    return elegido;
}

export function equipoMencionado(texto,lista) {
    const nombre=limpiar(texto).replace(/^(?:como esta|estado de|enciende|apaga|prende|sube|baja|pon|ajusta) /,'')
        .replace(/^(?:a |el |la )+/,'').replace(/ (?:a|en) \d+.*$/,'');
    if (/^(aire|tele|televisor|television|clima|todo|todos|modo|volumen)$/.test(nombre)) return null;
    return aproximar(nombre,lista);
}

export function perfiles(obtener) {
    return [['owner','Gabriel'],['member','Stephany']].map(([id,name])=>{
        const p=obtener('profile:'+id,{});
        return {id,name,alias:[p?.name,p?.callMe].filter(Boolean)};
    });
}

// Se alimenta solo con lecturas que ya hace el reproductor. Nunca consulta Spotify.
const clave = perfil=>'vocabulario:musica:'+perfil;
export function recordarPistas(store,perfil,pistas,sonando=false) {
    try { guardarPistas(store,perfil,pistas,sonando); } catch { /* La caché es opcional. */ }
}
function guardarPistas(store,perfil,pistas,sonando) {
    if (!perfil || !store?.setSetting || !pistas.length) return;
    const anteriores=store.getSetting(clave(perfil),[]) || [];
    const llave=p=>JSON.stringify([p.title,p.artists]);
    const indice=new Map(anteriores.map(p=>[llave(p),p]));
    const nuevas=[];
    for(const pista of pistas) {
        if (!pista?.title) continue;
        const p={title:pista.title.slice(0,180),artists:(pista.artists||[]).slice(0,6).map(a=>a.slice(0,100))};
        const k=llave(p), vieja=indice.get(k);
        if (pista.elegida && pista.uri) Object.assign(p,{elegida:true,uri:pista.uri,creada:Date.now()});
        else if (vieja?.elegida) Object.assign(p,vieja);
        if (!pista.elegida && !sonando && vieja) continue;
        if (!pista.elegida && sonando && vieja && anteriores[0]===vieja && vieja.veces) continue;
        p.veces=(vieja?.veces||0)+Number(sonando);
        indice.set(k,p);
        nuevas.push(p);
    }
    if (nuevas.length) {
        const previas=anteriores.filter(p=>indice.get(llave(p))===p);
        store.setSetting(clave(perfil),(sonando?[...nuevas,...previas]:[...previas.filter(p=>p.veces),...nuevas,...previas.filter(p=>!p.veces)]).sort((a,b)=>Number(!!b.elegida)-Number(!!a.elegida)).slice(0,500));
    }
}

export function catalogo(obtener,perfil) {
    return perfil ? obtener(clave(perfil),[]) || [] : [];
}

export function resolverCortes(cortes,pistas) {
    let mejor=Infinity, resultado=null;
    for(const c of cortes) for(const p of pistas) {
        const d=coste(c.cancion,p.title);
        if (!Number.isFinite(d)) continue;
        const artista=c.artista && aproximar(c.artista,p.artists,a=>[a]);
        if (c.artista && !artista) continue;
        const n=d+(artista?coste(c.artista,artista):0);
        const candidato={cancion:p.title,artista:artista||null};
        if(n<mejor) { mejor=n; resultado=candidato; }
        else if (n===mejor && (resultado?.cancion!==p.title || resultado?.artista!==candidato.artista)) resultado=null;
    }
    return resultado;
}

// Solo contadores de nombres de equipos, sin guardar el dictado ni sus frases.
export function usoEquipo(store,nombres) {
    try { guardarUso(store,nombres); } catch { /* La orden ya se ejecutó. */ }
}
function guardarUso(store,nombres) {
    if (!store?.setSetting || !nombres.length) return;
    const pesos=new Map(store.getSetting('vocabulario:usos',[]));
    for(const nombre of nombres) if(nombre) pesos.set(nombre,(pesos.get(nombre)||0)+1);
    store.setSetting('vocabulario:usos',[...pesos].sort((a,b)=>b[1]-a[1]).slice(0,100));
}

export function promptVoz(obtener,perfil) {
    const nombres=perfiles(obtener);
    const pesos=new Map();
    const sumar=(s,n)=>{if(s) pesos.set(s,(pesos.get(s)||0)+n);};
    for(const p of catalogo(obtener,perfil)) {
        for(const a of p.artists) sumar(a,p.elegida?1000:p.veces||0.1);
        if(p.veces) sumar(p.title,p.veces/4);
    }
    const usos=new Map(obtener('vocabulario:usos',[]));
    const equipos=[...obtener('vocabulario:echo',[]),...Object.values(obtener('equipos:alias',{})).flat(),
        ...obtener('webOsDevices',[]).map(d=>d.name)];
    for (const [s,n] of usos) sumar(s,n);
    for (const s of equipos) sumar(s,1+(usos.get(s)||0));
    const lista=['Casita',...nombres.map(p=>p.name),...equipos,'Spotify','Echo','Alexa',
        ...(nombres.find(p=>p.id===perfil)?.alias||[]),
        ...[...pesos.keys()].sort((a,b)=>pesos.get(b)-pesos.get(a))];
    let prompt='';
    for (const s of new Set(lista)) if(s && prompt.length+s.length+2<=300) prompt+=(prompt?', ':'')+s;
    return prompt;
}
