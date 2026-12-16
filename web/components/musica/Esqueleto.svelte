<script>
    // Bloques grises que ocupan el lugar de lo que está por llegar (en vez de «Cargando…»).
    // variante: 'tarjeta' (Inicio), 'texto' (los datos del reproductor de Música) o 'equipos' (Hogar).
    let { variante = 'tarjeta', cantidad = 6, etiqueta = 'Cargando' } = $props();
</script>

<div class="esq {variante}" role="status" aria-busy="true" aria-label={etiqueta}>
    {#if variante === 'equipos'}
        {#each Array(cantidad) as _, i (i)}
            <div class="carta"><i class="b ico"></i><span><i class="b l1"></i><i class="b l2"></i></span></div>
        {/each}
    {:else}
        {#if variante !== 'texto'}<i class="b arte"></i>{/if}
        <span class="datos"><i class="b l1"></i><i class="b l2"></i><i class="b l3"></i></span>
    {/if}
</div>

<style>
    .esq { display:flex; align-items:center; gap:14px; min-width:0; }
    .b { display:block; border-radius:8px; background:var(--surface-3); animation:suave 1.6s ease-in-out infinite; }
    .datos { flex:1; min-width:0; display:grid; gap:10px; }
    .l1 { height:18px; width:70%; } .l2 { height:13px; width:45%; } .l3 { height:13px; width:30%; }
    .arte { flex:none; width:60px; height:60px; border-radius:12px; }
    .tarjeta .arte { width:72px; height:72px; }
    .texto { width:100%; }
    .texto .datos { gap:14px; } .texto .l1 { height:28px; width:80%; } .texto .l2 { height:15px; } .texto .l3 { height:44px; width:60%; border-radius:22px; }
    .equipos { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr)); gap:var(--gap,14px); align-items:stretch; }
    .carta { display:flex; align-items:center; gap:12px; min-height:92px; padding:16px; border-radius:20px; border:1px solid var(--line-2); background:var(--surface); }
    .carta span { flex:1; min-width:0; display:grid; gap:9px; }
    .ico { flex:none; width:44px; height:44px; border-radius:14px; }
    @keyframes suave { 50% { opacity:.45; } }
    @media (prefers-reduced-motion: reduce) { .b { animation:none; } }
    @media (width < 820px) { .texto .datos { justify-items:center; } .texto .l3 { width:70%; } }
</style>
