<script>
    import { CalendarDays, CircleCheck, HousePlug, ReceiptText, Target, Wallet, Plus } from '@lucide/svelte';
    import { money } from '../../lib/fmt.js';
    import { appearance, isHex } from '../../lib/appearance.svelte.js';
    import { dias, indice, numero, detalle, grupo, encabezado, titulo, notas } from './calendario.js';

    // fichas: el día elegido de la semana en el teléfono, con tarjetas de color como en la computadora.
    let { fecha, hoy, items, abrir, completar, ocupado, agregar, elegido = false, vacio, fichas = false } = $props();
    const iconos = { event: CalendarDays, project: Target, task: CircleCheck, home: HousePlug, payment: ReceiptText, income: Wallet };
    const marcable = e => e.type === 'task' || (e.type === 'home' && e.date <= hoy);
</script>

{#snippet hecho(e)}
    <button class="hecho" disabled={ocupado} aria-label="Marcar como hecho: {e.title}" title="Marcar como hecho" onclick={() => completar(e)}><span></span></button>
{/snippet}

{#snippet punto(e)}
    {#if e.type === 'event' && isHex(e.color) && e.color !== appearance.primary}<i style:background={e.color} aria-hidden="true"></i>{/if}
{/snippet}

{#if fichas}
    <section class="tarjeta" class:hoy={fecha === hoy}>
        <header>
            <h2>{fecha === hoy ? 'Hoy, ' + dias[indice(fecha)].toLowerCase() : dias[indice(fecha)]} {numero(fecha)}</h2>
            <span>{items.length === 1 ? '1 cosa' : items.length + ' cosas'}</span>
        </header>
        {#each items as e (e.type + e.id)}
            <div class="ficha" data-grupo={grupo(e.type)}>
                {#snippet cuerpo()}
                    <span class="tipo">{encabezado(e, hoy)}</span>
                    <b>{@render punto(e)}{titulo(e, money)}</b>
                    <small class:urgente={e.priority === 'high' || (e.type === 'task' && e.date <= hoy)}>{notas(e)}</small>
                {/snippet}
                {#if e.type === 'income'}
                    <div class="dato">{@render cuerpo()}</div>
                {:else}
                    <button class="dato" onclick={() => abrir(e)}>{@render cuerpo()}</button>
                {/if}
                {#if marcable(e)}{@render hecho(e)}{/if}
            </div>
        {:else}
            <p class="muted small">{vacio}</p>
        {/each}
        {#if agregar}
            <button class="btn ghost agregar" onclick={() => agregar(fecha)}><Plus size={15}/>Agregar al {numero(fecha)}</button>
        {/if}
    </section>
{:else}
    <section class="dia">
        <h2 class:destacado={fecha === hoy || elegido}>
            {fecha === hoy ? 'Hoy · ' : ''}{dias[indice(fecha)]} {numero(fecha)}{elegido && fecha !== hoy ? ' · Día elegido' : ''}
        </h2>
        {#each items as e (e.type + e.id)}
            {@const Icono = iconos[e.type]}
            <div class="entrada" data-grupo={grupo(e.type)}>
                {#snippet contenido()}
                    <span class="marca"><Icono size={17}/></span>
                    <span class="texto">
                        <b>{@render punto(e)}{e.title}</b>
                        <small class:urgente={e.priority === 'high' || (e.type === 'task' && e.date <= hoy)}>
                            {detalle(e, hoy, money)}{e.project_name ? ' · ' + e.project_name : ''}{e.description ? ' · ' + e.description : ''}
                        </small>
                    </span>
                {/snippet}
                {#if e.type === 'income'}
                    <div class="dato">{@render contenido()}</div>
                {:else}
                    <button class="dato" onclick={() => abrir(e)}>{@render contenido()}</button>
                {/if}
                {#if marcable(e)}{@render hecho(e)}{/if}
            </div>
        {:else}
            <p class="muted small">{vacio}</p>
        {/each}
        {#if agregar}
            <button class="btn ghost agregar" onclick={() => agregar(fecha)}><Plus size={15}/>Agregar al {numero(fecha)}</button>
        {/if}
    </section>
{/if}

<style>
    .dia { min-width:0; padding:16px 18px 10px; border-radius:20px; border:1px solid var(--line-2); background:var(--surface); }
    h2 { font-size:11.5px; font-weight:600; color:var(--ink-3); letter-spacing:.07em; text-transform:uppercase; padding-bottom:6px; }
    h2.destacado { color:var(--accent-ink); }
    .entrada { border-top:1px solid var(--line); display:flex; align-items:center; gap:4px; }
    button:not(.btn) { background:none; border:0; padding:0; cursor:pointer; }
    .dato { flex:1; display:flex; gap:12px; align-items:center; text-align:left; min-width:0; min-height:53px; padding:6px 0; }
    button.dato:hover b { color:var(--accent-ink); }
    .marca { background:color-mix(in srgb,var(--tono) 15%,transparent); color:var(--tono); display:grid; place-items:center; width:34px; height:34px; flex:none; border-radius:11px; }
    .texto { display:grid; gap:2px; min-width:0; overflow-wrap:anywhere; line-height:1.3; }
    b { font-weight:550; }
    i { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:6px; vertical-align:middle; }
    small { color:var(--ink-3); font-size:12.5px; }
    .urgente { color:var(--crit-ink); }
    .hecho { display:grid; place-items:center; width:44px; height:44px; flex:none; margin-right:-7px; }
    .hecho span { border-radius:8px; border:2px solid var(--line-3); height:30px; width:30px; }
    .hecho:hover span { border-color:var(--tono); }
    .agregar { border:1px dashed var(--line-3); width:100%; min-height:40px; margin:8px 0; color:var(--ink-2); font-size:13px; }
    @media(width < 820px) { .dia { padding:14px 16px 8px; } }

    /* Día elegido con fichas (teléfono). */
    .tarjeta { min-width:0; display:flex; flex-direction:column; gap:10px; padding:18px; border-radius:20px; border:1px solid var(--line-2); background:var(--surface); }
    .tarjeta.hoy { border-color:color-mix(in srgb,var(--accent) 30%,transparent);
        background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 14%,var(--surface)),var(--surface) 60%); }
    .tarjeta header { display:flex; align-items:center; justify-content:space-between; gap:12px; }
    .tarjeta h2 { font-size:17px; font-weight:600; letter-spacing:-.02em; text-transform:none; color:var(--ink); padding:0; }
    .tarjeta header span { font-size:13px; color:var(--ink-3); white-space:nowrap; }
    .ficha { display:flex; align-items:center; gap:4px; border-radius:14px; min-width:0; padding-right:8px;
        background:color-mix(in srgb,var(--tono) 13%,var(--surface)); box-shadow:inset 3px 0 0 var(--tono); }
    .ficha .dato { flex-direction:column; align-items:stretch; gap:2px; padding:10px 12px 10px 14px; min-height:0; overflow-wrap:anywhere; }
    .ficha .tipo { font-size:12px; font-weight:600; color:var(--tono); }
    .ficha b { font-size:14.5px; font-weight:600; line-height:1.3; }
    .ficha .hecho { margin-right:0; }
    .tarjeta .agregar { margin:0; }
</style>
