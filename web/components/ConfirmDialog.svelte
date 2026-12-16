<script>
    // Confirmación sobre Modal. `onconfirm` puede ser asíncrona; mientras corre, los botones quedan bloqueados.
    import Modal from './Modal.svelte';
    let { title, text = '', confirmLabel = 'Confirmar', danger = false, onconfirm, onclose, children } = $props();
    let busy = $state(false);
    async function ok() {
        if (busy) return;
        busy = true;
        try { await onconfirm?.(); } finally { busy = false; }
    }
</script>

<Modal {title} {onclose} {busy}>
    {#if text}<p>{text}</p>{/if}
    {@render children?.()}
    <div class="pie">
        <span class="grow"></span>
        <button type="button" class="btn ghost" disabled={busy} onclick={() => onclose?.()}>Cancelar</button>
        <button type="button" class={['btn', danger ? 'danger' : 'primary']} disabled={busy} onclick={ok}>{busy ? 'Guardando…' : confirmLabel}</button>
    </div>
</Modal>
