import {openStore} from '../server/db.mjs';
import {createAiProviders} from '../server/ai-providers.mjs';
import {createAiRouter} from '../server/ai-router.mjs';
import {crearInterprete,entrada} from '../server/asistente/interprete.mjs';

const store=openStore(':memory:');
const {cli,refresh}=createAiProviders({store});
await refresh();
const router=createAiRouter({store,registroLento:{}});
let uso;
const interpretar=crearInterprete({store,cli,log:r=>{uso=r;router.log(r);}});
const equipos=[{name:'Ultron',actions:[{id:'fan',options:['LOW','MID','HIGH']}]},{name:'TV',actions:[{id:'power_on'}]}];
console.log('Disponibles',cli.filter(p=>p.available()).map(p=>p.id));
for (const frase of ['Pon Ultron en velocidad baja','Baja el volumen de Echo Dot','Reproduce Golden de K-Pop','Luego de esa canción, reproduce una de Justin Bieber','Casita, ¿la televisión está en sentido?']) {
    uso=null;
    const r=await interpretar('prueba',entrada(frase,{echos:['Echo Dot'],musica:{cancion:'Golden'}},equipos));
    console.log(frase,uso?.provider||'sin proveedor',uso?.ms??0,'ms',uso?.tokens??'sin dato','tokens',r.orden||r.answer);
}
store.db.close();
