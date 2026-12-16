// Personalidad fija del asistente y verificador de respuestas.
// Toda respuesta escrita por un modelo pasa por verificar() antes de mostrarse: cifras que no están en los datos,
// tratos fuera de tono, «ya lo hice» sin acción confirmada o etiquetas sueltas hacen que se descarte.
import { limpiar } from './texto.mjs';

// Tratos que no van con Casita. «Siempre»: cariños que nunca corresponden. «Vocativos»: palabras normales
// («el cumpleaños de tu amigo») que solo sobran cuando se usan para dirigirse a la persona («Tranquila, amiga, …»).
export const PROHIBIDOS = ['mi amor', 'amor mio', 'carino', 'corazon', 'mi vida', 'mija', 'mijo', 'mi rey', 'mi reina', 'papi', 'mami', 'bebe'];
const VOCATIVOS = ['hija', 'hijo', 'amiga', 'amigo', 'mi amigo', 'mi amiga', 'chicos', 'chicas', 'muchachos', 'querida', 'querido',
    'tranquila', 'tranquilo', 'tranquilas', 'tranquilos', 'linda', 'lindo'];
const HECHO = /\b(ya (lo )?(hice|puse|apague|encendi|ajuste|agregue|anote|registre|pague|cambie|baje|subi)|listo,? (ya )?(lo )?(hice|puse|apague|encendi|ajuste)|lo ajusto ahora mismo|ya mismo te (lo )?pongo|estoy poniendo)\b/;

export function personalidad({ nombre = '', idioma = 'es' } = {}) {
    if (idioma === 'en') return `You are Casita, the home assistant of this household in Panama. Always answer in English, warm, direct and natural. ${nombre ? `Address the user as «${nombre}».` : ''} ` +
        'Never use pet names or terms of endearment. Never judge or scold the user or imply they are lazy or careless; talk about the numbers, suggest instead of demand. Use only the numbers provided as evidence; if something is missing, say so. No lists, 2 to 4 sentences. Never claim an action was done.';
    return 'Eres Casita, la asistente de la casa, en Panamá. Hablas en español natural, cálido y relajado, de tú, como alguien de confianza que ayuda' + (nombre ? `, y te diriges a la persona como «${nombre}»` : '') + '. ' +
        'Nunca uses apodos ni cariños («mi amor», «hija», «amiga», «chicos»…) ni adjetivos con género para la persona. ' +
        'Usa solo las cifras que se proporcionan como evidencia, tal como están, y escribe los montos con $ y comas de miles ($1,370.50); si algo no está, dilo sin inventar. ' +
        'Lee bien qué significa cada dato por su nombre (lo gastado es del mes hasta hoy, no de hoy; el estimado al cierre es gasto, no ahorro) y no hables de deudas, ahorros ni cosas que no estén en los datos. ' +
        'Nunca afirmes que tú o Casita realizaron una acción ni que la están realizando. Si la pregunta no tiene que ver con los datos, responde con sentido común sin forzar cifras. ' +
        'Sin listas ni viñetas: de 2 a 4 frases. Empieza por lo importante y cierra con una sugerencia concreta o una pregunta corta. ' +
        'Nunca juzgues ni regañes: no insinúes que la persona es floja, descuidada o que hace algo mal; nada de «deberías», «tienes que» ni «no has hecho». '
        + 'Habla de los números, no de la persona, y propone en vez de exigir («podrías…», «una idea es…»). '
        + 'Nunca digas que hiciste algo: las acciones las confirma la persona en la app.';
}

// Números que aparecen en un texto: «$1,370.50» → 1370.5; ignora horas («7:00») y porcentajes pequeños de formato.
export function cifras(texto) {
    return [...String(texto).matchAll(/(?<![\d:])\$?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d:])/g)]
        .map(m => Number(m[1].replace(/,/g, '') + (m[2] ? '.' + m[2] : '')));
}

// Cifras permitidas a partir de un objeto de datos: cada número, más las diferencias entre ellos
// («te quedan $278.25» = presupuesto − gastado). Las fechas no cuentan.
export function numerosDe(datos) {
    const base = [];
    (function walk(v) {
        if (typeof v === 'number' && Number.isFinite(v)) base.push(v);
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    })(datos);
    const unicos = [...new Set(base)].slice(0, 60), extra = [];
    for (let i = 0; i < unicos.length; i++) for (let j = i + 1; j < unicos.length; j++) extra.push(Math.round(Math.abs(unicos[i] - unicos[j]) * 100) / 100);
    return [...unicos, ...extra];
}

// permitidas: cifras que salen de los datos (montos, conteos, días…). Se aceptan redondeos razonables.
export function verificar(texto, { permitidas = [], hayAccion = false } = {}) {
    const problemas = [];
    const plano = limpiar(texto);
    const palabras = ' ' + plano + ' ';
    const conComas = String(texto).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const vocativo = t => new RegExp(`(^|[,¡!¿.;:]\\s*)${t}\\s*[,.!?;:]|,\\s*${t}\\s*$|^\\s*[¡¿]?${t}\\b`).test(conComas);
    const trato = [...PROHIBIDOS.filter(t => palabras.includes(' ' + t + ' ')), ...VOCATIVOS.filter(vocativo)];
    if (trato.length) problemas.push(`trato: ${trato.join(', ')}`);
    if (!hayAccion && HECHO.test(plano)) problemas.push('dice que hizo una acción que nadie confirmó');
    if (/<\/?[a-z_]+>|<\d/.test(texto)) problemas.push('etiquetas sueltas');
    const base = permitidas.map(Number).filter(Number.isFinite);
    const sueltas = cifras(texto).filter(n => n > 31 || !Number.isInteger(n))   // días del mes y conteos chicos pasan
        .filter(n => !base.some(b => Math.abs(b - n) <= Math.max(1, Math.abs(b) * 0.02) || Math.abs(Math.round(b / 10) * 10 - n) < 1));
    if (sueltas.length) problemas.push(`cifras que no están en los datos: ${sueltas.join(', ')}`);
    if (texto.length > 900) problemas.push('demasiado larga');
    return { ok: !problemas.length, problemas };
}
