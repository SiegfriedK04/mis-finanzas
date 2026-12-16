import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { corpus, crearIndice, indiceBase, intenciones, evaluarReserva } from './clasificador.mjs';

export const versionCorpus=()=>createHash('sha256').update(JSON.stringify(corpus)).digest('hex');
const archivo=new URL('../../conocimiento/cobertura-frases.json',import.meta.url);
let medida; // El corpus importado es inmutable hasta que se reinicia el proceso.
const dia=86400000;
export function crearPropuestas(db, now=Date.now) {
    db.exec(`CREATE TABLE IF NOT EXISTS ai_vocab_propuesta(
        id INTEGER PRIMARY KEY AUTOINCREMENT, profile TEXT NOT NULL, texto TEXT NOT NULL COLLATE NOCASE,
        intencion TEXT NOT NULL, origen TEXT NOT NULL, confianza REAL NOT NULL,
        estado TEXT NOT NULL DEFAULT 'pendiente', creada INTEGER NOT NULL, resuelta INTEGER,
        UNIQUE(profile,texto));
        CREATE TABLE IF NOT EXISTS ai_vocab_uso(fecha INTEGER, via TEXT, cantidad INTEGER, PRIMARY KEY(fecha,via));`);
    const pendientes=()=>db.prepare("SELECT count(*) n FROM ai_vocab_propuesta WHERE estado='pendiente'").get().n;
    function limpiar() {
        db.prepare('DELETE FROM ai_vocab_uso WHERE fecha<?').run(now()-60*dia);
    }
    db.prepare("UPDATE ai_vocab_propuesta SET estado='descartada', resuelta=? WHERE estado='pendiente'").run(now());
    limpiar();
    // Los ejemplos privados nunca se mezclan entre perfiles. Solo se comparten etiquetas aprobadas.
    const indices=new Map();
    function indicePerfil(profile) {
        const ultimo=db.prepare('SELECT count(*) || char(45) || coalesce(max(id),0) id FROM ai_ejemplo WHERE profile=?').get(profile).id;
        let local=indices.get(profile);
        if (!local || local.ultimo!==ultimo) {
            const filas=db.prepare(`SELECT frase texto,intent intencion FROM ai_ejemplo WHERE profile=?
                UNION ALL SELECT texto,intencion FROM ai_vocab_propuesta WHERE estado='aprobada'`).all(profile);
            local={ultimo,indice:filas.length ? crearIndice(filas):null};
            indices.set(profile,local);
        }
        return local.indice;
    }
    for (const profile of ['owner','member']) indicePerfil(profile);
    function clasificar(profile,texto) {
        const base=indiceBase()(texto);
        const extra=indicePerfil(profile)?.(texto);
        return extra && extra.confianza>=base.confianza-1e-8 && extra.intencion ? extra:base;
    }
    function proponer() {} // Se conserva la interfaz para los consumidores del motor.
    function listar() { return {propuestas:[],intenciones,total:0}; }
    function resolver(id,{accion,intencion}) {
        if (!['aprobar','rechazar'].includes(accion) || (intencion!==undefined && (typeof intencion!=='string' || !Object.hasOwn(intenciones,intencion))))
            throw Error('Acción o intención desconocida.');
        limpiar();
        const aprobar=accion==='aprobar';
        const r=db.prepare(`UPDATE ai_vocab_propuesta SET estado=?,resuelta=?,intencion=coalesce(?,intencion)
            WHERE id=? AND estado='pendiente'`).run(aprobar?'aprobada':'rechazada',now(),intencion??null,id);
        if (!r.changes) throw Error('La propuesta ya no está pendiente.');
        if (aprobar) indices.clear();
        return {ok:true,pendientes:pendientes()};
    }
    const fecha=()=>Math.floor((now()-5*3600000)/dia);
    function contar(via) {
        db.prepare(`INSERT INTO ai_vocab_uso VALUES(?,?,1) ON CONFLICT(fecha,via)
            DO UPDATE SET cantidad=cantidad+1`).run(fecha(),via);
    }
    function cobertura() {
        limpiar();
        if (!medida && existsSync(archivo)) {
            const cache=JSON.parse(readFileSync(archivo,'utf8'));
            if (cache.version===versionCorpus()) medida=cache.medida;
        }
        medida??=evaluarReserva();
        const semana={reglas:0,clasificador:0,respaldo:0};
        for (const r of db.prepare('SELECT via,sum(cantidad) n FROM ai_vocab_uso WHERE fecha BETWEEN ? AND ? GROUP BY via').all(fecha()-6,fecha()))
            semana[r.via]=r.n;
        return {...medida,semana,actualizado:now()};
    }
    function admitir(profile,texto,id) {
        if (typeof texto!=='string' || !Object.hasOwn(intenciones,id)) return false;
        const r=clasificar(profile,texto);
        return r.nivel!=='baja' && [r.intencion,r.segunda].includes(id);
    }
    // Ante una etiqueta corregida se conservan los ejemplos históricos del perfil.
    function vigente(profile,texto,intencion) {
        if (!intencion) return null;
        const r=indicePerfil(profile)?.(texto);
        return r?.confianza>0.999999 && r.intencion!==intencion ? null:intencion;
    }
    return {clasificar,proponer,listar,resolver,contar,cobertura,admitir,vigente};
}
