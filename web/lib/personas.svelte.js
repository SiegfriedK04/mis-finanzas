// Las personas del hogar (Familia, Gabriel, Stephany…) se guardan aquí para que, al pasar entre Gastos,
// Ingresos y Presupuesto, los filtros salgan completos desde el primer momento, sin parpadeos mientras cargan.
import { api } from './api.svelte.js';

export const personas = $state({ lista: [] });

export async function cargarPersonas() {
    const lista = await api('/api/people');
    personas.lista = lista;
    return lista;
}
