<script>
    // Cabecera común de Gastos, Ingresos y Presupuesto (ronda 5c, versión C).
    // Fila 1: título con su resumen, Rápida/Detallada, las secciones de Finanzas y las acciones.
    // Fila 2 (barra): todo lo que filtra, en una sola barra, con «ocultar importes» al final.
    import { ui } from '../../lib/api.svelte.js';
    import { detailed, changeView, preferences, updatePrefs } from '../../lib/profile.svelte.js';
    import { ANALYZABLE, analyze, chat } from '../../lib/chat.svelte.js';
    import { ledger } from '../../lib/profile.svelte.js';
    import { Eye, EyeOff, Sparkles } from '@lucide/svelte';
    let { title, resumen = '', secciones = null, acciones = null, barra = null, vistas = true } = $props();
</script>

{#snippet selectorVista()}
    <div class="seg vistas views" aria-label="Vista de esta sección">
        <button class:on={!detailed()} aria-pressed={!detailed()} onclick={() => changeView(false)}>Rápida</button>
        <button class:on={detailed()} aria-pressed={detailed()} onclick={() => changeView(true)}>Detallada</button>
    </div>
{/snippet}
<header class="cf">
    <div class="fila">
        <div class="t"><h1>{title}</h1>{#if resumen}<span class="res">{resumen}</span>{/if}</div>
        {#if vistas && !barra}{@render selectorVista()}{/if}
        <span class="grow"></span>
        {#if secciones}<div class="secciones">{@render secciones()}</div>{/if}
        <div class="acts">
            {#if ANALYZABLE[ui.tab]}<button class="btn ghost ai" onclick={() => analyze(ui.tab, ledger.month)} disabled={chat.insightBusy} title="Explica esta sección con Casita"><Sparkles size={15} />Analizar</button>{/if}
            {#if acciones}{@render acciones()}{/if}
        </div>
    </div>
    {#if barra}
        <div class="barra">
            {@render barra()}
            <span class="grow"></span>
            {#if vistas}{@render selectorVista()}{/if}
            <button class="ojo" aria-label={preferences.values.hideMoney ? 'Mostrar importes' : 'Ocultar importes'} title={preferences.values.hideMoney ? 'Mostrar importes' : 'Ocultar importes'}
                onclick={() => updatePrefs({ hideMoney: !preferences.values.hideMoney })}>{#if preferences.values.hideMoney}<EyeOff size={17} />{:else}<Eye size={17} />{/if}</button>
        </div>
    {/if}
</header>

<style>
    .cf { display:grid; grid-template-columns:minmax(0,1fr); gap:14px; margin-bottom:18px; min-width:0; }
    .barra { min-width:0; }
    .fila { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
    .t { display:grid; gap:2px; min-width:0; }
    h1 { font-size:clamp(28px,3.2vw,38px); font-weight:650; letter-spacing:-.025em; line-height:1.1; width:fit-content; max-width:100%; color:var(--accent-ink); }
    @supports (background-clip: text) or (-webkit-background-clip: text) {
        @media (forced-colors: none) { h1 { background:var(--brand-title); -webkit-background-clip:text; background-clip:text; color:transparent; } }
    }
    .res { font-size:13.5px; color:var(--ink-2); }
    .vistas { width:auto; flex:none; }
    .fila > .vistas { align-self:flex-start; margin-top:4px; }
    .secciones { display:flex; }
    /* las acciones van juntas y del mismo alto; no se estiran de borde a borde */
    .acts { display:flex; gap:8px; align-items:center; margin-left:auto; }
    .acts :global(.btn) { min-height:42px; gap:7px; }
    .ai { color:var(--accent-ink); }
    /* en el teléfono las acciones usan su nombre corto para caber en una sola fila */
    .acts :global(.corto) { display:none; }
    .barra { display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:8px 10px; border-radius:18px; border:1px solid var(--line-2); background:var(--surface); }
    .barra :global(.sep) { width:1px; height:26px; background:var(--line-2); }
    .ojo { width:40px; height:40px; border-radius:50%; display:grid; place-items:center; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink-2); cursor:pointer; flex:none; }
    .ojo:hover { color:var(--ink); }
    @media(width < 820px) {
        .fila { gap:10px; }
        .t { flex:1 1 100%; }
        h1 { font-size:32px; }
        .secciones { flex:1 1 100%; order:2; }
        /* una sola fila centrada, botones del mismo ancho: el contenido no salta al cambiar de sección */
        .acts { order:4; flex:none; margin-inline:auto; display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; max-width:100%; }
        .acts :global(.btn) { min-height:44px; padding-inline:12px; }
        .acts :global(.largo) { display:none; } .acts :global(.corto) { display:inline; }
        .barra { padding:8px; gap:8px; }
        .barra :global(.sep) { display:none; }
        /* Rápida/Detallada y el ojo, juntos y centrados */
        .barra { justify-content:center; }
        .barra > .grow { flex:1 1 100%; height:0; }
        .barra .vistas { flex:none; width:auto; } .barra .vistas button { flex:none; min-width:104px; min-height:44px; }
    }
</style>
