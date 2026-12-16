import corpus from '../../conocimiento/frases/corpus.json' with {type:'json'};
import { normalizar } from './normalizar.mjs';
import { limpiar } from './texto.mjs';

export { corpus };
export const intenciones = Object.fromEntries(corpus.map(f=>[f.intencion,f.nombre]));
export const clave = texto => limpiar(normalizar(texto.slice(0,800)).texto);
function gramas(t) {
    const f = new Map();
    t = ' '+t+' ';
    for (let n=3;n<=5;n++) for (let i=n;i<=t.length;i++) {
        const g=t.slice(i-n,i);
        f.set(g,(f.get(g)||0)+1);
    }
    return f;
}

// Índice invertido. Cada frase normalizada vota una sola vez, aunque tenga muchas cortesías.
export function crearIndice(filas) {
    const docs = new Map(), indice = new Map();
    for (const {texto,intencion} of filas) {
        const t=clave(texto);
        if (t && Object.hasOwn(intenciones,intencion)) docs.set(t,intencion);
    }
    const ids=[...docs.values()], normas=new Float64Array(ids.length);
    let i=0;
    for (const t of docs.keys()) {
        for (const [g,f] of gramas(t)) {
            if (!indice.has(g)) indice.set(g,{pares:[]});
            indice.get(g).pares.push(i,1+Math.log(f));
        }
        i++;
    }
    for (const p of indice.values()) {
        p.idf=1+Math.log((1+ids.length)/(1+p.pares.length/2));
        for (let j=0;j<p.pares.length;j+=2) {
            p.pares[j+1]*=p.idf;
            normas[p.pares[j]]+=p.pares[j+1]**2;
        }
    }
    const puntos=new Float64Array(ids.length);
    return function clasificar(texto) {
        const t=clave(texto);
        puntos.fill(0);
        let norma=0;
        for (const [g,f] of gramas(t)) {
            const p=indice.get(g);
            const peso=(1+Math.log(f))*(p?.idf ?? 1+Math.log(1+ids.length));
            norma+=peso*peso;
            if (p) for (let j=0;j<p.pares.length;j+=2) puntos[p.pares[j]]+=peso*p.pares[j+1];
        }
        const vecinos=[];
        for (let i=0;i<ids.length;i++) if (puntos[i]) {
            const s=puntos[i]/Math.sqrt(norma*normas[i]);
            if (vecinos.length===5 && s<=vecinos[4].s) continue;
            vecinos.push({id:ids[i],s});
            vecinos.sort((a,b)=>b.s-a.s);
            if (vecinos.length>5) vecinos.pop();
        }
        const votos=new Map();
        for (const {id,s} of vecinos) votos.set(id,(votos.get(id)||0)+s**4);
        const [primera,segunda]=[...votos.keys()].sort((a,b)=>votos.get(b)-votos.get(a));
        const intencion=docs.get(t)||primera;
        const confianza=Math.min(1,vecinos.find(v=>v.id===intencion)?.s||0);
        const rival=vecinos.find(v=>v.id!==intencion)?.s||0;
        const nivel=confianza>=0.78 && confianza-rival>=0.09 || docs.has(t) ? 'alta' : confianza>=0.27 ? 'media':'baja';
        return {intencion,segunda,confianza,nivel};
    };
}

let base;
export const indiceBase = () => base ??= crearIndice(corpus);

// Partición reproducible por grupo para que el mismo texto normalizado nunca cruce de lado.
export function evaluarReserva() {
    const grupos=new Map();
    for (const f of corpus) {
        const t=clave(f.texto);
        if (!grupos.has(t)) grupos.set(t,[]);
        grupos.get(t).push(f);
    }
    let seed=20261215;
    const listas=[...grupos.values()];
    for(let i=listas.length-1;i>0;i--) {
        const j=(seed=Math.imul(1664525,seed)+1013904223>>>0)%(i+1);
        [listas[i],listas[j]]=[listas[j],listas[i]];
    }
    const prueba=[],entreno=[];
    for (const id of Object.keys(intenciones)) {
        const limite=prueba.length+Math.floor(corpus.filter(f=>f.intencion===id).length/5);
        for (const g of listas) if (g[0].intencion===id)
            (prueba.length+g.length<=limite?prueba:entreno).push(...g);
    }
    const clasificar=crearIndice(entreno);
    const porIntencion=Object.entries(intenciones).map(([intencion,nombre])=>({intencion,nombre,total:0,acertadas:0}));
    let acertadas=0,bajas=0;
    for (const f of prueba) {
        const p=porIntencion.find(p=>p.intencion===f.intencion);
        p.total++;
        const r=clasificar(f.texto);
        if (r.nivel==='baja') bajas++;
        else if (r.intencion===f.intencion) { acertadas++; p.acertadas++; }
    }
    return {total:prueba.length,acertadas,bajas,porIntencion,porcentaje:+(100*acertadas/prueba.length).toFixed(2)};
}
