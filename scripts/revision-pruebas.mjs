import {readFileSync,appendFileSync,readdirSync,existsSync,writeFileSync} from 'node:fs';
// Las frases reales son privadas (fuera de git): si faltan, se empieza un archivo vacío.
const reales=new URL('../tests/frases-reales.mjs',import.meta.url);
if (!existsSync(reales)) writeFileSync(reales,'export const frases=[];\n');
const {frases}=await import(reales);
const dir=new URL('../revisiones/',import.meta.url);
const archivos=readdirSync(dir).filter(n=>/^asistente-\d{4}-\d\d-\d\d.*\.md$/.test(n)).sort();
const conocidas=new Set(frases.map(c=>c.pregunta));
let nuevas='', cantidad=0;
for (const nombre of process.argv.includes('--todas') ? archivos.filter(n=>n>='asistente-2026-12-12') : archivos.slice(-1)) {
    const seccion=readFileSync(new URL(nombre,dir),'utf8').split(/^## .*👎.*$/m)[1]?.split(/^## /m)[0] || '';
    for (const bloque of seccion.split(/^- \*\*/m)) {
        const pregunta=bloque.match(/- Pregunta: (.+)/)?.[1].trim();
        if (!pregunta || conocidas.has(pregunta)) continue;
        conocidas.add(pregunta);
        cantidad++;
        const nota=bloque.match(/- Esperabas: (.+)/)?.[1].replace(/\d[\d,.]*\s*\$|\$\s*[\d,.]+/g,'[monto]').replace(/[\u2028\u2029]/g,' ');
        nuevas+=(nota?'// Esperabas: '+nota+'\n':'')+'frases.push('+JSON.stringify({pregunta,pendiente:true})+');\n';
    }
}
if (nuevas) appendFileSync(reales,'\n'+nuevas);
console.log('Frases nuevas pendientes:',cantidad);
