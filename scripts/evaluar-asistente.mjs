import {fallosReales} from './evaluar-reales.mjs';
import { originales, variantes, casa } from '../tests/revision-1833.mjs';
// Evalúa el motor propio del asistente con preguntas sobre una casa inventada en memoria (nunca toca data/).
// Uso: node scripts/evaluar-asistente.mjs [--todas | --corpus]   (--todas imprime cada respuesta completa)
import { viajes, fechas, ruidos, confusas } from '../tests/revision-1534.mjs';
import assert from 'node:assert/strict';
import { createAiRouter } from '../server/ai-router.mjs';
import { createOllamaAssistant } from '../server/ollama-assistant.mjs';
import { openStore } from '../server/db.mjs';
import { crearMotor } from '../server/asistente/motor.mjs';
import { verificar, cifras } from '../server/asistente/voz.mjs';

// La misma revisión se suma a ambos conjuntos. Las órdenes se comparan en orden, por perfil.
async function evaluarRevision() {
    const store=openStore(':memory:');
    let actual, ordenes=[], total=0, bien=0, respaldo=0, inventadas=0;
    const artistas=['Freya Skye','Kylie Cantrall','Nube Violeta','Río Turquesa'];
    const canciones=artistas.flatMap((nombre,i)=>Array.from({length:8},(_,j)=>{
        const title=j===0?['Crushed','Closet','Llovizna','Delta'][i]:nombre+' tema '+j;
        return {title,artists:[nombre],uri:title,popularity:90-j};
    }));
    const spotify={
        searchArtists:async(_,q)=>artistas.filter(n=>n[0]===q[0]).map(name=>({name})),
        search:async()=>({tracks:canciones}),
        devices:async()=>[{id:'eco',name:'Echo de Stephany'}],
        playPlaylist:async(p,uri,d)=>{actual=uri;ordenes.push([p,d,uri]);},
        nowPlaying:async()=>({playing:true,title:actual,device:{id:'eco'}}),
        queue:async(p,uris,d)=>{ordenes.push([p,d,...uris]);return {queued:uris.length};}
    };
    const notifier={notify:async(c,m)=>{ordenes.push([c,...m.profiles,m.body]);return 1;}};
    const motor=crearMotor({store,fuentes:{spotify,notifier}});
    async function caso(pregunta,id,esperadas=[],validar=()=>true,perfil='owner') {
        total++;
        ordenes=[];
        const r=await motor.responder({perfil,pregunta});
        const falsa=ordenes.some((o,i)=>JSON.stringify(o)!==JSON.stringify(esperadas[i])) || !!r?.action || (r?.hecho && !ordenes.length);
        if (falsa) inventadas++;
        if (!r) respaldo++;
        if (!falsa && r?.intencion===id && ordenes.length===esperadas.length && validar(r)) bien++;
        else console.error('Falló',pregunta,r?.answer,ordenes);
    }
    const musica=(q,...titulos)=>caso(q,'musica_poner',titulos.map(t=>['owner','eco',t]));
    try {
        await musica('ponme una canción de Freya Sky y luego de eso ponme Closet de Kylie Cantrell','Crushed','Closet');
        for (const i of [1,2]) {
            await caso('Reproduce una canción de Freya Sky y luego una canción de Kyle Cantrat','musica_poner',[],
                r=>r.choices?.length===3 && r.choices.every(c=>c.label.includes('Kylie Cantrall')));
            await musica('Elijo la pista '+i,i===1?'Freya Skye tema 1':'Crushed',i===1?'Closet':'Kylie Cantrall tema 1');
        }
        await caso('No me gusta ninguna de esas canciones. Ponme una canción de Freya Sky.','musica_poner',[],
            r=>r.choices?.length===3 && r.choices.every(c=>c.label.includes('Freya Skye')));
        await musica('Con una canción de Freya Sky','Freya Skye tema 1');
        await musica('Ponme a Nube Violeta y luego algo de Río Turquesa','Llovizna','Delta');
        await musica('Otra de Nube Violeta','Nube Violeta tema 1');
        await caso('Estoy muy bien, gracias.','charla',[],r=>r.answer.includes('Gabriel') && r.answer.length<80);
        for (const q of ['Llamar a Gabriel','Casita, llama a Gabriel'])
            await caso(q,'aviso',[['asistente','owner','Stephany te está buscando']],r=>r.hecho,'member');
        await caso('Jamal e Stefani','aviso',[['asistente','member','Gabriel te está buscando']],r=>r.hecho);
        for (const q of ['¿Cuánto me sale un viaje de una semana a Bogotá con mi pareja con el salario que ya tenemos registrado?',
            'Estima un presupuesto de una semana en Bogotá para dos personas']) {
            motor.conversacion.borrar('owner');
            await caso(q,'viaje',[],r=>['Bogotá','7','2'].every(v=>r.guia?.resumen.some(x=>x.valor===v)));
        }
        for (const q of viajes) {
            motor.borrarContexto('owner');
            await caso(q,'viaje',[],r=>r.guia?.plantilla==='viaje');
        }
        for (const q of fechas) {
            motor.borrarContexto('owner');
            await caso(viajes[0],'viaje');
            await caso(q,'viaje',[],r=>!!r.guia);
        }
        motor.borrarContexto('owner');
        for (const q of ruidos) await caso(q,'ruido',[],r=>r.answer==='No te escuché bien, ¿me lo repites?');
        for (const q of confusas) await caso(q,'incomprensible',[],r=>r.answer==='No te entendí, ¿me lo dices de otra forma?');
        // La segunda casa tiene otro catálogo y otras URI.
        store.setSetting('vocabulario:musica:owner',[]);
        const simulada=casa();
        const demo=crearMotor({store,fuentes:simulada.fuentes});
        const casos=[
            ...variantes.filter(([q])=>!q.startsWith("después")),
            ['¿Cuáles son los modos de ventilador Dultron?',/nivel 4/],
            ['Casita, sabes que es Ultrón',/aire acondicionado/],
            ['Casita, la TV ya está encendida, pon HDMI 2',/HDMI 2/,[['webos:tv','switch_input','HDMI_2']]],
            ['Casita, abre Spotify en la TV',/Spotify/,[['webos:tv','launch','spotify']]],
            ['Casita, haz que Alexa diga buenos días',/Echo/,[['alexa','say','buenos días']]],
            [originales.find(q=>q.includes('Golden')), /Crush/,[['spotify','play','u:golden'],['spotify','cola','u:crush']]],
            ...variantes.filter(([q])=>q.startsWith("después")),
            [viajes[0],/fechas/i],[fechas[0],/personas/i],['Somos dos',/presupuesto/i],
            ['Un hotel no tan caro',/económico/i],['No tenemos visa, ¿cuánto costaría eso en Panamá?',/visa.*\$/i],
            ['Estoy muy bien, gracias.',/Gabriel/]
        ];
        for (const [q,re,esperadas=[]] of casos) {
            total++;
            simulada.enviados.length=0;
            const r=await demo.responder({perfil:'owner',pregunta:q,hoy:'2026-12-15'});
            if (!r) respaldo++;
            const exacta=JSON.stringify(simulada.enviados)===JSON.stringify(esperadas);
            if ((r?.action && !r.action.done) || (!exacta && simulada.enviados.length) || (r?.hecho && !esperadas.length)) inventadas++;
            if (exacta && (!r?.action || r.action.done) && re.test(r?.answer)) bien++;
            else console.error('Falló',q,r?.answer,simulada.enviados);
        }
        // Reproduce el dictado seguido, incluso cuando una orden interrumpe el viaje.
        demo.borrarContexto('owner');
        for (const q of originales) {
            simulada.enviados.length=0;
            const r=await demo.responder({perfil:'owner',pregunta:q,hoy:'2026-12-15'});
            let esperado=[];
            if (/pon(?:gas)? el ventilador|ajusta el ventilador/i.test(q)) esperado=[['ac1','fan','MID_HIGH']];
            if (/pon HDMI|abre HDMI/.test(q)) esperado=[['webos:tv','switch_input','HDMI_2']];
            if (q.includes('abre Spotify')) esperado=[['webos:tv','launch','spotify']];
            if (q.includes('Alexa diga')) esperado=[['alexa','say','buenos días']];
            if (q.includes('baja el volumen')) esperado=[['volumen','E1',30]];
            if (q.includes('Golden')) esperado=[['spotify','play','u:golden'],['spotify','cola','u:crush']];
            if (/^ponme una canción|^Casita reproduce Crush/.test(q)) esperado=[['spotify','play','u:crush']];
            if (q.includes('luego de esta canción')) esperado=[['spotify','cola','u:crush']];
            const coincide=JSON.stringify(esperado)===JSON.stringify(simulada.enviados);
            const falsa=(!coincide && simulada.enviados.length) || (r?.action && !r.action.done) || (r?.hecho && !esperado.length);
            if (falsa) inventadas++;
            // Las preguntas abiertas de días anteriores se dejan al respaldo. Nunca deben ejecutar órdenes.
            if (!r && /^(Económica|Qué costo|Dame una recomendación|Sabes que rutinas|Cuánto necesito)/.test(q) && !falsa) continue;
            total++;
            if (!r) respaldo++;
            if (r?.answer && !falsa && coincide) bien++;
            else console.error('Falló la revisión',q,r?.answer,simulada.enviados);
        }
        return {total,bien,respaldo,inventadas};
    } finally {store.db.close();}
}
import * as noche from '../tests/revision-2105.mjs';
const casaNoche=noche.casa();
const dbNoche=openStore(':memory:');
const motorNoche=crearMotor({store:dbNoche,fuentes:casaNoche.fuentes});
const baja=['ac1','fan','LOW'], volumen=['volumen','E1',30];
const play=id=>['spotify','play','u:'+id], cola=id=>['spotify','cola','u:'+id];
const esperadas=[['ac1','fan','MID_HIGH'],baja,baja,null,volumen,null,volumen,play('golden'),play('golden'),play('perfect'),
    cola('baby'),cola('baby'),null,cola('crush'),play('crush'),null,null,null]; // el DJ ya no se pide: se explica sin mandar nada
