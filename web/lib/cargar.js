// Importación diferida con camino de error: si el archivo no baja (sin red, app actualizada), avisa en español.
import { toast } from './api.svelte.js';

export function cargar(importar, nombre = 'esta pantalla', alFallar = null) {
    return importar().catch(error => {
        toast(`No se pudo cargar ${nombre}. Revisa la conexión y vuelve a intentar.`, true);
        try { alFallar?.(); } catch { /* nada más que hacer */ }
        throw error;
    });
}
