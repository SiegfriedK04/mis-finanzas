// Utilidades de redacción del motor propio: formato de dinero, listas, plurales y elección de frases
// con variedad (sin repetir la última forma usada para la misma situación).

export const limpiar = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[¿?¡!.,;:()"«»]/g, ' ').replace(/\s+/g, ' ').trim();

// $1,370 · $6.99 · $0. Los montos redondos no llevan decimales.
export function dinero(value, { aprox = false } = {}) {
    const n = Number(value) || 0;
    const entero = Math.abs(n - Math.round(n)) < 0.005;
    const texto = '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: entero ? 0 : 2, maximumFractionDigits: entero ? 0 : 2 });
    return (n < 0 ? '-' : '') + (aprox ? 'unos ' : '') + texto;
}
// Para proyecciones: redondea a la decena.
export const aprox = value => dinero(Math.round((Number(value) || 0) / 10) * 10, { aprox: true });

export function lista(items, conector = 'y') {
    const xs = items.filter(Boolean);
    if (xs.length <= 1) return xs[0] || '';
    return xs.slice(0, -1).join(', ') + ` ${conector} ` + xs.at(-1);
}

export const plural = (n, uno, varios) => `${n === 1 ? 'un' : n} ${n === 1 ? uno : varios}`;
export const pct = value => `${Math.round(Number(value) || 0)} %`;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const nombreMes = month => MESES[Number(String(month).slice(5, 7)) - 1] || month;
export const numeroMes = nombre => MESES.indexOf(nombre);
export function diaSemana(fecha) {
    const [y, m, d] = fecha.split('-').map(Number);
    return DIAS[new Date(y, m - 1, d).getDay()];
}
// «hoy», «mañana», «el jueves», «el 3 de enero».
export function cuando(fecha, hoy) {
    const dias = Math.round((Date.parse(fecha) - Date.parse(hoy)) / 86400000);
    if (dias === 0) return 'hoy';
    if (dias === 1) return 'mañana';
    if (dias === -1) return 'ayer';
    if (dias > 1 && dias < 7) return 'el ' + diaSemana(fecha);
    const [, m, d] = fecha.split('-').map(Number);
    return `el ${d} de ${MESES[m - 1]}`;
}
export function hora(time) {
    if (!time) return '';
    const [h, min] = time.split(':').map(Number);
    const h12 = h % 12 || 12;
    return `${h12}${min ? ':' + String(min).padStart(2, '0') : ''} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

// Elige una de varias formas de decir lo mismo. Recuerda la última por clave para no repetirla seguida.
export function crearElector(azar = Math.random) {
    const ultima = new Map();
    return function elegir(clave, opciones) {
        const xs = opciones.filter(Boolean);
        if (xs.length <= 1) return xs[0] || '';
        let i = Math.floor(azar() * xs.length) % xs.length;
        if (i === ultima.get(clave)) i = (i + 1) % xs.length;
        ultima.set(clave, i);
        return xs[i];
    };
}

// Une frases cuidando espacios y la mayúscula inicial.
export function frases(...partes) {
    return partes.flat().filter(Boolean).map(p => p.trim()).filter(Boolean)
        .map(p => p.replace(/^([¿¡"«]?)(\p{L})/u, (_, signo, letra) => signo + letra.toUpperCase()))
        .map(p => /[.!?…]$/.test(p) ? p : p + '.').join(' ');
}
