<script>
    // Hoja que sube desde abajo: agarradera, X, cierre al deslizar hacia abajo y con Escape.
    import { onMount } from 'svelte';
    import { arrastre } from '../../lib/arrastre.js';
    import { X } from '@lucide/svelte';

    let { titulo, onclose, abajo = false, children } = $props();
    let cuerpo = $state();
    onMount(() => { if (abajo && cuerpo) cuerpo.scrollTop = cuerpo.scrollHeight; });
    const alTeclear = e => { if (e.key === 'Escape') { e.stopPropagation(); onclose(); } };
</script>

<svelte:window onkeydown={alTeclear} />

<div class="fondo" role="presentation" onclick={onclose}></div>
<div class="hoja azul-profundo" role="dialog" aria-modal="true" aria-label={titulo} use:arrastre={{ cerrar: onclose, desplazable: '.hoja-cuerpo' }}>
    <div class="agarradera" aria-hidden="true"><i></i></div>
    <header><b>{titulo}</b><button type="button" class="cerrar" onclick={onclose} aria-label="Cerrar"><X size={20} /></button></header>
    <div class="hoja-cuerpo" bind:this={cuerpo}>{@render children?.()}</div>
</div>

<style>
    .fondo { position:fixed; inset:0; background:rgb(0 0 0 / .55); backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px); z-index:80; }
    .hoja { position:fixed; left:50%; bottom:0; transform:translate(-50%, var(--dy, 0px)); width:min(640px,100vw); height:min(82dvh,760px); z-index:81; display:flex; flex-direction:column; border:1px solid var(--line-2); border-radius:22px 22px 0 0; padding-bottom:env(safe-area-inset-bottom); animation:sube .22s ease-out; }
    @keyframes sube { from { transform:translate(-50%, 40px); opacity:0; } }
    @media (prefers-reduced-motion: reduce) { .hoja { animation:none; } }
    .agarradera { display:grid; place-items:center; padding:9px 0 0; touch-action:none; }
    .agarradera i { width:42px; height:5px; border-radius:99px; background:rgb(255 255 255 / .3); }
    header { display:flex; align-items:center; justify-content:space-between; padding:4px 16px 8px; }
    .cerrar { width:44px; height:44px; border:0; border-radius:50%; background:none; color:var(--ink); display:grid; place-items:center; cursor:pointer; }
    .hoja-cuerpo { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; padding:6px 14px 18px; display:flex; flex-direction:column; gap:14px; }
</style>
