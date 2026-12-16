<script>
    // Barras verticales por día u otra categoría, con lectura al tocar. items: [{ clave, etiqueta, valor, texto }].
    let { items = [], unidad = '', color = 'var(--serie-1)', alto = 150, etiqueta = 'Gráfica de barras', vacio = 'Sin datos en este periodo.' } = $props();
    let ancho = $state(0), activo = $state(null);
    const IZQ = 36, ABA = 24, ARR = 8;
    const tope = $derived(Math.max(1, ...items.map(i => i.valor || 0)));
    const banda = $derived(items.length ? (ancho - IZQ) / items.length : 0);
    const barra = $derived(Math.max(2, Math.min(28, banda - 2)));
    const Y = v => ARR + (1 - v / tope) * (alto - ARR - ABA);
    const num = v => (Math.round(v * 10) / 10).toLocaleString('es-PA');
    // barra con las esquinas de arriba redondeadas y la base recta sobre el eje
    function forma(x, v) {
        const y = Y(v), b = alto - ABA, r = Math.min(4, barra / 2, b - y);
        if (v <= 0) return '';
        return `M${x} ${b} V${y + r} Q${x} ${y} ${x + r} ${y} H${x + barra - r} Q${x + barra} ${y} ${x + barra} ${y + r} V${b} Z`;
    }
    const marcasX = $derived(items.length <= 8 ? items.map((_, i) => i) : [0, Math.floor(items.length / 2), items.length - 1]);
</script>

<div class="b" bind:clientWidth={ancho}>
    {#if !items.some(i => i.valor > 0)}
        <p class="vacio">{vacio}</p>
    {:else if ancho}
        <svg width={ancho} height={alto} role="img" aria-label={etiqueta} onpointerleave={() => activo = null}>
            {#each [0, 1] as f}
                <line x1={IZQ} x2={ancho} y1={Y(tope * f)} y2={Y(tope * f)} stroke="var(--line-2)" />
                <text x={IZQ - 6} y={Y(tope * f) + 4} text-anchor="end">{num(tope * f)}</text>
            {/each}
            {#each items as it, i (it.clave)}
                {@const x = IZQ + i * banda + (banda - barra) / 2}
                <path d={forma(x, it.valor)} fill={color} opacity={activo == null || activo === i ? 1 : .45} />
                <rect x={IZQ + i * banda} y={ARR} width={banda} height={alto - ARR - ABA} fill="transparent"
                    role="presentation" onpointerenter={() => activo = i} onpointerdown={() => activo = i} />
            {/each}
            {#each marcasX as i}
                {@const borde = items.length > 8 && (i === 0 ? 'start' : i === items.length - 1 ? 'end' : '')}
                <text x={borde === 'start' ? IZQ + i * banda : borde === 'end' ? IZQ + (i + 1) * banda : IZQ + i * banda + banda / 2} y={alto - 6} text-anchor={borde || 'middle'}>{items[i].etiqueta}</text>
            {/each}
        </svg>
        <p class="lectura" aria-live="polite">{#if activo != null}<b>{items[activo].etiqueta}</b> · {items[activo].texto ?? num(items[activo].valor) + unidad}{:else}Toca una barra para ver el detalle.{/if}</p>
    {/if}
</div>

<style>
    .b { min-width: 0; touch-action: pan-y; }
    svg { display: block; }
    text { fill: var(--ink-3); font-size: 11px; font-variant-numeric: tabular-nums; }
    .vacio { margin: 0; padding: 28px 12px; text-align: center; color: var(--ink-3); font-size: 13px; border: 1px dashed var(--line-2); border-radius: 12px; }
    .lectura { margin: 6px 0 0; font-size: 12.5px; color: var(--ink-2); min-height: 1.4em; }
    .lectura b { color: var(--ink); }
</style>
