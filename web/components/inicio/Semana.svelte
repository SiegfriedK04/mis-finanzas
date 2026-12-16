<script>
    import { api } from '../../lib/api.svelte.js';
    import { money } from '../../lib/fmt.js';
    import { preferences } from '../../lib/profile.svelte.js';
    import { ChevronRight } from '@lucide/svelte';
    let { week, date } = $props();
    let totals=$state([]);
    const labels=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
    const max=$derived(Math.max(.01,...totals));
    const hide=$derived(preferences.values.hideMoney);
    $effect(()=>{
        const current=week;
        totals=[];
        if (!current?.from || hide || current.count>1000) return;
        const controller=new AbortController();
        api('/api/expenses?from='+current.from+'&to='+current.to,{signal:controller.signal}).then(rows=>{
            if(controller.signal.aborted || rows.length!==current.count) return;
            const days=Array(7).fill(0);
            for(const row of rows) days[(new Date(row.date+'T12:00').getDay()+6)%7]+=Number(row.amount);
            totals=days;
        }).catch(()=>{});
        return ()=>controller.abort();
    });
</script>

<header><h2 class="eyebrow">Gastos de la semana</h2><a href="#gastos">Detalle <ChevronRight size={14}/></a></header>
{#if week&&!week.unavailable}
    <div class="total">
        <strong>{money(week.total)}</strong>
        {#if week.previous>0&&!hide}
            <small class:good={week.total<=week.previous}>{week.total===week.previous?'Igual que la semana pasada':money(Math.abs(week.previous-week.total))+(week.total<week.previous?' menos':' más')+' que la semana pasada'}</small>
        {/if}
    </div>
    {#if totals.length}
        <div class="days">
            {#each totals as total,i}
                <div title={labels[i]+' · '+money(total)}>
                    <span><i class:active={i===(new Date(date+'T12:00').getDay()+6)%7} style:height={Math.max(0,total*100/max)+'%'}></i></span>
                    <span class="dia">{labels[i][0]}<span>{labels[i].slice(1)}</span></span>
                </div>
            {/each}
        </div>
    {/if}
    {#if week.count}
        <details>
            <summary>{week.count} {week.count===1?'gasto':'gastos'} · Ver categorías</summary>
            {#each week.categories as c}
                <div class="category">{c.name}<b>{money(c.total)}</b></div>
                {#if !hide}<div class="bar"><i style:width={c.total*100/Math.max(.01,week.categories[0].total)+'%'}></i></div>{/if}
            {/each}
        </details>
    {:else}<p class="muted">Sin gastos esta semana.</p>{/if}
{:else}<p class="muted">{week?'No se pudo cargar.':'Cargando…'}</p>{/if}

<style>
    header,.total,.category,a { display:flex; align-items:center; gap:8px; justify-content:space-between; }
    h2 { letter-spacing:.07em; }
    a { text-decoration:none; font-size:13.5px; gap:2px; }
    .total { justify-content:start; flex-wrap:wrap; align-items:baseline; margin:10px 0; }
    strong { font-size:30px; letter-spacing:-.02em; line-height:1.12; }
    small { color:var(--crit-ink); }
    .good { color:var(--good-ink); }
    .days { display:flex; gap:min(2cqw,10px); font-size:11.5px; text-align:center; color:var(--ink-3); margin-top:auto; }
    .days div { flex:1; min-width:0; }
    .days div > span:first-child { display:flex; align-items:end; height:80px; margin-bottom:5px; }
    i { width:100%; display:block; background:color-mix(in srgb,var(--accent) 35%,transparent); border-radius:7px; min-height:2px; }
    i.active { background:var(--brand-grad); }
    details { font-size:13px; }
    summary { color:var(--ink-3); cursor:pointer; margin-top:6px; }
    .category { margin:8px 0 4px; }
    @container (width < 220px) { .days { font-size:11px; gap:1px; } .days div { overflow:hidden; } strong{font-size:22px} }
    @media(width < 820px){ .days div > span:first-child{height:64px} .dia span { display:none } strong {font-size:28px} a { margin-block:-12px; } summary,a{min-height:44px;line-height:44px} summary{margin-bottom:-10px} }
</style>
