<script>
    import { onMount } from 'svelte';
    import { Activity, Gauge, Wifi, WifiOff, Zap, Laptop, Cable, History, CalendarClock, CloudOff } from '@lucide/svelte';
    import Linea from '../components/graficas/Linea.svelte';
    import Barras from '../components/graficas/Barras.svelte';
    import MapaHoras from '../components/graficas/MapaHoras.svelte';
    import Head from '../components/Head.svelte';
    import GraficaLatencia from '../components/red/GraficaLatencia.svelte';
    import { api, post } from '../lib/api.svelte.js';

    let { secciones } = $props();
    let data = $state(), error = $state(''), busy = $state(false), message = $state('');
    let days = $state(7), events = $state([]), request = 0;
    const stamp = (ts,options) => new Date(ts).toLocaleString('es-PA',{timeZone:'America/Panama',...options});
    const date = ts => stamp(ts,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});   // «13 dic, 2:19 p. m.»
    const time = ts => stamp(ts,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const ms = n => n == null ? '—' : n+' ms';
    const labels = {
        internet_caido:[WifiOff,'Se cayó el internet','internet_vuelve'], internet_vuelve:[Wifi,'Volvió el internet'],
        router_caido:[Cable,'El router dejó de responder','router_vuelve'], router_vuelve:[Cable,'Volvió el router'],
        luz_bateria:[Zap,'Se fue la luz, la laptop siguió con batería','luz_vuelve'], luz_vuelve:[Zap,'Volvió la luz'],
        adaptador_desconectado:[Cable,'Se desconectó el adaptador','adaptador_conectado'],
        adaptador_conectado:[Cable,'Se conectó el adaptador'], latencia_alta:[Activity,'Respuesta lenta'],
        servidor_arranca:[Laptop,'La app se reinició']
    };
    function group(rows) {
        const groups = new Map(), returns = new Map();
        for (const e of rows) {
            const [icon,text,back] = labels[e.kind] || [Activity,'Cambio de conexión'];
            const larga = stamp(e.ts,{weekday:'long',day:'numeric',month:'long'}), day = larga[0].toUpperCase() + larga.slice(1);
            if (!groups.has(day)) groups.set(day,[]);
            const duration = returns.get(back);
            let detail = e.detail || '';
            if (duration != null) detail = Math.max(1,Math.round(duration/60000))+' min';
            if (e.kind==='servidor_arranca' && e.duration_ms>120000) detail = 'Última señal hace '+Math.round(e.duration_ms/60000)+' min';
            groups.get(day).push({icon,text,detail,ts:e.ts,alert:!!back});
            if (back) returns.delete(back);
            else if (e.duration_ms != null) returns.set(e.kind,e.duration_ms);
        }
        return Array.from(groups);
    }
    const series = [['internet','Internet','var(--serie-1)'],['router','Router','var(--serie-2)']];
    // 24 h sale de la memoria (un ping por minuto); 7 y 30 días, de los resúmenes guardados cada 5 minutos.
    let rango = $state('24h'), hist = $state(null), mes = $state(null);
    const histRango = $derived(rango !== '24h' && hist?.rango === rango ? hist : null);
    async function cargarHist() {
        try {
            mes = await api('/api/red/historial?rango=30d');
            hist = rango === '30d' ? mes : rango === '7d' ? await api('/api/red/historial?rango=7d') : null;
        } catch { /* las gráficas de historial quedan vacías */ }
    }
    function elegir(r) { rango = r; if (r !== '24h') cargarHist(); }
    const dia = 86400000;
    // Barras de los últimos 30 días: minutos sin internet por día (los días sin cortes van en cero).
    const cortes = $derived.by(() => {
        if (!mes) return [];
        const por = new Map(mes.cortes.map(c => [c.fecha, c]));
        return Array.from({ length: 30 }, (_, i) => {
            const ts = mes.hasta - (29 - i) * dia, fecha = new Date(ts - 5*3600000).toISOString().slice(0,10), c = por.get(fecha);
            const etiqueta = stamp(ts,{day:'numeric',month:'short'});
            return { clave: fecha, etiqueta, valor: c?.internetMin || 0,
                texto: c ? c.internet + (c.internet === 1 ? ' corte' : ' cortes') + ', ' + c.internetMin + ' min sin internet' + (c.luz ? ' · ' + c.luz + ' de luz (' + c.luzMin + ' min)' : '') : 'Sin cortes' };
        });
    });
    const totalCortes = $derived((mes?.cortes || []).reduce((a,c) => a + c.internet, 0));
    // La automática (rápida, una conexión) sale más baja que la real: si hay al menos 2 completas, la gráfica usa solo esas.
    const completas = $derived((data?.speeds || []).filter(x => x.completa));
    const velocidades = $derived([...(completas.length > 1 ? completas : data?.speeds || [])].reverse());
    async function load() {
        const id=++request;
        try {
            const result=await api('/api/red');
            const rows=days===7 ? result.events : await api('/api/red/eventos?dias='+days);
            if (id===request) { data=result; events=group(rows); error=''; }
        } catch { if(id===request) error='No se pudo actualizar la conexión.'; }
    }
    // Medición automática cada 6 h: se puede apagar (por ejemplo, antes de una presentación).
    let auto = $state(null), autoBusy = $state(false);
    async function cambiarAuto() {
        autoBusy = true;
        try { auto = (await post('/api/sistema/velocidad', { activa: !auto })).activa; }
        catch (e) { message = e.message; }
        finally { autoBusy = false; }
    }
    async function measure() {
        busy=true;
        message='';
        try { await post('/api/red/velocidad'); }
        catch(e) { message=e.message; }
        finally { await load(); busy=false; }
    }
    onMount(()=>{
        load();
        cargarHist();
        api('/api/sistema/velocidad').then(r => { auto = r.activa; }).catch(() => {});
        const timer=setInterval(()=>{ if(!document.hidden && !busy) load(); },15000);
        return ()=>clearInterval(timer);
    });
</script>

<Head title="Internet" eyebrow="ESTADO · RED DE CASA">{@render secciones()}</Head>
{#if error}<p role="alert">{error}</p>{/if}
{#if data}
    {@const latest=data.speeds.find(x=>x.completa) || data.speeds[0]}
    <div class="network">
        <section class="panel wide status">
            <div style:color={data.online==null?'var(--ink-2)':data.online?'var(--good-ink)':'var(--crit-ink)'}>
                {#if data.online}<Wifi size={24}/>{:else}<WifiOff size={24}/>{/if}
                <strong>{data.online==null?'Comprobando…':data.online?'Conectado':'Sin internet'}</strong>
            </div>
            {#if data.since != null}<small>Desde {date(data.since)}</small>{/if}
            <span>{[data.type,data.adapter !== data.type ? data.adapter : '',data.link,data.signal!=null?'Señal '+data.signal+' %':'',data.band].filter(Boolean).join(' · ')}</span>
        </section>
        <section class="panel wide">
            <div class="row">
                <h2><Activity size={19}/> Latencia</h2>
                <div class="seg" role="group" aria-label="Periodo de la latencia">
                    {#each [['24h','24 h'],['7d','7 días'],['30d','30 días']] as [id,nombre]}<button class:on={rango===id} aria-pressed={rango===id} onclick={()=>elegir(id)}>{nombre}</button>{/each}
                </div>
            </div>
            <div class="pair">
                {#each series as [key,name,color]}
                    {@const stat=data[key]}
                    {@const r=histRango?.resumen?.[key]}
                    <div><b class="nombre"><i style:background={color}></i>{name}</b><strong>{ms(r ? r.prom : stat?.mean)}</strong>
                        {#if r}<small>Promedio · máx. {ms(r.max)} · 95 % de las veces bajo {ms(r.p95)}</small>
                        {:else if stat}<small>Ahora · variación {ms(stat.jitter)} · pérdida {stat.loss} %</small>{/if}
                    </div>
                {/each}
            </div>
            {#if rango === '24h'}<GraficaLatencia {data} />
            {:else if histRango}<GraficaLatencia {data} hist={histRango} />
            {:else}<p class="muted">Cargando el historial…</p>{/if}
            {#if histRango?.resumen?.offline}<p class="muted"><small>Tiempo sin internet en el periodo: {Math.round(histRango.resumen.offline.prom * 10) / 10} %</small></p>{/if}
        </section>
        <section class="panel">
            <h2><CloudOff size={19}/> Cortes por día · 30 días</h2>
            <p class="muted"><small>{totalCortes ? totalCortes + (totalCortes === 1 ? ' corte' : ' cortes') + ' en 30 días. La altura es el tiempo sin internet.' : 'Minutos sin internet por día.'}</small></p>
            <Barras items={cortes} unidad=" min" color="var(--serie-1)" etiqueta="Minutos sin internet por día en los últimos 30 días" vacio="Sin cortes en los últimos 30 días." />
        </section>
        <section class="panel">
            <h2><CalendarClock size={19}/> Latencia por hora · 2 semanas</h2>
            <p class="muted"><small>Promedio de cada hora según el día. Lo oscuro es donde internet responde más lento.</small></p>
            {#if mes}<MapaHoras dias={mes.patron.internet.dias} unidad=" ms" etiqueta="Patrón semanal de la latencia de internet" />{:else}<p class="muted">Cargando…</p>{/if}
        </section>
        <section class="panel">
            <h2><Gauge size={19}/> Velocidad</h2>
            {#if latest}
                <div class="pair">
                    <div>Bajada<strong>{latest.down}</strong>Mbps</div>
                    <div>Subida<strong>{latest.up}</strong>Mbps</div>
                </div>
                <p class="muted">{date(latest.ts)} · {latest.completa ? 'Prueba completa · ' + latest.conexiones + ' conexiones · ' + latest.datosMB + ' MB' : 'Prueba rápida'}</p>
                <p class="muted">Latencia {ms(latest.latency)}{latest.latencyLoaded != null ? ' · con la red cargada ' + ms(latest.latencyLoaded) : ''}</p>
            {:else}<p class="muted">Todavía no hay mediciones.</p>{/if}
            <button class="btn primary" disabled={busy || data.measuring} onclick={measure}>{busy || data.measuring?'Midiendo… unos 20 s':'Medir ahora'}</button>
            <p><small>«Medir ahora» hace la prueba completa, como Ookla: 6 conexiones a la vez, unos 20 s y hasta 600 MB de tráfico (no se guarda nada en la laptop). Mide el internet de la casa desde la laptop, así que el Wi‑Fi de la laptop pone el techo. La automática, cada 6 h, es rápida (hasta 25 MB) y sale más baja.</small></p>
            {#if auto != null}<label class="auto"><input type="checkbox" checked={auto} disabled={autoBusy} onchange={cambiarAuto}/> Medición automática cada 6 h{auto ? '' : ' (apagada)'}</label>{/if}
            {#if message}<p role="alert">{message}</p>{/if}
            {#if velocidades.length>1}
                <h3>Historial · Mbps{completas.length > 1 ? ' · pruebas completas' : ''}</h3>
                <Linea puntos={velocidades} series={[{key:'down',nombre:'Bajada',color:'var(--serie-1)'},{key:'up',nombre:'Subida',color:'var(--serie-2)'}]}
                    desde={velocidades[0].ts} hasta={Math.max(Date.now(), velocidades.at(-1).ts)} paso={Infinity} unidad=" Mbps" alto={160} conPuntos
                    etiqueta="Velocidad de bajada y subida en las últimas mediciones" />
            {/if}
            {#if data.speeds.length>1}
                <h3>Anteriores · Mbps</h3>
                {#each data.speeds.filter(x=>x!==latest).slice(0,5) as test}
                    <div class="row entry"><small>{date(test.ts)}</small><b>↓ {test.down} · ↑ {test.up}{test.completa ? '' : ' · rápida'}</b></div>
                {/each}
            {/if}
        </section>
        <section class="panel">
            <div class="row">
                <h2><History size={19}/> Eventos</h2>
                <select aria-label="Días de eventos" value={days} onchange={e=>{days=Number(e.currentTarget.value);load()}}>
                    {#each [7,30,90] as n}<option value={n}>{n} días</option>{/each}
                </select>
            </div>
            <div class="log">
                {#each events as [day,items]}
                    <h3>{day}</h3>
                    {#each items as item}
                        {@const Icon=item.icon}
                        <div class="entry"><small>{time(item.ts)}</small><span class:alert={item.alert}><Icon size={16}/></span>
                            <span>{item.text}{item.detail?' · '+item.detail:''}</span></div>
                    {/each}
                {:else}<p class="muted">Sin eventos en estos días.</p>{/each}
            </div>
        </section>
    </div>
{:else if !error}<p class="muted">Consultando la red…</p>{/if}

<style>
    .network{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
    .network section{margin:0;min-width:0}
    .wide{grid-column:1/-1}
    .status,.status div,h2,.row,.entry{display:flex;align-items:center;gap:10px}
    .status{flex-wrap:wrap;justify-content:space-between}
    .status span{overflow-wrap:anywhere}
    .status strong{font-size:1.3rem}
    h2{font-size:1rem;margin:0}
    h3{font-size:.85rem;margin:20px 0 8px}
    .row{justify-content:space-between}
    .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0}
    .pair strong{display:block;font-size:1.7rem;margin:4px 0}
    .nombre{display:flex;align-items:center;gap:6px}
    .nombre i{width:10px;height:10px;border-radius:50%}
    .row{flex-wrap:wrap}
    small{color:var(--ink-2)}
    .alert{color:var(--crit-ink)}
    .entry{border-top:1px solid var(--line-2);font-size:.88rem;padding:11px 0}
    .log{max-height:420px;overflow:auto}
    select{width:auto}
    @media(max-width:880px){.network{grid-template-columns:minmax(0,1fr)}}
    .auto { display:flex; align-items:center; gap:.5rem; min-height:44px; font-size:.9rem; color:var(--ink-2); }
    .auto input { width:20px; height:20px; }
</style>
