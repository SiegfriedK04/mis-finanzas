<script>
    // Ventana modal compartida: showModal() al montarse, Escape, foco atrapado por el navegador
    // y foco devuelto a quien la abrió. `busy` bloquea Escape mientras se guarda.
    import { onMount } from 'svelte';
    import { ui } from '../lib/api.svelte.js';
    let { title = '', onclose, busy = false, wide = false, children } = $props();
    const id = `modal-${Math.random().toString(36).slice(2, 8)}`;
    let dlg;
    onMount(() => {
        const opener = document.activeElement;
        dlg.showModal();
        ui.dirty = true;   // UI-8: con un modal abierto, App no recarga la página en segundo plano
        return () => {
            ui.dirty = false;
            if (dlg?.open) dlg.close();
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        };
    });
    function cancel(e) {
        e.preventDefault();
        if (!busy) onclose?.();
    }
</script>

<dialog bind:this={dlg} class="modal-dlg" class:wide aria-labelledby={id} oncancel={cancel}>
    <h2 {id} class="modal-titulo">{title}</h2>
    <div class="modal-cuerpo">{@render children?.()}</div>
</dialog>

<style>
    .modal-dlg { padding: 0; max-height: calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom)); overflow: hidden; }
    .modal-dlg[open] { display: flex; flex-direction: column; }
    .modal-dlg.wide { width: min(94vw, 720px); }
    .modal-dlg::backdrop { background: rgba(0,0,0,.52); }
    .modal-titulo { margin: 0; padding: 18px 20px 8px; font-size: 1.1rem; }
    .modal-cuerpo { overflow: auto; padding: 0 20px 20px; overscroll-behavior: contain; }
    .modal-cuerpo :global(.pie) { position: sticky; bottom: -20px; margin: 8px -20px -20px; padding: 12px 20px calc(14px + env(safe-area-inset-bottom)); background: var(--raised); border-top: 1px solid var(--line); display: flex; align-items: center; gap: 8px; }
    @media (max-width: 600px) { .modal-titulo { padding: 14px 16px 6px; } .modal-cuerpo { padding: 0 16px 16px; } .modal-cuerpo :global(.pie) { bottom: -16px; margin: 8px -16px -16px; padding: 12px 16px calc(14px + env(safe-area-inset-bottom)); } }
</style>