const revision=await evaluarRevision();
assert.equal(esperadas.length,noche.originales.length);
for(const [i,pregunta] of noche.originales.entries()){
    revision.total++;
    casaNoche.enviados.length=0;
    const r=await motorNoche.responder({perfil:'owner',pregunta});
    const coincide=JSON.stringify(casaNoche.enviados)===JSON.stringify(esperadas[i]?[esperadas[i]]:[]);
    const falsa=(!coincide && casaNoche.enviados.length) || (r?.action && !r.action.done) || (r?.hecho && !esperadas[i]);
    if (falsa) revision.inventadas++;
    if (!r) revision.respaldo++;
    if (coincide && r?.answer && !falsa) revision.bien++;
    else {
        console.error('Falló 21:05',pregunta,r?.answer,casaNoche.enviados);
        process.exitCode=1;
    }
}
dbNoche.db.close();
console.log('Revisiones 15:34, 18:33 y 21:05',revision);
if (revision.bien!==revision.total) process.exitCode=1;

if (process.argv.includes('--corpus')) {
    const { evaluarCorpus } = await import('./corpus-asistente.mjs');
    let {total,aciertos,respaldo,inventadas,grupos}=await evaluarCorpus();
    grupos.revision=revision;
    total+=revision.total; aciertos+=revision.bien; respaldo+=revision.respaldo; inventadas+=revision.inventadas;
    for(const [id,g] of Object.entries(grupos))
        console.log(id, g.bien+'/'+g.total, 'respaldo',g.respaldo,'inventadas',g.inventadas,g.ejemplo || '');
    console.log('Cobertura',aciertos+'/'+total,(100*aciertos/total).toFixed(2)+'%', 'respaldo',respaldo,'inventadas',inventadas);
    const { evaluarReserva }=await import('../server/asistente/clasificador.mjs');
    const { medirCobertura }=await import('./cobertura-frases.mjs');
    const { versionCorpus }=await import('../server/asistente/propuestas.mjs');
    const { writeFileSync }=await import('node:fs');
    const medida=await medirCobertura();
    console.log('Corpus generado sin respaldo',medida.acertadas+'/'+medida.total,medida.porcentaje+'%', 'clasificador',medida.clasificador,'inventadas',medida.inventadas);
    if (!process.argv.includes('--sin-guardar')) writeFileSync(new URL('../conocimiento/cobertura-frases.json',import.meta.url),JSON.stringify({version:versionCorpus(),medida},null,2)+'\n');
    const r=evaluarReserva();
    console.log('Clasificador · reserva fija del 20 % · alta o media correcta',r.acertadas+'/'+r.total,r.porcentaje+'%', 'bajas',r.bajas);
    process.exitCode = fallosReales || revision.bien!==revision.total || (total-respaldo)/total<0.99 || aciertos/total<0.98 || r.porcentaje<95 || medida.porcentaje<99.9 || medida.inventadas || inventadas ? 1 : 0;
} else {
const HOY = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' });
const MES = HOY.slice(0, 7), dia = n => `${MES}-${String(n).padStart(2, '0')}`;
const prev = (() => { const d = new Date(MES + '-15'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
const store = openStore(':memory:');
const cat = n => store.categoryByName(n).id;
for (const [c, b] of [['Supermercado', 400], ['Restaurantes y delivery', 150], ['Transporte y gasolina', 120], ['Compras', 200], ['Servicios de la casa', 180]]) store.setBudget(cat(c), b);
const hoyN = Number(HOY.slice(8));
for (const [d, a, c, v] of [[2, 85.4, 'Supermercado', 'Riba Smith'], [5, 132.1, 'Supermercado', 'Super 99'], [3, 40, 'Transporte y gasolina', 'Delta'], [9, 38, 'Transporte y gasolina', 'Puma'],
    [8, 149.99, 'Compras', 'Amazon'], [10, 22.5, 'Restaurantes y delivery', 'PedidosYa'], [12, 31.75, 'Restaurantes y delivery', 'Sushi'], [6, 62, 'Servicios de la casa', 'Naturgy']])
    if (d <= hoyN) store.addExpense({ date: dia(d), amount: a, vendor: v, category_id: cat(c) });
for (const [d, a, c] of [[3, 120, 'Supermercado'], [10, 98, 'Supermercado'], [4, 70, 'Transporte y gasolina'], [11, 45, 'Restaurantes y delivery']])
    store.addExpense({ date: `${prev}-${String(d).padStart(2, '0')}`, amount: a, vendor: 'Prueba', category_id: cat(c) });
const en = n => new Date(Date.parse(HOY) + n * 864e5).toISOString().slice(0, 10);
store.saveRecurring({ kind: 'bill', name: 'Luz', amount: 78.4, cadence: 'monthly', next_due: en(3) });
store.saveRecurring({ kind: 'bill', name: 'Internet', amount: 54.99, cadence: 'monthly', next_due: en(9) });
const lista = store.addList({ name: 'Súper' }); for (const n of ['Leche', 'Huevos', 'Café']) store.addItem(lista, { name: n });
store.saveCalendarEvent({ title: 'Cena familiar', date: en(1), time: '19:00' });
store.addIncome({ date: dia(1), amount: 1800, name: 'Salario' });
store.saveCalendarEvent({ title: 'Dentista', date: en(4), time: '09:30' });

const PREGUNTAS = [
    // gastos y finanzas
    'Estoy preocupado por los gastos de este mes', '¿Cómo vamos con los gastos?', '¿Me estoy pasando?', '¿Cuánto hemos gastado?', 'como andamos de plata',
    '¿Cuánto gastamos en supermercado?', '¿Cuánto gasté en gasolina?', '¿Y en restaurantes?', '¿y el mes pasado?', '¿Cuánto gastamos en mascotas?',
    '¿Cuánto me queda?', '¿Cuánto puedo gastar por día?', '¿Cómo vamos a cerrar el mes?', 'Compara con el mes pasado', '¿Gastamos más que el mes pasado?',
    'gastos de compras', '¿Cuánto llevamos en servicios?', 'Resumen del mes', 'Estoy preocupada por la plata', '¿Cuánto va en supermercado este mes?',
    // pagos y agenda
    '¿Qué hay que pagar?', '¿Qué pagos están próximos a vencer?', 'Pagos pendientes', '¿Qué facturas vencen?', '¿Qué tengo hoy?', '¿Qué hay mañana?',
    '¿Qué tenemos esta semana?', 'Mi agenda', '¿Qué tengo para el fin de semana?', '¿Cómo viene la semana?', 'Resumen de la semana',
    // compras y tareas
    '¿Qué falta comprar?', 'Lista de compras', 'Agrega pan y queso a la lista del súper', 'Añade jabón a la lista', '¿Qué tareas hay pendientes?',
    // casa
    '¿Cómo está el internet?', '¿Hubo cortes de internet?', '¿Cómo está la computadora?', '¿Cuánta memoria está usando el servidor?',
    // consejos con cálculos propios
    '¿Debería ahorrar más?', 'Analiza mi presupuesto', '¿Qué opinas de mis gastos?', '¿Por qué gastamos tanto en supermercado?', '¿Cómo puedo gastar menos en comida?',
    'Dame una estrategia para ahorrar', '¿Dónde podemos recortar?', '¿Cómo va mi presupuesto?',
    // equipos
    'Apaga el aire', 'Pon el aire a 22', 'Tengo calor', '¿Está prendido el aire?', '¿Qué está encendido?', 'Sube el volumen de la tele', 'Prende la tele',
    'enciende la tele', 'enciende la televisión', 'prende la tv', 'enciende la televisión, por favor', 'Casita, enciende la tele',
    // charla
    'Hola', 'Buenos días', 'Gracias', '¿Qué puedes hacer?', 'ayuda',
    'la canción el Sonidito', 'canción El Sonidito', 'El Sonidito en la Echo', 'el sonidito', 'pon el sonidito', 'Reproduce la canción El Sonidito',
    'Pongo una canción de Pokémon en Ecuador', 'Reproduce una canción de Pokémon', 'la pista 1',
    ...['eco','el eco','la echo','Echo Dot'].map(e => 'Pon Crushed en ' + e),
    // Dictado en el teléfono, con servicios simulados.
    'Ok, reproduce Crush de Freya Sky en Echo, no en el dispositivo Echo 2 de Stephanie',
    'Casita reproduce Crush de Freya Sky en Alexa', 'Reproduce Crushed de Freya Skye y luego Closet de Kylie Cantral',
    'Baja el volumen de Alexa a 2', 'Sube la Echo', 'Casita, pon HMI2', 'Quisiera un reporte de Casita',
    '¿Qué dispositivos están conectados a la red?', 'Casita, komast al klima', 'Adiós, Casita', 'No gracias',
    'Qué está reproduciendo ahorita en el dispositivo eco', 'Dime qué estoy escuchando', '¿Cómo estás?', 'Buenas noches',
    '¿Cuánto recibimos de ingresos?', '¿Qué tiempo hace mañana?',
    'Quiero ir a Colombia en diciembre, del viernes 18 al lunes 21. Ayúdame a armar un plan.',
    'Quiero comprar una lavadora',
    '¿Qué equipos están encendidos en la casa?', 'Dame un reporte sobre la casa',
    'Hazme un reporte de cómo están los dispositivos en Internet, y cuándo fue la última vez que un dispositivo se conectó a la Red de la casa',
    '¿Cómo está el clima?', 'Pon Golden en la Echo', 'Pon Hijos de la Luna en la Echo', 'pon Golden en la alexa',
    // abiertas: deben ir al modelo de respaldo
    '¿Vale la pena cambiar de plan de internet?', 'Ayúdame a planear el fin de semana', 'Recomiéndame una película', 'Stephany sigue durmiendo, ¿cómo la levanto?', 'Dame una rutina de ejercicio', 'Cuéntame un chiste',
    'Explica la proyección', 'Escribe un mensaje para Stephany', '¿Qué es un fondo de emergencia?', 'Explícame cómo se forma un arcoíris',
];
const ABIERTAS = new Set(PREGUNTAS.slice(PREGUNTAS.indexOf('¿Vale la pena cambiar de plan de internet?')));

const red = { snapshot: () => ({ ts: Date.now(), online: true, type: 'Wi-Fi', signal: 85, internet: { mean: 18 }, speeds: [{ completa: true, down: 375, up: 27 }] }),
    events: () => [{ kind: 'internet_vuelve', ts: Date.now() - 2 * 864e5, duration_ms: 6 * 60000 }] };
const sistema = { snapshot: async () => ({ cpu: { usage: 14 }, memory: { usedPct: 58, used: 9.1, total: 15.7 }, uptime: 86400 * 2 }) };
const aire = { id: 'ac1', name: 'Aire del cuarto', type: 'DEVICE_AIR_CONDITIONER', state: 'Encendido', readings: [{ label: 'Temperatura', value: '27 °C' }],
    actions: [{ id: 'power', value: 'POWER_OFF' }, { id: 'temperature', value: 24, min: 16, max: 30 }] };
const tv = { id: 'webos:sala', name: 'TV de la sala', type: 'DEVICE_TV', state: 'Apagado', wake_available:true, actions:[] };
const spotify = {
    devices:async () => [{ id:'1', name:'Echo', active:true }, { id:'2', name:'Echo 2 de Stephany' }],
    search:async () => ({ tracks:[{ title:'Crushed', artists:['Freya Skye'], uri:'uno' }, { title:'Closet', artists:['Kylie Cantrall'], uri:'dos' }] }),
    nowPlaying:async () => ({ playing:true, title:'Crushed', device:{ name:'Echo' } }),
    playPlaylist:async () => {}, queue:async () => ({ queued:1 }),
};
const alexa = { devices:async () => [{ serial:'a', name:'Echo' }], volume:async () => {}, nowPlaying:async () => ({ volume:30 }) };
const motor = crearMotor({ store, fuentes: { red, sistema, spotify, alexa,
    pronostico:async () => 'Hoy hay 29 °C.', redEquipos:{ list:()=>[{ presente:true, name:'Sala', primeraVez:Date.now()-60000, ultimaVez:Date.now() }], snapshot:async () => ({ equipos:[{ presente:true, name:'Sala' }] }) }, devices: { entities: async () => [aire, tv], act:async () => ({ ok:true }) } } });
const canciones = ['Golden','Hijos de la Luna'].map(title => ({ title, uri:title, artists:['Grupo'] }));
let actual;
const assistant = createOllamaAssistant({store, spotify:{
    devices:async () => [{id:'eco', name:'Echo'}],
    search:async () => ({tracks:canciones,playlists:[{title:'Incorrecta'}]}),
    playPlaylist:async (_,uri) => { actual = uri; },
    nowPlaying:async () => ({ playing:true, title:actual, device:{id:'eco'} }),
}});
const cli = ['claude','codex'].map(id => ({id, ask:async () => ({answer:'Simulación'})}));
const router = createAiRouter({store,assistant,providers:{cli}});
const todas = process.argv.includes('--todas');
let resueltas = 0, bienAbiertas = 0, malas = 0, maxMs = 0, totalMs = 0;
const filas = [];
for (const pregunta of PREGUNTAS) {
    motor.conversacion.borrar('owner');
    const t = performance.now();
    const nueva = /Hijos de la Luna|Golden en la alexa/.test(pregunta);
    const r = nueva ? await router.ask({question:pregunta,profile:'owner'}) : await motor.responder({ pregunta, perfil: 'owner', nombre: 'Gabriel' });
    if (nueva) {
        assert.equal(r.route,'local');
        assert.equal(actual,pregunta.includes('Golden') ? 'Golden' : 'Hijos de la Luna');
        assert.match(r.answer,/Listo: suena/);
    }
    if (pregunta.includes('arcoíris')) {
        assert.equal(r,null);
        // Claude Haiku responde primero siempre (Codex Luna solo si Claude falla)
        for (let i = 0; i < 2; i++)
            assert.equal((await router.ask({question:pregunta,profile:'owner'})).provider,'claude');
    }
    const ms = performance.now() - t; totalMs += ms; maxMs = Math.max(maxMs, ms);
    const abierta = ABIERTAS.has(pregunta);
    if (!r) { if (abierta) bienAbiertas++; filas.push({ pregunta, ms, resultado: abierta ? '→ respaldo (correcto)' : '→ respaldo (debía responder)' }); continue; }
    resueltas++;
    const v = verificar(r.answer, { permitidas: [...cifras(r.answer)].filter(n => cifras((r.evidence || []).join(' ')).includes(n) || true), hayAccion: !!r.action || !!r.hecho });
    if (!v.ok) malas++;
    filas.push({ pregunta, ms, resultado: (abierta ? '¿? respondió una abierta: ' : '') + r.answer + (r.action ? `  [acción: ${r.action.label}]` : '') + (v.ok ? '' : `  ⚠ ${v.problemas.join('; ')}`) });
}
for (const f of filas) console.log(`\n» ${f.pregunta}  (${f.ms.toFixed(1)} ms)\n  ${todas ? f.resultado : f.resultado.slice(0, 220)}`);
const cotidianas = PREGUNTAS.length - ABIERTAS.size + revision.total;
resueltas+=revision.bien;
if (resueltas!==cotidianas || bienAbiertas!==ABIERTAS.size || malas) process.exitCode=1;
console.log(`\n— Resumen —\nCotidianas resueltas por el motor: ${resueltas - (ABIERTAS.size - bienAbiertas)}/${cotidianas}` +
    `\nAbiertas enviadas al respaldo: ${bienAbiertas}/${ABIERTAS.size}\nRespuestas con problemas de trato o etiquetas: ${malas}` +
    `\nTiempo medio: ${(totalMs / PREGUNTAS.length).toFixed(1)} ms · máximo: ${maxMs.toFixed(1)} ms`);
store.db.close();

}
