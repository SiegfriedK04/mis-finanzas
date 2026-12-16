import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { intenciones } from './clasificador.mjs';
import { limitar } from '../plazo-musica.mjs';
import { limpiar } from './texto.mjs';

const idMusica=p=>'m-'+createHash('sha256').update(p.uri).digest('hex');
export function aprendidas(store,perfil,id) {
    const clave='vocabulario:musica:'+perfil;
    const pistas=store.getSetting(clave,[]);
    if (id) {
        if (/^ia-\d+$/.test(id)) store.db.prepare('DELETE FROM ai_plantilla WHERE profile=? AND id=?').run(perfil,id.slice(3));
        else if (id.startsWith('m-')) store.setSetting(clave,pistas.filter(p=>!p.elegida || idMusica(p)!==id));
        else if (/^\d+$/.test(id)) store.db.prepare('DELETE FROM ai_ejemplo WHERE profile=? AND id=?').run(perfil,id);
        return;
    }
    const filas=store.db.prepare('SELECT id,frase,intent,origen,creado FROM ai_ejemplo WHERE profile=?').all(perfil);
    const ia=store.db.prepare("SELECT 1 FROM sqlite_master WHERE name='ai_plantilla'").get()
        ?store.db.prepare("SELECT * FROM ai_plantilla WHERE profile=? AND desde<=?").all(perfil,Date.now()):[];
    return [
        ...ia.map(r=>({id:'ia-'+r.id,frase:r.frase,entendio:intenciones[r.intent]||r.intent,origen:'ia',creada:r.desde})),
        ...filas.map(r=>({id:String(r.id),frase:r.frase,entendio:intenciones[r.intent]||r.intent,
            origen:['ia','like'].includes(r.origen)?r.origen:'eleccion',creada:r.creado})),
        ...pistas.filter(p=>p.elegida && p.uri).map(p=>({id:idMusica(p),frase:'Pon '+p.title,
            entendio:p.title+' · '+p.artists.join(', '),origen:'musica',creada:p.creada}))
    ].sort((a,b)=>b.creada-a.creada);
}

const consultas=['Golden KPop Demon Hunters','Crushed Freya Skye','Closet Kylie Cantrall',
    'Wicked Wonderland Kylie Cantrall','Perfect Ed Sheeran','artist:"Justin Bieber"'];
const carpeta=new URL('../../tests/fixtures/',import.meta.url);
async function guardar(foto) {
    await mkdir(carpeta,{recursive:true});
    await writeFile(new URL('casa-real.json',carpeta),JSON.stringify(foto,null,2)+'\n');
}
// Solo campos públicos del catálogo, nunca respuestas completas ni mensajes de error del proveedor.
const seguro=x=>typeof x==='string' && !/[$€£]|https?:|(?:\d+\.){3}\d+|(?:[\da-f]{2}[:-]){5}|::|(?:[\da-f]+:){3}|bearer|token|[\w-]{32,}|\d+[.,]\d+|\b(?:usd|pab|dólares)\b/i.test(x) ? x.slice(0,160) : '';
const nombres=a=>Array.isArray(a)?a.map(seguro).filter(Boolean):[];

