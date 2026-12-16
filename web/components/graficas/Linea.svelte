<script>
    // Gráfica de líneas con ejes, banda de máximos, zonas marcadas (cortes) y lectura al pasar el dedo o el ratón.
    // puntos: [{ ts, [key]: número|null }]; series: [{ key, nombre, color, banda?: key del máximo }].
    import { tramosConHuecos } from '../../lib/huecos.js';
    let { puntos = [], series = [], desde, hasta, paso = 60000, unidad = '', max = null, alto = 190, marcas = [],
        marcaNombre = 'Sin internet', etiqueta = 'Gráfica', conPuntos = false, leyenda = true } = $props();

    let ancho = $state(0), hover = $state(null);
    const IZQ = 44, DER = 12, ARR = 12, ABA = 26;
    const tz = { timeZone: 'America/Panama' };
    const dia = 86400000;
    const lapso = $derived(Math.max(1, hasta - desde));
    function redondo(m) {
        const e = 10 ** Math.floor(Math.log10(m)), f = m / e;
        return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
    }
    const tope = $derived.by(() => {
        if (max != null) return max;
        let m = 0;
        for (const p of puntos) for (const s of series) {
            const v = p[s.banda] ?? p[s.key];
            if (v != null && v > m) m = v;
        }
        return redondo(m * 1.1 || 1);
    });
    const X = ts => IZQ + (ts - desde) / lapso * (ancho - IZQ - DER);
    const Y = v => ARR + (1 - v / tope) * (alto - ARR - ABA);
    const hayDatos = $derived(puntos.some(p => series.some(s => p[s.key] != null)));
    // Huecos cortos (hasta 3 lecturas) se unen; los largos (PC apagada o suspendida) quedan como tramo punteado.
    const tramos = key => tramosConHuecos(puntos, key, paso);
    const linea = key => tramos(key).solidos.map(t => t.map((p, i) => (i ? 'L' : 'M') + X(p.ts).toFixed(1) + ' ' + Y(p[key]).toFixed(1)).join(' ')).join(' ');
    const huecos = key => tramos(key).punteados.map(([a, b]) => 'M' + X(a.ts).toFixed(1) + ' ' + Y(a[key]).toFixed(1) + ' L' + X(b.ts).toFixed(1) + ' ' + Y(b[key]).toFixed(1)).join(' ');
    function banda(s) {
        return tramos(s.key).solidos.filter(t => t.length > 1).map(t =>
            t.map((p, i) => (i ? 'L' : 'M') + X(p.ts).toFixed(1) + ' ' + Y(p[s.banda] ?? p[s.key]).toFixed(1)).join(' ') + ' ' +
            [...t].reverse().map(p => 'L' + X(p.ts).toFixed(1) + ' ' + Y(p[s.key]).toFixed(1)).join(' ') + ' Z').join(' ');
    }

    function fecha(ts, largo = false) {
        if (lapso <= 1.1 * dia) return new Date(ts).toLocaleTimeString('es-PA', { ...tz, hour: 'numeric', minute: '2-digit' });
        if (lapso <= 8 * dia) return new Date(ts).toLocaleString('es-PA', { ...tz, weekday: 'short', day: 'numeric', ...(largo ? { hour: 'numeric', minute: '2-digit' } : {}) });
        return new Date(ts).toLocaleString('es-PA', { ...tz, day: 'numeric', month: 'short', ...(largo ? { hour: 'numeric', minute: '2-digit' } : {}) });
    }
    const ticksX = $derived(ancho < 420 ? [0, .5, 1] : [0, .25, .5, .75, 1]);
    const num = v => v == null ? '—' : (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('es-PA');
    const enMarca = ts => marcas.some(m => ts >= m.desde && ts <= m.hasta);

    function mover(e) {
        if (!hayDatos) return;
        const r = e.currentTarget.getBoundingClientRect();
        const ts = desde + (e.clientX - r.left - IZQ) / (ancho - IZQ - DER) * lapso;
        let mejor = null;
        for (const p of puntos) if (series.some(s => p[s.key] != null) && (!mejor || Math.abs(p.ts - ts) < Math.abs(mejor.ts - ts))) mejor = p;
        hover = mejor;
    }
</script>

<div class="g" bind:clientWidth={ancho}>
    {#if leyenda && (series.length > 1 || marcas.length)}
        <div class="leyenda">{#each series as s}<span><i style:background={s.color}></i>{s.nombre}</span>{/each}
            {#if marcas.length}<span><i class="cuadro" style:background="color-mix(in srgb, var(--crit) 35%, transparent)"></i>{marcaNombre}</span>{/if}
        </div>
    {/if}
    {#if !hayDatos}
        <p class="vacio" style:height={alto + 'px'}>Aún no hay datos en este periodo. Se guardan cada 5 minutos.</p>
    {:else if ancho}
        <svg width={ancho} height={alto} role="img" aria-label={etiqueta}
            onpointermove={mover} onpointerdown={mover} onpointerleave={() => hover = null}>
            {#each [0, .5, 1] as f}
                {@const v = tope * f}
                <line x1={IZQ} x2={ancho - DER} y1={Y(v)} y2={Y(v)} stroke="var(--line-2)" />
                <text x={IZQ - 6} y={Y(v) + 4} text-anchor="end">{num(v)}{unidad.trim().length <= 2 && (f === 1 || unidad.trim() === '%') ? unidad : ''}</text>
            {/each}
            {#each ticksX as f, i}
                <text x={X(desde + f * lapso)} y={alto - 6} text-anchor={i === 0 ? 'start' : i === ticksX.length - 1 ? 'end' : 'middle'}>{f === 1 ? 'Ahora' : fecha(desde + f * lapso)}</text>
            {/each}
            {#each marcas as m}
                <rect x={X(m.desde)} y={ARR} width={Math.max(3, X(m.hasta) - X(m.desde))} height={alto - ARR - ABA} fill="color-mix(in srgb, var(--crit) 35%, transparent)" />
            {/each}
            {#each series.filter(s => s.banda) as s}
                <path d={banda(s)} fill={s.color} opacity=".16" />
            {/each}
            {#each series as s}
                <path d={huecos(s.key)} fill="none" stroke={s.color} stroke-width="1.5" stroke-dasharray="2 5" stroke-linecap="round" opacity=".6" />
                <path d={linea(s.key)} fill="none" stroke={s.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
                {#if conPuntos}{#each puntos.filter(p => p[s.key] != null) as p}
                    <circle cx={X(p.ts)} cy={Y(p[s.key])} r="4" fill={s.color} stroke="var(--surface)" stroke-width="2" />
                {/each}{/if}
            {/each}
            {#if hover}
                <line x1={X(hover.ts)} x2={X(hover.ts)} y1={ARR} y2={alto - ABA} stroke="var(--line-3)" />
                {#each series as s}{#if hover[s.key] != null}
                    <circle cx={X(hover.ts)} cy={Y(hover[s.key])} r="5" fill={s.color} stroke="var(--surface)" stroke-width="2" />
                {/if}{/each}
            {/if}
        </svg>
        {#if hover}
            <div class="tip" style:left={Math.min(Math.max(X(hover.ts), 90), ancho - 90) + 'px'}>
                <b>{fecha(hover.ts, true)}</b>
                {#each series as s}
                    <span><i style:background={s.color}></i>{s.nombre} <b>{num(hover[s.key])}{unidad}</b>{#if s.banda && hover[s.banda] != null && hover[s.banda] !== hover[s.key]}<small> · máx. {num(hover[s.banda])}{unidad}</small>{/if}</span>
                {/each}
                {#if enMarca(hover.ts)}<span class="alerta">{marcaNombre}</span>{/if}
            </div>
        {/if}
    {/if}
</div>

<style>
    .g { position: relative; min-width: 0; touch-action: pan-y; }
    svg { display: block; overflow: visible; }
    text { fill: var(--ink-3); font-size: 11px; font-variant-numeric: tabular-nums; }
    .leyenda { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--ink-2); margin-bottom: 6px; }
    .leyenda span, .tip span { display: flex; align-items: center; gap: 6px; }
    i { width: 10px; height: 10px; border-radius: 50%; flex: none; display: inline-block; }
    i.cuadro { border-radius: 2px; }
    .vacio { display: grid; place-items: center; margin: 0; color: var(--ink-3); font-size: 13px; text-align: center; border: 1px dashed var(--line-2); border-radius: 12px; padding: 0 16px; }
    .tip { position: absolute; top: 0; transform: translateX(-50%); pointer-events: none; display: grid; gap: 3px; min-width: 160px;
        padding: 8px 10px; border-radius: 10px; background: var(--raised); border: 1px solid var(--line-2); box-shadow: 0 6px 20px rgba(0,0,0,.25); font-size: 12px; color: var(--ink-2); }
    .tip b { color: var(--ink); font-variant-numeric: tabular-nums; }
    .tip small { color: var(--ink-3); }
    .alerta { color: var(--crit-ink); font-weight: 600; }
</style>
