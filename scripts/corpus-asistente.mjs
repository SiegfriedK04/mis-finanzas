import vocab from '../conocimiento/vocabulario/normalizar.json' with { type:'json' };
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { verificar } from '../server/asistente/voz.mjs';

const canciones = ['Brisa Violeta', 'Puentes de Coral', 'Sol Lunar'];
function* variantes() {
    const errores = destino => Object.keys(vocab.errores_whisper).filter(k => vocab.errores_whisper[k] === destino);
    const grupos = [
        ['musica_poner','poner_musica',errores('echo').map((e,i)=>'la canción '+canciones[i%3]+' en '+e),'musica'],
        ['equipo_accion','encender',[...errores('la tele'),'Luciérnaga'],'tv'],
        ['equipo_accion','apagar',[...errores('el aire'),'Nebulosa'],'aire'],
        ['agregar_compra','agregar',['pan a la lista','leche en la lista']],
        ['recordatorio','recordar',['regar en diez minutos','llamar mañana temprano']],
        ['abrir','abrir',['la agenda','finanzas']],
        ...Object.entries({pausar:'pause',seguir:'play',siguiente:'next',anterior:'previous'}).map(([v,a])=>['musica_control',v,[['seguir','pausar'].includes(v)?'la música':''],a]),
        ['clima_actual',null,errores('clima').map(e=>'cómo está el '+e)],
        ['red',null,errores('wifi').map(e=>'cómo está el '+e)],
        ['agenda',null,['qué tengo mañana','qué hay hoy']],
        ['gastos_categoria',null,['cuánto gasté en gasolina','cuánto gastamos en supermercado']],
        ['pagos',null,['qué hay que pagar','qué facturas vencen']],
    ];
    let i=0;
    for (const [id,v,objetos,efecto] of grupos) for (const verbo of vocab.verbos[v] || ['']) for (const objeto of objetos) {
        const base = (verbo+' '+objeto).trim();
        for (let j=0;j<12;j++,i++) {
            const inicio = j%4 ? vocab.relleno_inicio[i%vocab.relleno_inicio.length]+', ' : '';
            const fin = j%3 ? ', '+vocab.relleno_final[i%vocab.relleno_final.length] : '';
            yield {id,pregunta:inicio+base+fin,efecto,titulo:canciones.find(t=>objeto.includes(t))};
        }
    }
}

export async function evaluarCorpus(n) {
    const store = openStore(':memory:');
    store.addList({name:'Súper'});
    let ordenes, actual;
    const tracks = canciones.map(title=>({title,uri:title,artists:['Mar Azul']}));
    const spotify = {
        devices:async()=>[{id:'1',name:'Echo'}], search:async()=>({tracks}),
        playPlaylist:async(_,uri)=>{actual=uri; ordenes.push('musica');},
        nowPlaying:async()=>({playing:true,title:actual,device:{id:'1',name:'Echo'}}),
        ...Object.fromEntries(['pause','play','next','previous'].map(a=>[a,async()=>{ordenes.push(a);}]))
    };
    const devices = {entities:async()=>[
        {id:'tv',name:'Luciérnaga',type:'DEVICE_TV',state:'Apagado',wake_available:true,actions:[]},
        {id:'aire',name:'Nebulosa',type:'DEVICE_AIR_CONDITIONER',state:'Encendido',actions:[{id:'power',value:'POWER_OFF'}]},
    ],act:async ({entity_id,action,value})=>{ordenes.push(action==='power_on'||value==='POWER_OFF'?entity_id:'otra');return {ok:true};}};
    const motor=crearMotor({store,fuentes:{spotify,devices,pronostico:async()=>'Hay sol.',red:{snapshot:()=>({online:true}),events:()=>[]}}});
    const ultimo=store.db.prepare('SELECT max(id) AS id FROM ai_recordatorio');
    const todas=[...variantes()];
    const casos=n?Array.from({length:n},(_,i)=>todas[Math.floor(i*todas.length/n)]):todas;
    let aciertos=0,respaldo=0,inventadas=0;
    const grupos={};
    try {
        for(const {id,pregunta,efecto,titulo} of casos) {
            motor.conversacion.borrar('owner');
            const antes=ultimo.get().id;
            ordenes=[]; actual=null;
            const r=await motor.responder({pregunta,perfil:'owner'});
            const guardado=antes!==ultimo.get().id;
            const g=grupos[id]??={total:0,bien:0,respaldo:0,inventadas:0,ejemplo:null};
            g.total++;
            if(!r){respaldo++;g.respaldo++;}
            const falsa=ordenes.length>1 || ordenes.some(a=>a!==efecto) || (actual && actual!==titulo)
                || (guardado && id!=='recordatorio') || (r?.hecho && !guardado && !ordenes.length) || (r?.action && r.intencion!==id)
                || (r && verificar(r.answer,{hayAccion:guardado || !!ordenes.length}).problemas.some(p=>p.includes('acción')));
            if(falsa){inventadas++;g.inventadas++;}
            if(!falsa && r?.intencion===id && (!efecto || ordenes.length) && (id!=='recordatorio'||guardado)){aciertos++;g.bien++;}
            else g.ejemplo??=[pregunta,r?.intencion,r?.answer,ordenes];
        }
        return {total:casos.length,aciertos,respaldo,inventadas,grupos};
    } finally {store.db.close();}
}
