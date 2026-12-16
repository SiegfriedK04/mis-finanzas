<script>
    // Error de carga compartido, con botón para volver a intentar.
    let { text = 'No se pudo cargar.', onretry } = $props();
</script>

<div class="error-carga" role="alert">
    <span>{text}</span>
    {#if onretry}<button type="button" class="btn sm" onclick={onretry}>Reintentar</button>{/if}
</div>

<style>
    .error-carga { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 10px 14px; padding: 18px 12px; color: var(--crit-ink); font-size: 14px; text-align: center; }
</style>
