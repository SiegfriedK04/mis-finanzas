<script>
    // Anota un ingreso adicional (bono, venta, reembolso). Mismo endpoint de siempre: POST /api/incomes.
    import { session, post, toast, changed } from '../../lib/api.svelte.js';
    import { today } from '../../lib/fmt.js';
    import { personas } from '../../lib/personas.svelte.js';
    import Modal from '../Modal.svelte';
    let { onclose } = $props();

    const people = $derived(personas.lista);
    const family = personas.lista.find(p => p.scope === 'household');
    let form = $state({ name: '', amount: '', person_id: session.personId || family?.id || '', date: today(), note: '' });
    let busy = $state(false);

    async function save(e) {
        e.preventDefault(); busy = true;
        try {
            await post('/api/incomes', { ...form, amount: Number(form.amount), person_id: Number(form.person_id) });
            toast('Ingreso adicional registrado'); changed(); onclose();
        } catch (err) { toast(err.message, true); }
        busy = false;
    }
</script>

<Modal title="Registrar ingreso adicional" {onclose} {busy}><form class="modal" onsubmit={save}>
    <label class="field">Concepto<input bind:value={form.name} placeholder="Trabajo adicional, bono, reembolso…" required /></label>
    <div class="fields"><label class="field">Monto ($)<input type="number" min="0.01" step="0.01" bind:value={form.amount} required /></label><label class="field">Fecha<input type="date" bind:value={form.date} required /></label></div>
    <label class="field">Persona<select bind:value={form.person_id}>{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
    <label class="field">Nota<input bind:value={form.note} maxlength="300" /></label>
    <div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={onclose}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Registrar'}</button></div>
</form></Modal>

<style>
    .modal { display:flex; flex-direction:column; gap:13px; }
</style>
