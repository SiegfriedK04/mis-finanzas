<script>
    import { Plus } from '@lucide/svelte';
    import { money } from '../../lib/fmt.js';
    import { appearance, isHex } from '../../lib/appearance.svelte.js';
    import { dias, numero, detalle, grupo, tipos, abreviado, encabezado, titulo, notas } from './calendario.js';

    let { fechas, hoy, seleccion, semana, movil, porDia, elegir, abrir, agregar = null } = $props();
    const etiqueta = (fecha, items) => fecha + (items.length ?
        ' · ' + Object.keys(tipos).filter(k => items.some(e => grupo(e.type) === k)).map(k => tipos[k]).join(', ') : ' · Libre');
</script>

{#if semana && !movil}
    <!-- Semana en computadora: los 7 días, cada uno en su fila, todas del mismo alto en cualquier semana. Los ya pasados se atenúan. -->
    <div class="filas">
        {#each fechas as fecha (fecha)}
            {@const items = porDia.get(fecha) || []}
            <div class="fila" class:actual={fecha === hoy} class:elegida={fecha === seleccion} class:pasado={fecha < hoy} class:libre={!items.length}>
                <button class="dia" aria-label="Abrir agenda del {etiqueta(fecha, items)}" aria-pressed={fecha === seleccion}
                    aria-current={fecha === hoy ? 'date' : undefined} onclick={() => elegir(fecha)}>
                    <span class="nombre">{abreviado(fecha)}{fecha === hoy ? ' · hoy' : ''}</span>
                    <span class="numero">{numero(fecha)}</span>
                </button>
                <div class="fichas">
                    {#each items as e (e.type + e.id)}
                        <button class="ficha" data-grupo={grupo(e.type)} title="{e.title} · {detalle(e, hoy, money)}" onclick={() => abrir(e)}>
                            <span class="tipo">{encabezado(e, hoy)}</span>
                            <b>{#if e.type === 'event' && isHex(e.color) && e.color !== appearance.primary}<i style:background={e.color} aria-hidden="true"></i>{/if}{titulo(e, money)}</b>
                            <small>{notas(e)}</small>
                        </button>
                    {:else}
                        <span class="vacio">Libre</span>
                    {/each}
                </div>
                {#if agregar && !items.length && fecha >= hoy}
                    <button class="btn agregar" aria-label="Agregar el {fecha}" onclick={() => agregar(fecha)}><Plus size={15}/>Agregar</button>
                {/if}
            </div>
        {/each}
    </div>
{:else}
    <div class="calendario" class:semana class:mes={!semana}>
        {#if !semana}
            {#each dias as nombre}
                <span class="cabecera">{movil ? nombre[0] : nombre.slice(0, 3)}{#if !movil}<span>{nombre.slice(3)}</span>{/if}</span>
            {/each}
        {/if}
        {#each fechas as fecha, i (fecha)}
            {@const items = porDia.get(fecha) || []}
            {@const grupos = Object.keys(tipos).filter(k => items.some(e => grupo(e.type) === k))}
            <div class="celda" class:actual={fecha === hoy} class:elegida={fecha === seleccion}
                class:fuera={!semana && !fecha.startsWith(seleccion.slice(0, 7))}>
                <button class="fecha" aria-label="Abrir agenda del {etiqueta(fecha, items)}" aria-pressed={fecha === seleccion}
                    aria-current={fecha === hoy ? 'date' : undefined} onclick={() => elegir(fecha)}>
                    {#if semana}<span class="nombre">{dias[i].slice(0, 1)}</span>{/if}
                    <span class="numero">{numero(fecha)}</span>
                    {#if movil}
                        <span class="puntos">
                            {#each grupos as k}<i data-grupo={k}></i>{/each}
                        </span>
                    {/if}
                </button>
                {#if !movil}
                    {#each items.slice(0, 2) as e (e.type + e.id)}
                        <button class="ficha" data-grupo={grupo(e.type)} title="{e.title} · {detalle(e, hoy, money)}"
                            onclick={() => abrir(e)}>
                            <b>{e.title}</b>
                        </button>
                    {/each}
                    {#if items.length > 2}<small class="mas">+{items.length - 2} más</small>{/if}
                {/if}
            </div>
        {/each}
    </div>
{/if}

<style>
    button { border:0; padding:0; background:transparent; cursor:pointer; color:inherit; text-align:inherit; }
    b { font-weight:600; }
    small { font-size:12px; color:var(--ink-3); }

    /* Semana en filas (computadora). */
    .filas { display:grid; gap:8px; min-width:0; }
    .fila { display:flex; align-items:center; gap:16px; min-height:102px; padding:12px 16px; border-radius:18px; border:1px solid var(--line-2); background:var(--surface); min-width:0; }
    .fila.elegida:not(.actual) { border-color:var(--line-3); }
    .fila.actual { border-color:color-mix(in srgb,var(--accent) 40%,transparent);
        background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 10%,var(--surface)),var(--surface) 40%); }
    .dia { width:88px; flex:none; display:flex; flex-direction:column; align-items:flex-start; justify-content:center; gap:2px; border-radius:12px; align-self:stretch; }
    .dia .nombre { font-size:13px; font-weight:600; color:var(--ink-3); }
    .dia:hover .nombre, .actual .dia .nombre { color:var(--accent-ink); }
    .dia .numero { display:grid; place-items:center; width:40px; height:40px; border-radius:50%; font-size:19px; font-weight:700; }
    .actual .dia .numero { background:var(--brand-grad); color:var(--brand-ink); }
    .fichas { flex:1; min-width:0; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; align-items:start; }
    .fila .ficha { display:flex; flex-direction:column; gap:2px; min-width:0; padding:10px 12px 10px 14px; border-radius:14px; text-align:left; overflow-wrap:anywhere;
        background:color-mix(in srgb,var(--tono) 13%,var(--surface)); box-shadow:inset 3px 0 0 var(--tono); }
    .fila .ficha:hover { background:color-mix(in srgb,var(--tono) 22%,var(--surface)); }
    .tipo { font-size:12px; font-weight:600; color:var(--tono); }
    /* una línea por dato: todas las filas miden lo mismo en cualquier semana (el texto completo va en el título) */
    .fila .ficha b, .fila .ficha small, .tipo { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .fila .ficha b { font-size:14.5px; line-height:1.3; }
    .fila .ficha small { font-size:12.5px; line-height:1.3; }
    .fila i { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:6px; vertical-align:middle; }
    .vacio { align-self:center; font-size:13.5px; color:var(--ink-3); padding:10px 0; }
    /* días libres y pasados: mismo alto que los demás, pero más discretos */
    .fila.libre .vacio { padding:0; }
    .fila.pasado { opacity:.6; }
    .fila.pasado:hover { opacity:1; }
    .agregar { min-height:32px; padding:0 16px; font-size:12.5px; gap:8px; margin-left:auto; align-self:center; background:var(--surface-2); }
    @media(width < 1024px) {
        .fichas { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .dia { width:64px; }
        .fila { gap:12px; }
    }

    /* Franja de la semana (teléfono) y mes. */
    .calendario { min-width:0; display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); }
    .celda { display:flex; flex-direction:column; min-width:0; position:relative; }
    .fecha { display:flex; align-items:center; gap:8px; font-weight:600; }
    .numero { display:grid; place-items:center; border-radius:50%; width:28px; height:28px; }
    .actual .numero { background:var(--brand-grad); color:var(--brand-ink); }
    .semana { gap:clamp(0px,calc((100vw - 344px) / 6),5px); }
    .semana .celda { border-radius:14px; box-shadow:inset 0 0 0 1px var(--line-2); }
    .semana .elegida { background:var(--brand-grad); color:var(--brand-ink); box-shadow:none; }
    .semana .fecha { height:68px; justify-content:center; flex-direction:column; gap:2px; border-radius:14px; }
    .semana .numero { background:none; color:inherit; width:auto; height:24px; font-size:18px; font-weight:700; }
    .semana .actual:not(.elegida) .numero { color:var(--accent-ink); }
    .semana .nombre { font-size:12px; font-weight:500; }
    .puntos { display:flex; gap:3px; height:6px; }
    .puntos i { width:5.5px; height:5.5px; border-radius:50%; background:var(--tono); }
    .semana .elegida i { background:var(--over); }
    .ficha { position:relative; text-align:left; min-width:0; overflow-wrap:anywhere; }
    .mes .ficha { border-left:3px solid var(--tono); background:color-mix(in srgb,var(--tono) 14%,transparent); }
    .mes .ficha:hover { background:color-mix(in srgb,var(--tono) 24%,transparent); }
    .mes { background:var(--surface); border:1px solid var(--line-2); border-radius:20px; padding-top:14px; overflow:hidden; }
    .cabecera { padding:0 8px 8px; font-size:12px; font-weight:600; color:var(--ink-3); }
    .mes .celda { min-height:104px; padding:6px; gap:4px; border-top:1px solid var(--line); }
    .mes .celda:not(:nth-child(7n + 1)) { border-left:1px solid var(--line); }
    .mes .fecha { font-size:14px; }
    .mes .fecha::before { content:''; position:absolute; inset:0; }
    .mes .fecha:focus-visible { outline:none; }
    .mes .fecha:focus-visible::before { outline:2px solid var(--accent-ink); outline-offset:-3px; }
    .fuera .numero { color:var(--ink-3); }
    .mes .ficha { font-size:11.5px; border-radius:6px; padding:2px 5px; }
    .mes b { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:500; }
    .mas { pointer-events:none; font-size:11px; padding-left:6px; }
    @media(width >= 820px) {
        .mes .celda { min-height:clamp(86px,calc((100dvh - 352px) / 6),110px); padding-block:4px; gap:3px; }
        .mes .ficha { line-height:16px; }
        .mes .mas { line-height:14px; }
        .mes .elegida { box-shadow:inset 0 0 0 2px var(--accent); background:var(--accent-soft); }
        .mes .celda:hover { background:var(--accent-soft); }
    }
    @media(820px <= width < 1250px) {
        .cabecera span { display:none; }
    }
    @media(width < 820px) {
        .mes .fecha { justify-content:center; flex-direction:column; gap:2px; padding:0; border:0; }
        .mes { padding:12px 8px 6px; }
        .cabecera { padding:0 0 8px; text-align:center; }
        .mes .celda { padding:0; min-height:0; }
        .mes .celda:not(:nth-child(7n + 1)) { border-left:0; }
        .mes .fecha { height:53px; font-weight:450; font-size:15px; }
        .mes .numero { height:30px; width:30px; }
        .mes .elegida .numero { box-shadow:inset 0 0 0 2px var(--accent); font-weight:650; }
    }
    @media(width < 355px) {
        .calendario { margin-inline:min(0px,calc((100% - 310px) / 2)); }
        .mes { padding-inline:0; }
    }
</style>
