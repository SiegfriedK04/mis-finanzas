import {createAiProviders} from '../server/ai-providers.mjs';
import {esquemas,validar} from '../server/asistente/investigar.mjs';
const {cli,refresh}=createAiProviders({store:{getSetting:()=>({})}});
await refresh();
for(const p of cli){
    const inicio=Date.now();
    try{
        const r=await p.ask({ficha:{tipo:'viaje',destino:'Nueva York',ida:'2027-02-10',vuelta:'2027-02-13',viajeros:2},esquema:esquemas.viaje});
        console.log(p.id,'filas',r.datos?.length);
        for(const d of r.datos||[]){
            try{validar('viaje',{datos:[d]});}
            catch{console.log('Fila rechazada',d.clave,typeof d.precio,d.consultado,d.fuente?.startsWith('https://'));}
        }
    }catch(e){console.log(p.id,Date.now()-inicio,'ms',!p.available()?'no disponible':/agotó/.test(e.message)?'tiempo agotado':e instanceof SyntaxError?'JSON inválido':'fallo de CLI');}
}