export async function probarCasa({devices,alexa,spotify,voz},perfil,modo,escribir=guardar) {
    const inicio=Date.now(), pasos=[];
    const foto={equipos:[],echos:[],busquedas:{},ordenes:[]};
    function registrar(id,nombre,ok,detalle,ms=0) {
        pasos.push({id,nombre,ok,ms,detalle});
    }
    async function paso(id,nombre,fn,detalle=()=> 'Disponible') {
        const t=Date.now();
        try {
            const valor=await fn();
            const ok=valor?.ok!==false && valor!==false;
            registrar(id,nombre,ok,ok?detalle(valor):'No disponible',Date.now()-t);
            return valor;
        } catch {
            registrar(id,nombre,false,'No respondió o rechazó la solicitud',Date.now()-t);
        }
    }
    const leer=(id,nombre,fn,detalle)=>paso(id,nombre,()=>limitar(nombre,fn,8),detalle);
    const [lg,ecos,actual,estado]=await Promise.all([
        leer('lg','LG ThinQ',async()=>{
            const r=devices.overview ? await devices.overview() : {devices:await devices.entities()};
            return {...r,ok:!r.stale && r.cloudAvailable!==false};
        },r=>r.devices.length+' equipos'),
        leer('alexa','Alexa y Echo',async()=>{
            const lista=await alexa.devices();
            return {lista,ok:alexa.status().connected};
        },r=>r.lista.filter(d=>d.online!==false).length+' Echo en línea'),
        leer('suena','Ahora suena',()=>spotify.nowPlaying(perfil,undefined,true),p=>p?.playing?seguro(p.title):'Sin reproducción'),
        leer('voz','Voz local',()=>voz.estado()),
        leer('spotify','Aparatos de Spotify',()=>spotify.devices(perfil),ds=>nombres(ds.map(d=>d.name)).join(', ')||'Sin aparatos'),
    ]);
    registrar('whisper','Whisper',!!estado?.transcribir,estado?.transcribir?'Listo':'No disponible');
    registrar('dalia','Dalia',!!estado?.voz,estado?.voz?'Lista':'No disponible');
    const lista=lg?.devices||[];
    foto.equipos=lista.map(d=>({tipo:seguro(d.type),nombre:seguro(d.name),apodos:nombres(d.alias),
        controles:(d.actions||[]).map(c=>({id:seguro(c.id),opciones:nombres(c.options),
            min:Number.isFinite(c.min)?c.min:null,max:Number.isFinite(c.max)?c.max:null}))}));
    foto.echos=(ecos?.lista||[]).map(d=>({nombre:seguro(d.name),enLinea:d.online!==false}));
    const tv=lista.find(d=>d.remote || d.id?.startsWith('webos:'));
    const pantalla=tv && devices.tvStatus ? await leer('webos','TV webOS',()=>devices.tvStatus(tv.id),d=>seguro(d.state)) : tv;
    if (!tv || !devices.tvStatus) registrar('webos','TV webOS',tv?true:null,tv?seguro(tv.state):'Sin TV');
    async function reversible(id,nombre,activo,hacer,volver) {
        if (!activo) return registrar(id,nombre,null,'No aplica en el estado actual');
        async function enviar(sufijo,etiqueta,fn) {
            await paso(id+sufijo,etiqueta,fn,()=> 'Orden aceptada');
            foto.ordenes.push({...pasos.at(-1)});
        }
        try { await enviar('',nombre,hacer); }
        finally { await enviar('-restaurar','Restaurar '+nombre,volver); }
    }
    if (modo==='equipos') {
        const aire=lista.find(d=>[d.name,...(d.alias||[])].some(n=>limpiar(n)==='ultron'));
        const fan=aire?.actions?.find(c=>c.id==='fan');
        const inicial=fan?.value;
        const nivel=fan?.options?.find(o=>['MID_HIGH','HIGH_MID'].includes(o));
        const ajustar=value=>devices.act({entity_id:aire.id,action:'fan',value,confirmed:true});
        await reversible('fan','Ventilador de Ultron',lg?.ok && aire?.state==='Encendido' && nivel && fan.options.includes(fan.value),
            ()=>ajustar(nivel),()=>ajustar(inicial));
        const volumen=pantalla?.online || pantalla?.state==='En línea' ?
            await leer('volumen','Volumen de TV',()=>devices.volumenTV(tv.id)) : null;
        await reversible('tv','Volumen TV',Number.isInteger(volumen) && volumen>=0 && volumen<100,
            ()=>devices.volumenTV(tv.id,volumen+1),()=>devices.volumenTV(tv.id,volumen));
        const echo=ecos?.ok && ecos.lista.find(d=>d.serial && d.online!==false);
        const n=echo && (await leer('eco','Volumen de Echo',()=>alexa.nowPlaying(echo.serial)))?.volume;
        await reversible('echo','Volumen Echo',Number.isInteger(n) && n>0 && n<=100,
            ()=>alexa.volume(echo.serial,n-1),()=>alexa.volume(echo.serial,n));
        await reversible('pausa','Spotify',actual?.playing && spotify.play && spotify.pause,()=>spotify.pause(perfil),()=>spotify.play(perfil));
    }
    await Promise.all(consultas.map(async(q,i)=>{
        const r=await leer('buscar-'+i,'Buscar '+q,()=>spotify.search(perfil,q),r=>r.tracks.length+' pistas');
        foto.busquedas[q]=(r?.tracks||[]).map(p=>({titulo:seguro(p.title),artistas:nombres(p.artists),album:seguro(p.album),
            popularidad:Number.isFinite(p.popularity)?p.popularity:null}));
    }));
    await paso('foto','Foto de la casa',()=>escribir(foto),()=> 'Guardada');
    return {modo,inicio,ms:Date.now()-inicio,foto:pasos.at(-1).ok,pasos};
}
