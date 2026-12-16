import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { crearReglas } from '../server/asistente/reglas.mjs';
import { corpus,intenciones } from '../server/asistente/clasificador.mjs';

// Simulación aislada. Una aclaración local cuenta para cobertura, no para exactitud de intención.
export async function medirCobertura() {
    const store=openStore(':memory:');
    const fuentes={devices:{entities:async()=>[]},pronostico:async()=>'Sol',sistema:{snapshot:async()=>({})},red:{snapshot:()=>({}),events:()=>[]}};
    const motor=crearMotor({store,fuentes,now:()=>Date.UTC(2026,11,15,16)});
    const local=crearReglas({store,motor,motorActivo:()=>true,entertainment:async()=>null,activo:()=>false});
    const grupos=Object.fromEntries(Object.entries(intenciones).map(([intencion,nombre])=>[intencion,{intencion,nombre,total:0,acertadas:0}]));
    let acertadas=0,clasificador=0,inventadas=0;
    try {
        for (const {texto,intencion} of corpus) {
            const g=grupos[intencion], registro={};
            g.total++;
            motor.borrarContexto('owner');
            const r=await store.asProfile('owner',()=>local({question:texto,profile:'owner',registro}));
            if (r?.answer) {g.acertadas++; acertadas++;}
            if (registro.clasificador) clasificador++;
            if ((r?.hecho || r?.action?.done) && r.intencion!==intencion) {
                if (inventadas<5) console.error('Acción inesperada',texto,r.intencion,intencion);
                inventadas++;
            }
        }
        return {total:corpus.length,acertadas,clasificador,inventadas,porcentaje:+(100*acertadas/corpus.length).toFixed(2),porIntencion:Object.values(grupos)};
    } finally {store.db.close();}
}
