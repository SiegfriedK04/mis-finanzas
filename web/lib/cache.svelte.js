// Copia local (sessionStorage) para pintar al instante y refrescar por detrás: «guardado» devuelve la última copia
// y pide la nueva a la red. SOLO para música (lo que suena y lo último), equipos/aparatos y estado de Alexa.
// NUNCA se guardan aquí montos ni datos financieros, agenda, tareas ni nada privado de cada persona.
import { session } from './api.svelte.js';

const PREFIJO = 'mf.cache.';
const MAX_BYTES = 100 * 1024;

const almacen = () => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };
// por perfil: otro perfil en el mismo navegador nunca ve la copia del anterior
const llave = (clave, perfil) => PREFIJO + (perfil && session.id ? session.id + '.' : '') + clave;

export function leerCopia(clave, { maxEdadMs = 5 * 60000, perfil = true } = {}) {
    const s = almacen();
    if (!s) return null;
    try {
        const k = llave(clave, perfil);
        const bruto = s.getItem(k);
        if (!bruto) return null;
        const { en, valor } = JSON.parse(bruto);
        if (typeof en !== 'number' || Date.now() - en > maxEdadMs) { s.removeItem(k); return null; }
        return { valor, en };
    } catch { return null; }
}

export function escribirCopia(clave, valor, { perfil = true } = {}) {
    const s = almacen();
    if (!s) return;
    try {
        const texto = JSON.stringify({ en: Date.now(), valor });
        const k = llave(clave, perfil);
        // las copias grandes no valen la pena: se descartan en vez de llenar el almacenamiento
        if (texto.length > MAX_BYTES) { s.removeItem(k); return; }
        s.setItem(k, texto);
    } catch { /* sin espacio o sin permiso: la app sigue sin copia */ }
}

export function borrarCopias() {
    const s = almacen();
    if (!s) return;
    try {
        for (const k of Object.keys(s)) if (k.startsWith(PREFIJO)) s.removeItem(k);
    } catch { /* nada que borrar */ }
}

// alDatos(valor, { copia, edad }) se llama primero, y al instante, con la copia (si hay y no es vieja) y luego con
// la lectura nueva. Devuelve la lectura nueva; si la red falla, la promesa se rechaza y la copia queda pintada.
// usarCopia: false cuando ya hay datos en pantalla (por ejemplo en cada sondeo).
// guardarSi(valor): decide si la lectura nueva merece quedar guardada (por ejemplo, no guardar errores).
export function guardado(clave, cargar, { maxEdadMs = 5 * 60000, perfil = true, usarCopia = true, guardarSi = () => true, alDatos } = {}) {
    if (usarCopia) {
        const copia = leerCopia(clave, { maxEdadMs, perfil });
        if (copia) alDatos?.(copia.valor, { copia: true, edad: Date.now() - copia.en });
    }
    return Promise.resolve().then(cargar).then(valor => {
        if (valor != null && guardarSi(valor)) escribirCopia(clave, valor, { perfil });
        alDatos?.(valor, { copia: false, edad: 0 });
        return valor;
    });
}

// al cerrar sesión no queda nada de la casa en el navegador
$effect.root(() => {
    $effect(() => { if (session.signedIn === false) borrarCopias(); });
});
