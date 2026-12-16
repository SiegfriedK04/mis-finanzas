import { resumenRevision } from './revision.mjs';
import { leerPanel } from './aprendizaje.mjs';

export function reporteSemanal({db,aprendizaje,now=Date.now}) {
    const perfil = 'owner', dias = 7;
    const panel = aprendizaje ? aprendizaje.panel(perfil,dias) : leerPanel(db,now,perfil,dias);
    const revision = resumenRevision({db,now,dias,perfil});
    const cobertura = panel.total ? 'Casita respondió el '+panel.porcentajeMotor+' % ('+panel.motor+' de '+panel.total+').' : 'Sin consultas esta semana.';
    const medida=aprendizaje?.cobertura?.();
    const detalle=medida ? ' Corpus: '+medida.porcentaje+' %. Reglas: '+medida.semana.reglas+', clasificador: '+medida.semana.clasificador+', respaldo: '+medida.semana.respaldo+'.' : '';
    const resumen = cobertura+detalle+' Sin entender: '+panel.noEntendidas.length+'. 👎: '+revision.marcadas+'. Otro modelo: '+revision.otroModelo+'.';
    return { resumen, texto:resumen+'\n\n'+revision.texto };
}

// Se aprovecha el reloj de los recordatorios. Solo el envío usa la red.
export function avisoSemanal({store,notifier,aprendizaje,now=Date.now}) {
    let ultimo, enviando = false;
    const clave = 'asistente:ultimoReporte';
    return async function revisar() {
        const local = new Date(now()-5*3600000);
        if (local.getUTCDay()!==1 || local.getUTCHours()<8 || local.getUTCHours()>=12 || enviando) return;
        const fecha = local.toISOString().slice(0,10);
        ultimo ??= store.getSetting(clave,'');
        if (ultimo===fecha) return;
        enviando = true;
        try {
            const {resumen} = store.asProfile('owner',()=>reporteSemanal({db:store.db,aprendizaje,now}));
            await notifier.notify('asistente',{profiles:['owner'],title:'Reporte semanal del asistente',
                body:resumen,tag:'asistente-semana-'+fecha,url:'/#asistente'});
            store.setSetting(clave,fecha);
            ultimo = fecha;
        } finally { enviando = false; }
    };
}
