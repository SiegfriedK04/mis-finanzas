// Pasa las frases de la revisión 18:33 por el motor actual, con una casa simulada (nunca toca data/).
const R = new URL('../../../server/', import.meta.url).href;
const { openStore } = await import(R + 'db.mjs');
const { crearMotor } = await import(R + 'asistente/motor.mjs');

const store = openStore(':memory:');
const { originales, casa } = await import('../../../tests/revision-2105.mjs');
const { fuentes, enviados } = casa();
const motor = crearMotor({store, fuentes});
const frases = process.argv.slice(2).length ? process.argv.slice(2) : [
    'Casita, pon el ventilador de Ultron a 4', 'Casita quiero que pongas el ventilador de Ultron en cuatro',
    'Casita, ajusta el ventilador de Ultron a cuatro', 'Casita, háblame del estado de Ultrón',
    '¿Cuáles son los modos de ventilador Dultron?', 'Casita, sabes que es Ultrón',
    'Casita, pon HDMI 2 en la TV', 'Casita, la TV ya está encendida, pon HDMI 2', 'Casita detectas a la TV',
    'Casita, ¿cuál es el estado de la TV?', 'Casita, ¿cuál es el estado de Alexa?', 'Casita, haz que Alexa diga buenos días',
    'Casita, abre Spotify en la TV', 'Casita, abre HDMI en la TV',
    'Casita reproduce Golden de K-Pop Demon Hunters y luego reproduce Crush de Freya Sky',
    'Casita, Echo Dot de Stephany está sonando', 'Casita, estoy escuchando alguna canción', 'Casita, ¿qué tengo en Spotify?',
    'Casita, reproduce una canción', 'Casita, baja el volumen de Echo Dot de Stephany', 'Casita, detectas a Echo Dot de Stephany',
    'Casita, luego de esta canción, pon Crush de Freya Sky', 'Casita, dame un reporte de Casita.',
    'Casita, háblame sobre la aplicación', 'Casita, ¿por qué no me entiendes?', 'En hún er hún er hún.',
    'Si quisiera hacer un viaje a Nueva York, ayúdame a hacer un plan.', 'Serían tres días para febrero de 2027.',
    'Somos dos', 'Un hotel no tan caro', 'No tenemos visa, ¿cuánto costaría eso en Panamá?',
    'Estoy muy bien, gracias.', 'Estima un presupuesto de una semana en Bogotá para dos personas',
    ...originales,
];
for (const pregunta of frases) {
    enviados.length = 0;
    let r;
    try { r = await store.asProfile('owner', () => motor.responder({ perfil: 'owner', pregunta, nombre: 'Gabriel', hoy: '2026-12-15', horaPanama: 18 })); }
    catch (e) { r = { answer: 'ERROR ' + e.message }; }
    const resp = r ? String(r.answer ?? '').replace(/\s+/g, ' ').slice(0, 220) : '(sin respuesta local → Claude/Codex)';
    console.log(`\n» ${pregunta}\n  [${r?.intencion ?? '-'}] ${resp}${r?.action ? ' · pide confirmar ' + JSON.stringify(r.action).slice(0, 120) : ''}${enviados.length ? ' · envió ' + JSON.stringify(enviados) : ''}`);
}
