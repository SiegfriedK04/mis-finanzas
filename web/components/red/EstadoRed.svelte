<script>
    // Estado de la red: conexión, latencia, gráfica de 24 h, velocidad y último corte.
    import { onMount } from 'svelte';
    import { Activity, Gauge, Wifi, WifiOff, Cable } from '@lucide/svelte';
    import { api, post, toast } from '../../lib/api.svelte.js';
    import { ago } from '../../lib/fmt.js';
    import GraficaLatencia from './GraficaLatencia.svelte';

    let data = $state(null), error = $state(''), midiendo = $state(false);
    const ms = n => n == null ? '—' : Math.round(n) + ' ms';
    const stamp = ts => new Date(ts).toLocaleString('es-PA', { timeZone: 'America/Panama', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const dur = d => { const m = Math.max(1, Math.round(d / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
    const corte = $derived((data?.events || []).find(e => e.kind === 'internet_caido'));
    const veloz = $derived(data?.speeds?.find(x => x.completa) || data?.speeds?.[0]);
    const lineas = [['internet', 'Internet'], ['router', 'Router']];

    async function cargar() {
        try { data = await api('/api/red'); error = ''; } catch { error = 'No se pudo actualizar la conexión.'; }
    }
    async function medir() {
        if (midiendo) return;
        midiendo = true;
        try { await post('/api/red/velocidad'); toast('Medición lista'); }
        catch (e) { toast(e.message, true); }
        finally { await cargar(); midiendo = false; }
    }
    onMount(() => {
        cargar();
        const t = setInterval(() => { if (!document.hidden && !midiendo) cargar(); }, 30000);
        return () => clearInterval(t);
    });
</script>

<section class="panel estado">
    <h2><Activity size={19} /> Estado de la red</h2>
    {#if error}<p class="muted" role="alert">{error}</p>{/if}
    {#if data}
        <div class="conexion" style:color={data.online == null ? 'var(--ink-2)' : data.online ? 'var(--good-ink)' : 'var(--crit-ink)'}>
            {#if data.online}<Wifi size={22} />{:else if data.online === false}<WifiOff size={22} />{:else}<Cable size={22} />{/if}
            <strong>{data.online == null ? 'Comprobando…' : data.online ? 'Conectado' : 'Sin internet'}</strong>
        </div>
        <p class="muted detalle">{[data.type, data.adapter && data.adapter !== data.type ? data.adapter : '', data.link ? 'Enlace ' + data.link : '', data.signal != null ? 'Señal ' + data.signal + ' %' : '', data.band].filter(Boolean).join(' · ') || 'Sin datos de la conexión'}</p>
        <div class="lat">
            {#each lineas as [k, nombre]}
                {@const st = data[k]}
                <div><small>{nombre}</small><strong>{ms(st?.mean)}</strong>{#if st}<small class="disc">variación {ms(st.jitter)} · pérdida {st.loss} %</small>{/if}</div>
            {/each}
        </div>
        {#if data.history?.length}<GraficaLatencia {data} alto={150} />{/if}
        <a class="mas" href="#internet">Ver historial de 30 días y patrones por hora →</a>
        <div class="abajo">
            <div class="vel">
                <small><Gauge size={14} /> Velocidad del internet de casa</small>
                {#if veloz}
                    <strong>↓ {veloz.down} · ↑ {veloz.up} <span>Mbps</span></strong>
                    <small>{ago(veloz.ts)} · {veloz.completa ? 'prueba completa' : 'prueba rápida'} · latencia {ms(veloz.latency)}</small>
                {:else}<small>Todavía no hay mediciones.</small>{/if}
                <button class="btn" disabled={midiendo || data.measuring} onclick={medir}>{midiendo || data.measuring ? 'Midiendo… unos 20 s' : 'Medir velocidad'}</button>
            </div>
            <div class="vel">
                <small>Último corte</small>
                {#if corte}<strong class="corte">{stamp(corte.ts)}</strong><small>{corte.duration_ms ? 'Duró ' + dur(corte.duration_ms) : ago(corte.ts)}</small>
                {:else}<strong>Ninguno</strong><small>Sin cortes registrados</small>{/if}
            </div>
        </div>
    {:else if !error}<p class="muted">Consultando la red…</p>{/if}
</section>

<style>
    .estado { gap: 12px; }
    h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 1rem; }
    .conexion { display: flex; align-items: center; gap: 10px; } .conexion strong { font-size: 1.3rem; }
    .detalle { margin: 0; overflow-wrap: anywhere; }
    .lat { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .lat div { display: grid; gap: 2px; } .lat strong { font-size: 1.6rem; }
    .disc { color: var(--ink-3); font-size: 12px; }
    .abajo { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .vel { display: grid; gap: 4px; align-content: start; padding: 12px; border-radius: 14px; background: var(--surface-2); min-width: 0; }
    .vel strong { font-size: 1.15rem; } .vel strong span { font-size: .8rem; font-weight: 500; color: var(--ink-3); }
    .vel small { color: var(--ink-2); display: flex; align-items: center; gap: 5px; }
    .vel .btn { margin-top: 6px; min-height: 44px; justify-content: center; }
    .corte { color: var(--crit-ink); }
    .mas { font-size: 13px; color: var(--accent-ink); justify-self: start; }
    @media (max-width: 600px) { .abajo { grid-template-columns: minmax(0, 1fr); } }
</style>
