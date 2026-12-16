<script>
    // Patrón semanal: filas de lunes a domingo, columnas de 0 a 23 h. Más oscuro = valor más alto.
    let { dias = [], unidad = '', etiqueta = 'Patrón por hora' } = $props();
    const NOMBRES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const hora = h => (h % 12 || 12) + (h < 12 ? ' a. m.' : ' p. m.');
    const valores = $derived(dias.flat().filter(v => v != null));
    const min = $derived(valores.length ? Math.min(...valores) : 0);
    const max = $derived(valores.length ? Math.max(...valores) : 1);
    const num = v => (Math.round(v * 10) / 10).toLocaleString('es-PA');
    const tono = v => v == null ? 'transparent' : `color-mix(in oklab, var(--serie-1) ${Math.round(12 + 88 * (max > min ? (v - min) / (max - min) : .5))}%, var(--surface-2))`;
    // la hora más alta de toda la semana, para decirlo en palabras
    const pico = $derived.by(() => {
        let mejor = null;
        dias.forEach((d, i) => d.forEach((v, h) => { if (v != null && (!mejor || v > mejor.v)) mejor = { v, d: i, h }; }));
        return mejor;
    });
    let activo = $state(null);
</script>

{#if !valores.length}
    <p class="vacio">El patrón aparece cuando haya al menos un día de historial.</p>
{:else}
    <div class="mapa" role="img" aria-label={etiqueta + (pico ? '. El valor más alto es ' + NOMBRES[pico.d] + ' a las ' + hora(pico.h) + ': ' + num(pico.v) + unidad : '')} onpointerleave={() => activo = null}>
        <span></span>
        {#each Array(24) as _, h}<span class="h">{h % 6 === 0 ? ['12 a. m.', '6 a. m.', '12 p. m.', '6 p. m.'][h / 6] : ''}</span>{/each}
        {#each dias as fila, d}
            <span class="d">{NOMBRES[d].slice(0, 3)}</span>
            {#each fila as v, h}
                <span class="c" class:vacia={v == null} class:sel={activo?.d === d && activo?.h === h} style:background={tono(v)}
                    onpointerenter={() => activo = { d, h, v }} onpointerdown={() => activo = { d, h, v }}></span>
            {/each}
        {/each}
    </div>
    <div class="pie">
        <p class="lectura" aria-live="polite">
            {#if activo}<b>{NOMBRES[activo.d]}, {hora(activo.h)}</b> · {activo.v == null ? 'sin datos' : num(activo.v) + unidad}
            {:else if pico}Lo más alto: <b>{NOMBRES[pico.d].toLowerCase()} a las {hora(pico.h)}</b> ({num(pico.v)}{unidad}){/if}
        </p>
        <span class="escala">{num(min)}{unidad}<i></i>{num(max)}{unidad}</span>
    </div>
{/if}

<style>
    .mapa { display: grid; grid-template-columns: 30px repeat(24, minmax(0, 1fr)); gap: 2px; touch-action: pan-y; }
    .h { font-size: 10px; color: var(--ink-3); white-space: nowrap; overflow: visible; }
    .d { font-size: 11px; color: var(--ink-3); align-self: center; }
    .c { aspect-ratio: 1; min-height: 10px; max-height: 26px; border-radius: 3px; }
    .c.vacia { border: 1px dashed var(--line-2); }
    .c.sel { outline: 2px solid var(--ink); outline-offset: 1px; }
    .pie { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 8px; }
    .lectura { margin: 0; font-size: 12.5px; color: var(--ink-2); }
    .lectura b { color: var(--ink); }
    .escala { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--ink-3); }
    .escala i { width: 70px; height: 8px; border-radius: 4px; background: linear-gradient(90deg, color-mix(in oklab, var(--serie-1) 12%, var(--surface-2)), var(--serie-1)); }
    .vacio { margin: 0; padding: 22px 12px; text-align: center; color: var(--ink-3); font-size: 13px; border: 1px dashed var(--line-2); border-radius: 12px; }
</style>
