<script>
    // a page's title row: eyebrow (one short line of numbers), title, then its buttons
    import { ui } from '../lib/api.svelte.js';
    import { detailed,changeView,preferences,updatePrefs } from '../lib/profile.svelte.js';
    import { Eye,EyeOff } from '@lucide/svelte';
    let { title, eyebrow = '', children } = $props();
</script>

<header class="head">
    <div class="t">{#if eyebrow}<span class="eyebrow">{eyebrow}</span>{/if}<h1>{title}</h1></div>
    {#if ['resumen','ingresos','gastos','presupuesto'].includes(ui.tab)}
        <div class="views">
            <div class="seg" aria-label="Vista de esta sección">
                <button class:on={!detailed()} aria-pressed={!detailed()} onclick={()=>changeView(false)}>Rápida</button>
                <button class:on={detailed()} aria-pressed={detailed()} onclick={()=>changeView(true)}>Detallada</button>
            </div>
            <button class="btn ghost" aria-label={preferences.values.hideMoney?'Mostrar importes':'Ocultar importes'} onclick={()=>updatePrefs({hideMoney:!preferences.values.hideMoney})}>{#if preferences.values.hideMoney}<EyeOff size={17}/>{:else}<Eye size={17}/>{/if}</button>
        </div>
    {/if}
    <span class="grow"></span>
    {#if children}<div class="acts">{@render children()}</div>{/if}
</header>

<style>
    .views{display:flex;gap:5px;align-items:center;min-width:0}.views .seg{width:auto}.views .btn{padding:9px}
    .head { display: flex; align-items: flex-end; gap: 18px; flex-wrap: wrap; margin-bottom: 22px; }
    .t { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    h1 {
        font-size: clamp(28px, 3.2vw, 40px);
        font-weight: 400;
        letter-spacing: -.025em;
        width: fit-content;
        max-width: 100%;
        color: var(--accent-ink);
    }
    @supports (background-clip: text) or (-webkit-background-clip: text) {
        @media (forced-colors: none) {
            h1 {
                background: var(--brand-title);
                -webkit-background-clip: text;
                background-clip: text;
                color: transparent;
            }
        }
    }
    .acts { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    @media(max-width:600px){
        .views{display:flex;gap:5px;align-items:center;min-width:0}.views .seg{width:auto}.views .btn{padding:9px}
    .head { align-items:stretch; gap:14px; margin-bottom:18px; }
        .head > .grow { display:none; }
        .t { width:100%; gap:5px; }
        h1 { font-size:34px; line-height:1.05; }
        .acts { width:100%; display:grid; grid-template-columns:minmax(0,1fr); gap:9px; align-items:stretch; }
        .acts :global(> .btn) { width:100%; }
    }
</style>
