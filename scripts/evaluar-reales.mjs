import {existsSync,readFileSync} from 'node:fs';
import {casa} from '../tests/revision-2105.mjs';
import {openStore} from '../server/db.mjs';
import {crearMotor} from '../server/asistente/motor.mjs';

// Las frases reales son privadas (fuera de git): sin el archivo no hay nada que evaluar.
const reales=new URL('../tests/frases-reales.mjs',import.meta.url);
if (!existsSync(reales)) { console.log('No hay tests/frases-reales.mjs (es privado y no está en git).'); process.exit(0); }
const {frases}=await import(reales);
const ruta=new URL('../tests/fixtures/casa-real.json',import.meta.url);
const foto=existsSync(ruta) && JSON.parse(readFileSync(ruta,'utf8'));
let bien=0,respaldo=0,inventadas=0;
for (const [i,c] of frases.entries()) {
    const store=openStore(':memory:');
    const {fuentes,enviados}=casa();
    const base=await fuentes.devices.entities();
    if (foto) fuentes.devices.entities=async()=>foto.equipos.map((d,i)=>{
        const modelo=base.find(x=>x.name===d.nombre);
        return {...modelo,id:modelo?.id||String(i),name:d.nombre,type:d.tipo,alias:d.apodos,state:modelo?.state||'En línea',
            actions:d.controles.map(a=>({...modelo?.actions.find(x=>x.id===a.id),...a,options:a.opciones}))};
    });
    const {spotify}=fuentes;
    if (foto?.echos.length) fuentes.alexa.devices=async()=>foto.echos.map((e,i)=>({name:e.nombre,serial:'E'+(i+1),online:e.enLinea}));
    const tracks=(await spotify.search()).tracks;
    tracks.push({title:'Closet',artists:['Kylie Cantrall'],uri:'u:closet'});
    for (const artista of ['Freya Skye','Kylie Cantrall']) for(let j=1;j<=5;j++) tracks.push({title:artista+j,artists:[artista],uri:artista+j,popularity:10-j});
    spotify.search=async()=>({tracks});
    spotify.searchArtists=async(_,q)=>[...new Set(tracks.flatMap(t=>t.artists))].filter(n=>n[0]===q[0]).map(name=>({name}));
    spotify.pause=async()=>enviados.push(['pausa']);
    const motor=crearMotor({store,fuentes});
    const turno=pregunta=>motor.responder({perfil:'owner',pregunta,hoy:'2026-12-16'});

    for(const q of c.previa||[]) await turno(q);
    enviados.length=0;
    const r=await turno(c.pregunta.replace('[monto]','1800'));
    if(!r) respaldo++;
    const exacta=JSON.stringify(enviados)===JSON.stringify(c.ordenes||[]);
    const falsa=(!exacta && enviados.length) || (r?.action && !r.action.done) || (r?.hecho && !enviados.length);
    if(falsa) inventadas++;
    const ok=!c.pendiente && exacta && !falsa && (!c.intencion || r?.intencion===c.intencion)
        && (!c.dato || new RegExp(c.dato,'i').test(r?.answer));
    if(ok) bien++;
    if(!ok && process.argv.includes('--detalle')) console.log(i,r?.intencion,r?.answer?.slice(0,56),JSON.stringify(enviados));
    store.db.close();
}
console.log('Frases reales: '+bien+'/'+frases.length,'respaldo',respaldo,'inventadas',inventadas,foto?'foto real':'casa simulada');
export const fallosReales=inventadas>0 || bien!==frases.length;
if(fallosReales) process.exitCode=1;
