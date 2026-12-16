// Cada motor tiene su propio reloj y sus propios perfiles.
export function crearDialogo(now=Date.now) {
    const estados=new Map();
    const olvidar=perfil=>estados.delete(perfil);
    function leer(perfil) {
        const e=estados.get(perfil);
        if (!e || e.hasta<=now()) {
            olvidar(perfil);
            return {tema:'otro',turnos:[],pendiente:null};
        }
        if (e.pendiente?.hasta<=now()) e.pendiente=null;
        return e;
    }
    function anotar(perfil,{turno,...datos}) {
        const e=leer(perfil);
        Object.assign(e,datos,{hasta:now()+600000});
        if(turno) e.turnos=[...e.turnos,turno].slice(-6);
        estados.set(perfil,e);
        return e;
    }
    function preguntar(perfil,p) {
        return anotar(perfil,{pendiente:{hasta:now()+600000,...p}}).pendiente;
    }
    function resolver(perfil) {
        const e=leer(perfil), p=e.pendiente;
        e.pendiente=null;
        return p;
    }
    return {leer,anotar,preguntar,resolver,olvidar};
}
export const {leer,anotar,preguntar,resolver,olvidar}=crearDialogo();
