<script>
    // Diálogo «Ajustar lo previsto»: cuánto se espera gastar en cada categoría (POST /api/budget).
    import { post, toast, changed } from '../../lib/api.svelte.js';
    import { monthName } from '../../lib/fmt.js';
    import Modal from '../Modal.svelte';
    import CategoryIcon from '../CategoryIcon.svelte';
    let { summary, month, person = '', nombre = 'Familia', onclose } = $props();

    let guardando = $state(false);
    let ajuste = $state({ soloMes: true, filas: (summary?.categories || []).map(c => ({ id: c.id, name: c.name, color: c.color, amount: c.budget ?? '', antes: c.budget ?? '' })) });

    async function guardar(e) {
        e.preventDefault(); guardando = true;
        try {
            for (const f of ajuste.filas.filter(f => String(f.amount) !== String(f.antes))) {
                await post('/api/budget', { category_id: f.id, amount: f.amount === '' ? null : Number(f.amount), month: ajuste.soloMes ? month : null, person_id: Number(person) || null });
            }
            toast('Lo previsto quedó guardado'); changed(); onclose();
        } catch (err) { toast(err.message, true); }
        guardando = false;
    }
</script>

<Modal title="Ajustar lo previsto" {onclose} busy={guardando}><form class="modal" onsubmit={guardar}>
    <p class="muted small">Cuánto esperas gastar en cada categoría{nombre !== 'Familia' ? ' (' + nombre + ')' : ''}. Déjalo vacío si no quieres un límite.</p>
    <div class="ajustes-lista">
        {#each ajuste.filas as f (f.id)}
            <label class="ajuste-fila"><CategoryIcon name={f.name} color={f.color || '#8e8e93'}/><span class="grow">{f.name}</span><span class="dinero">$<input type="number" min="0" step="0.01" bind:value={f.amount} aria-label="Previsto para {f.name}" /></span></label>
        {/each}
    </div>
    <label class="solo-mes"><input type="checkbox" bind:checked={ajuste.soloMes} /><span>Solo para {monthName(month)}<small class="muted">Si lo apagas, cambia lo previsto de todos los meses.</small></span></label>
    <div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={guardando} onclick={onclose}>Cancelar</button><button class="btn primary" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button></div>
</form></Modal>

<style>
    .modal { display:flex; flex-direction:column; gap:12px; min-width:min(460px,86vw); } .modal p { margin:0; }
    .ajustes-lista { display:grid; gap:4px; }
    .ajuste-fila { display:flex; align-items:center; gap:12px; padding:6px 0; border-top:1px solid var(--line); font-size:14px; }
    .dinero { display:flex; align-items:center; gap:4px; color:var(--ink-3); } .dinero input { width:110px; }
    .solo-mes { display:flex; gap:10px; align-items:flex-start; font-size:14px; cursor:pointer; } .solo-mes span { display:grid; gap:2px; } .solo-mes input { width:18px; height:18px; margin-top:2px; accent-color:var(--accent); }
</style>
