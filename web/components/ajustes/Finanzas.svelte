<script>
    // Ajustes › Finanzas. Por ahora un solo grupo: el ingreso de referencia.
    import IngresoReferencia from '../finanzas/IngresoReferencia.svelte';
</script>

<section class="grupo" aria-labelledby="ref-titulo">
    <h2 id="ref-titulo">Ingreso de referencia</h2>
    <IngresoReferencia />
</section>

<style>
    .grupo { display:grid; gap:14px; min-width:0; }
    h2 { margin:0; font-size:19px; }
</style>
