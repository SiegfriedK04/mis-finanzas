<script>
    import { onMount } from 'svelte';
    import { Activity, Gauge, Wifi, WifiOff, Zap, Laptop, Cable, History } from '@lucide/svelte';
    import Head from '../components/Head.svelte';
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
    const series = [['internet','Internet','var(--accent-ink)'],['router','Router','var(--good-ink)']];
    const max = $derived(Math.max(50,...(data?.history || []).map(p=>Math.max(p.router,p.internet))));
    const x = ts => 1440-(data.ts-ts)/60000;
    function line(key) {
        let last;
        return data.history.map(p=>{
            if (p[key]==null) { last=null; return ''; }
            const cmd = last!=null && p.ts-last<90000 ? 'L':'M';
            last=p.ts;
            return cmd+x(p.ts)+' '+(116-112*p[key]/max);
        }).join(' ');
    }
    async function load() {
        const id=++request;
        try {
            const result=await api('/api/red');
            const rows=days===7 ? result.events : await api('/api/red/eventos?dias='+days);
            if (id===request) { data=result; events=group(rows); error=''; }
        } catch { if(id===request) error='No se pudo actualizar la conexión.'; }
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
        const timer=setInterval(()=>{ if(!document.hidden && !busy) load(); },15000);
        return ()=>clearInterval(timer);
    });
</script>

<Head title="Internet" eyebrow="ESTADO · RED DE CASA">{@render secciones()}</Head>
{#if error}<p role="alert">{error}</p>{/if}
{#if data}
    {@const latest=data.speeds[0]}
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
            <h2><Activity size={19}/> Latencia · últimas 24 h</h2>
            <div class="pair">
                {#each series as [key,name,color]}
                    {@const stat=data[key]}
                    <div><b style:color>{name}</b><strong>{ms(stat?.mean)}</strong>
                        {#if stat}<small>Variación {ms(stat.jitter)} · Pérdida {stat.loss} %</small>{/if}
                    </div>
                {/each}
            </div>
            <small>{max} ms</small>
            <svg class="graph" viewBox="0 0 1440 120" preserveAspectRatio="none" role="img" aria-label="Latencia de internet y del router. Los cortes aparecen en rojo.">
                {#each [4,60,116] as y}<line x1="0" x2="1440" y1={y} y2={y} stroke="var(--line-2)"/>{/each}
                {#each series as [key,name,color]}
                    <path d={line(key)} fill="none" stroke={color} stroke-width="2" vector-effect="non-scaling-stroke"/>
                {/each}
                {#each data.history.filter(p=>!p.online) as p}
                    <line x1={x(p.ts)} x2={x(p.ts)} y1="0" y2="120" stroke="var(--crit)" stroke-width="3" vector-effect="non-scaling-stroke"><title>Corte · {time(p.ts)}</title></line>
                {/each}
            </svg>
            <div class="row"><small>Hace 24 h</small><small class="alert">Rojo · sin internet</small><small>Ahora</small></div>
        </section>
        <section class="panel">
            <h2><Gauge size={19}/> Velocidad</h2>
            {#if latest}
                <div class="pair">
                    <div>Bajada<strong>{latest.down}</strong>Mbps</div>
                    <div>Subida<strong>{latest.up}</strong>Mbps</div>
                </div>
                <p class="muted">{date(latest.ts)} · Latencia en carga {ms(latest.latency)}</p>
            {:else}<p class="muted">Todavía no hay mediciones.</p>{/if}
            <button class="btn primary" disabled={busy || data.measuring} onclick={measure}>{busy || data.measuring?'Midiendo…':'Medir ahora'}</button>
            <p><small>Hasta 25 MB por prueba · Automática cada 6 h</small></p>
            {#if message}<p role="alert">{message}</p>{/if}
            {#if data.speeds.length>1}
                <h3>Anteriores · Mbps</h3>
                {#each data.speeds.slice(1,6) as test}
                    <div class="row entry"><small>{date(test.ts)}</small><b>↓ {test.down} · ↑ {test.up}</b></div>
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
    small{color:var(--ink-2)}
    .graph{width:100%;height:135px;display:block;margin:6px 0}
    .alert{color:var(--crit-ink)}
    .entry{border-top:1px solid var(--line-2);font-size:.88rem;padding:11px 0}
    .log{max-height:420px;overflow:auto}
    select{width:auto}
    @media(max-width:880px){.network{grid-template-columns:minmax(0,1fr)}}
</style>
