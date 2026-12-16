<script>
    // Estado de carga compartido: anuncia «Cargando…» a los lectores de pantalla.
    let { text = 'Cargando…' } = $props();
</script>

<p class="cargando" role="status"><span class="giro" aria-hidden="true"></span>{text}</p>

<style>
    .cargando { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 0; padding: 22px 12px; color: var(--ink-3); font-size: 14px; }
    .giro { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--line-3); border-top-color: var(--accent); animation: giro .8s linear infinite; }
    @keyframes giro { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .giro { animation: none; } }
</style>
