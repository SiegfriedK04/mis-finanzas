<script>
    // Latencia de internet y del router. Sin «hist»: las últimas 24 h en memoria (un ping por minuto).
    // Con «hist» (/api/red/historial): promedios guardados cada 5 min. Los cortes se marcan en rojo.
    import Linea from '../graficas/Linea.svelte';
    let { data, hist = null, alto = 190 } = $props();
    const series = [
        { key: 'internet', nombre: 'Internet', color: 'var(--serie-1)', banda: 'internetMax' },
        { key: 'router', nombre: 'Router', color: 'var(--serie-2)' },
    ];
    const vista = $derived.by(() => {
        if (hist) return {
            puntos: hist.puntos, desde: hist.desde, hasta: hist.hasta, paso: hist.paso,
            marcas: hist.puntos.filter(p => p.offline > 0).map(p => ({ desde: p.ts, hasta: p.ts + hist.paso })),
        };
        const h = data?.history || [];
        return {
            puntos: h, desde: (data?.ts ?? Date.now()) - 86400000, hasta: data?.ts ?? Date.now(), paso: 60000,
            marcas: h.filter(p => !p.online).map(p => ({ desde: p.ts - 30000, hasta: p.ts + 30000 })),
        };
    });
</script>

<Linea puntos={vista.puntos} {series} desde={vista.desde} hasta={vista.hasta} paso={vista.paso} marcas={vista.marcas}
    unidad=" ms" {alto} marcaNombre="Sin internet" etiqueta="Latencia de internet y del router. Los cortes aparecen en rojo." />
