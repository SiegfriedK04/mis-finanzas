<script>
    // a page's title row: eyebrow (one short line of numbers), title, then its buttons
    import { ui } from '../lib/api.svelte.js';
    import { detailed,changeView,preferences,updatePrefs } from '../lib/profile.svelte.js';
    import { ledger } from '../lib/profile.svelte.js';
    import { ANALYZABLE, analyze, chat } from '../lib/chat.svelte.js';
    import { Eye,EyeOff,Sparkles } from '@lucide/svelte';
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
    {#if children || ANALYZABLE[ui.tab]}<div class="acts">{#if ANALYZABLE[ui.tab]}<button class="btn ghost ai" onclick={() => analyze(ui.tab, ledger.month)} disabled={chat.insightBusy} title="Explica esta sección con IA"><Sparkles size={15} />Analizar con IA</button>{/if}{#if children}{@render children()}{/if}</div>{/if}
</header>

<style>
    .views{display:flex;gap:5px;align-items:center;min-width:0}.views .seg{width:auto}.views .btn{padding:9px}
    .head { display: flex; align-items: flex-end; gap: 18px; flex-wrap: wrap; margin-bottom: 22px; }
    .t { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    h1 {
        font-size: clamp(28px, 3.2vw, 40px);
        font-weight: 600;
        letter-spacing: -.025em;
        line-height: 1.12;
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
    .ai { display:inline-flex; align-items:center; gap:7px; color:var(--accent-ink); }
    @media(max-width:600px){
        .views{display:flex;gap:5px;align-items:center;min-width:0}.views .seg{width:auto}.views .btn{padding:9px}
    .head { align-items:stretch; gap:14px; margin-bottom:18px; }
        .head > .grow { display:none; }
        .t { width:100%; gap:5px; }
        h1 { font-size:34px; line-height:1.05; }
        /* los botones no se estiran de borde a borde: van juntos, centrados y con el mismo ancho mínimo */
        .acts { width:100%; display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:center; }
        .acts :global(> *) { flex:0 0 auto; }
        .acts :global(> .btn) { min-height:44px; min-width:150px; padding:8px 14px; font-size:14px; }
        .acts :global(> .btn.round) { min-width:0; width:44px; padding:0; border-radius:50%; }
        /* las secciones (Calendario y tareas | Proyectos y metas) quedan justo bajo el título, como en el resto */
        .acts :global(> .segmento) { order:-2; flex:1 0 100%; }
        .acts :global(> .mp) { flex-basis:100%; order:-1; }   /* el selector de mes arriba; los botones comparten la fila */
    }
</style>
