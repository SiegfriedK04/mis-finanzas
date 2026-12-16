<script>
    // Hoja de monto y fecha para registrar el pago de una factura o suscripción fija.
    // No hay forma de deshacer un pago en el servidor, así que esta hoja hace de confirmación.
    import { post, toast, changed } from '../lib/api.svelte.js';
    import { today, CADENCE } from '../lib/fmt.js';
    import Modal from './Modal.svelte';
    let { pago, onclose, ondone } = $props();
    let amount = $state(pago.amount ?? ''), date = $state(today()), submitting = $state(false);
    const valid = $derived(amount !== '' && amount !== null && Number(amount) > 0);
    async function pay(e) {
        e.preventDefault();
        if (submitting || !valid) return;
        submitting = true;
        try {
            await post(`/api/recurring/${pago.id}/pay`, { amount: Number(amount), date, due: pago.next_due });
            toast(`${pago.name}: pagado`); changed(); ondone?.();
        } catch (err) { toast(err.message, true); }
        finally { submitting = false; }
    }
</script>

<Modal title={pago.name + ': pagado'} {onclose} busy={submitting}>
    <form onsubmit={pay} class="f">
        <div class="fields">
            <label class="field">Cuánto pagaste ($)<input type="number" step="0.01" min="0.01" bind:value={amount} required /></label>
            <label class="field">Fecha<input type="date" bind:value={date} max={today()} required /></label>
        </div>
        <p class="muted small">Se guarda como gasto y el próximo vencimiento avanza un ciclo{CADENCE[pago.cadence] ? ` (${CADENCE[pago.cadence].toLowerCase()})` : ''}.</p>
        <div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={submitting} onclick={() => onclose?.()}>Cancelar</button><button class="btn primary" disabled={submitting || !valid}>{submitting ? 'Guardando…' : 'Guardar'}</button></div>
    </form>
</Modal>

<style>
    .f { display: flex; flex-direction: column; gap: 12px; }
</style>
