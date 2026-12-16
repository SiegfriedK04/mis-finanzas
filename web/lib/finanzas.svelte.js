// Contexto compartido de Finanzas: el mes (el mismo de todo el libro, `ledger.month`), la persona elegida y el
// resumen del mes, cargado una sola vez por cambio. Lo usan la cabecera y la vista «Mes».
import { api, toast, ui } from './api.svelte.js';
import { ledger, personFor, selectPerson } from './profile.svelte.js';
import { personas, cargarPersonas } from './personas.svelte.js';

export const finanzas = $state({ summary: null, fuentes: null, person: '', listo: false, loading: true, error: '' });

export const personaElegida = () => personas.lista.find(p => String(p.id) === finanzas.person);
export const nombrePersona = () => personaElegida()?.name || 'Familia';

export function elegirPersona(id) {
    finanzas.person = String(id);
    selectPerson(id);
}

// Se llama una vez, al montar la página de Finanzas: arma las cargas que dependen del mes, la persona y los cambios.
export function seguirFinanzas() {
    $effect(() => {
        ui.refresh;
        cargarPersonas().then(lista => { if (!finanzas.person) finanzas.person = personFor(lista); }).catch(() => {}).finally(() => { finanzas.listo = true; });
    });
    $effect(() => {
        ui.refresh;
        const month = ledger.month, person = finanzas.person;
        if (!finanzas.listo) return;
        let vigente = true;
        finanzas.loading = true;
        finanzas.error = '';
        Promise.all([
            api(`/api/summary?month=${month}${person ? `&person=${person}` : ''}`),
            api('/api/income-sources').catch(() => null),
        ]).then(([s, fuentes]) => {
            if (!vigente) return;
            finanzas.summary = s;
            finanzas.fuentes = Array.isArray(fuentes) ? fuentes.length : null;
        }).catch(e => { if (vigente) { finanzas.error = e.message; toast(e.message, true); } })
            .finally(() => { if (vigente) finanzas.loading = false; });
        return () => { vigente = false; };
    });
}
