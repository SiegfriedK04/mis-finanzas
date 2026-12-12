<script>
    // Every expense of a month (filter by category, search), the drafts from Gmail / photos to confirm first, and the
    // ways in: "+ Gasto" by hand, "Foto de recibo", "Revisar Gmail".
    import { session, api, post, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, today, day, SOURCE, photoData } from '../lib/fmt.js';
    import Pagos from './Pagos.svelte';
    import {ledger,detailed,personFor,selectPerson} from '../lib/profile.svelte.js';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';

    const views={resumen:'Resumen',movimientos:'Movimientos',fijos:'Pagos fijos',revisar:'Por revisar'};
    const tab=$derived(Object.hasOwn(views,ui.expenseTab)?ui.expenseTab:'resumen');
    let menu=$state(false),startKind=$state('');
    const month=$derived(ledger.month);
    function switchTo(id){
        if(id!=='fijos')startKind='';
        menu=false;ui.expenseTab=id;
        history.replaceState(null,'','#gastos?vista='+id);
    }
    let period = $state('month'), anchor = $state(today()), year = $state(Number(today().slice(0,4))), category = $state(''), q = $state('');
    let rows = $state(null), summary = $state(null), drafts = $state([]), cats = $state([]), projects = $state([]), people = $state([]), person = $state(''), editing = $state(null), adding = $state(false), busy = $state(''), photoInput;
    function iso(d){ return d.toLocaleDateString('en-CA'); }
    function dates(){
        if(period==='month') return {month};
        if(period==='year') return {from:`${year}-01-01`,to:`${year}-12-31`};
        const d=new Date(`${anchor}T12:00:00`), monday=new Date(d); monday.setDate(d.getDate()-((d.getDay()+6)%7)); const sunday=new Date(monday); sunday.setDate(monday.getDate()+6);
        return {from:iso(monday),to:iso(sunday)};
    }
    const periodLabel = $derived(period==='month' ? monthName(month) : period==='year' ? String(year) : `Semana del ${day(dates().from)} al ${day(dates().to)}`);
    $effect(() => {
        ui.refresh;
        let current=true;
        period; anchor; year; month;
        const params = new URLSearchParams({ ...dates(), ...(category && tab==='movimientos' ? { category } : {}), ...(person ? { person } : {}), ...(tab==='movimientos'&&q.trim() ? { q: q.trim() } : {}) });
        api(`/api/expenses?${params}`).then(v => { if(current)rows = v; }).catch(e => toast(e.message, true));
        if(period==='month') api(`/api/summary?month=${month}${person?`&person=${person}`:''}`).then(v=>{if(current)summary=v}).catch(()=>{}); else summary=null;
        api('/api/drafts').then(v => { if(current)drafts = v; }).catch(() => {});
        return ()=>{current=false};
    });
    $effect(() => { ui.refresh; api('/api/categories').then(v => { cats = v; }).catch(() => {}); api('/api/projects').then(v => { projects = v; }).catch(() => {}); api('/api/people').then(v => { people = v; if (!person) { person=personFor(v); } }).catch(() => {}); });
    const catOf = (id) => cats.find(c => c.id === id);
    const projectOf = (id) => projects.find(p => p.id === id);
    const total = $derived((rows || []).reduce((a, r) => a + (r.amount || 0), 0));
    const fixedTotal = $derived((rows || []).filter(r=>r.recurring_id||r.source==='recurring').reduce((a,r)=>a+(r.amount||0),0));
    const extraTotal = $derived(total-fixedTotal);

    async function confirm(d) {
        if (d.amount == null) { editing = d; return; }
        try { await api(`/api/expenses/${d.id}`, { method: 'PATCH', body: { status: 'confirmed' } }); toast(`Confirmado: ${money(d.amount)} ${d.vendor || ''}`); changed(); } catch (e) { toast(e.message, true); }
    }
    async function reread(d) {
        busy = `r${d.id}`;
        try { await post(`/api/expenses/${d.id}/reread`); toast('Leído de nuevo'); changed(); } catch (e) { toast(e.message, true); }
        busy = '';
    }
    async function photo(e) {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!file) { return; }
        busy = 'photo';
        try { const p = await photoData(file); const d = await post('/api/expenses/photo', p); toast('Leído: revísalo y confirma'); changed(); editing = d;switchTo('revisar'); }
        catch (err) { toast(err.message, true); }
        busy = '';
    }
    async function syncNow() {
        busy = 'gmail';
        try { const r = await post('/api/gmail/sync'); toast(r ? `Gmail: ${r.read} correos revisados, ${r.added} nuevos` : 'Ya se estaba revisando'); changed(); } catch (e) { toast(e.message, true); }
        busy = '';
    }
</script>

<Head title="Gastos" eyebrow={tab==='fijos'?'Facturas y suscripciones':tab==='revisar'?'Recibos sin confirmar':periodLabel}>
    <button class="btn primary" aria-expanded={menu} onclick={()=>menu=!menu}>+ Agregar</button>
</Head>
<div class="tabs">
    {#each Object.entries(views) as [key,label]}
        <button class:chosen={tab===key} aria-pressed={tab===key} onclick={()=>switchTo(key)}>{label}{key==='revisar'&&drafts.length?' · '+drafts.length:''}</button>
    {/each}
</div>
{#if menu}
    <div class="panel addmenu">
        <button class="btn" onclick={()=>{adding=true;menu=false}}>Gasto</button>
        {#each [['bill','Factura'],['subscription','Suscripción']] as [kind,label]}
            <button class="btn" onclick={()=>{startKind=kind;switchTo('fijos')}}>{label}</button>
        {/each}
        <button class="btn" onclick={()=>{menu=false;photoInput.click()}} disabled={!!busy}>Foto de recibo</button>
        {#if session.integrations}<button class="btn" onclick={syncNow} disabled={!!busy}>{busy==='gmail'?'Revisando…':'Revisar Gmail'}</button>{/if}
    </div>
{/if}
<input type="file" accept="image/*" hidden bind:this={photoInput} onchange={photo} />
{#if adding}<ExpenseForm categories={cats} {projects} {people} onclose={() => { adding = false; }} />{/if}
{#if editing}<ExpenseForm expense={editing} categories={cats} {projects} {people} onclose={() => { editing = null; }} />{/if}

{#if tab==='fijos'}
    <Pagos bind:startKind/>
{:else if tab==='revisar'}
    {#if !drafts.length}<section class="panel"><p class="empty">No quedan recibos por revisar.</p></section>{/if}
{#if drafts.length}
    <section class="panel drafts">
        <header><h2 class="grow">Por revisar ({drafts.length})</h2><span class="muted small">Llegaron de Gmail o de una foto. Solo cuentan cuando los confirmas.</span></header>
        <ul class="list">
            {#each drafts as d (d.id)}
                {@const c = catOf(d.category_id)}
                <li>
                    <CategoryIcon name={c?.name || 'Otros'} color={c?.color || '#888'} />
                    <button class="grow txt" onclick={() => { editing = d; }}>
                        <b>{d.vendor || 'Sin nombre'}</b>
                        <small class="muted">{day(d.date)} · {SOURCE[d.source]} · {d.data?.summary || d.data?.subject || ''}</small>
                        {#if d.note?.startsWith('Sin leer')}<small class="warnline">{d.note}</small>{/if}
                        {#if d.duplicate}<small class="warnline">¿Repetido? Ya hay {money(d.duplicate.amount)} en {d.duplicate.vendor} el {day(d.duplicate.date)}</small>{/if}
                    </button>
                    <b class="num">{money(d.amount)}</b>
                    {#if d.data?.raw}<button class="btn sm" disabled={!!busy} onclick={() => reread(d)}>{busy === `r${d.id}` ? 'Leyendo…' : 'Leer con IA'}</button>{/if}
                    <button class="btn sm" onclick={() => { editing = d; }}>Revisar</button>
                    <button class="btn sm primary" onclick={() => confirm(d)}>Confirmar</button>
                </li>
            {/each}
        </ul>
    </section>
{/if}

{:else}
<div class="filters"><section class="panel">
    <header>
        <div class="seg"><button class:on={period==='week'} onclick={()=>period='week'}>Semana</button><button class:on={period==='month'} onclick={()=>period='month'}>Mes</button><button class:on={period==='year'} onclick={()=>period='year'}>Año</button></div>
        {#if period==='month'}<MonthPicker bind:value={ledger.month}/>{:else if period==='week'}<input class="flt date" type="date" bind:value={anchor} aria-label="Semana que contiene esta fecha"/>{:else}<input class="flt year" type="number" min="2000" max="2100" bind:value={year} aria-label="Año"/>{/if}
        <span class="grow"></span>
        <select class="flt" bind:value={person} onchange={e=>selectPerson(e.currentTarget.value)} aria-label="Persona">{#each people as p (p.id)}<option value={String(p.id)}>{p.name}</option>{/each}</select>
        {#if tab==='movimientos'}<select class="flt" bind:value={category} aria-label="Categoría"><option value="">Todas las categorías</option>{#each cats as c (c.id)}<option value={String(c.id)}>{c.name}</option>{/each}</select>
        <input class="flt" type="search" placeholder="Buscar comercio o nota" bind:value={q} />
        {#if period==='month'}<a class="btn ghost sm" href="/api/export.csv?month={month}" download>Exportar CSV</a>{/if}
        {/if}
    </header>
</section></div>
<div class="kpis"><div class="panel kpi"><small>GASTADO EN EL PERÍODO</small><b>{money(total)}</b></div><div class="panel kpi"><small>PAGOS FIJOS PAGADOS</small><b>{money(fixedTotal)}</b></div><div class="panel kpi"><small>GASTOS ADICIONALES</small><b>{money(extraTotal)}</b></div>{#if period==='month'}<div class="panel kpi"><small>FIJOS AÚN PENDIENTES</small><b>{money(summary?.scheduledRecurring||0)}</b></div>{/if}</div>

{#if tab==='resumen' && period==='month' && summary?.scheduledPayments?.length}
    <section class="panel pending"><header><h2 class="grow">Pagos fijos por realizar</h2><span class="muted small">Pendientes del mes · <a href="#pagos">Gestionar pagos</a></span></header><ul class="list">{#each (detailed()?summary.scheduledPayments:summary.scheduledPayments.slice(0,3)) as p (p.id+p.due)}<li><div class="grow"><b>{p.name}</b><small class="muted">{day(p.due)} · {p.person_name}</small></div><span class="chip">Pendiente</span><b class="num">{money(p.amount)}</b></li>{/each}</ul></section>
{/if}

<section class="panel">
    <header><h2 class="grow">{tab==='resumen'?'Últimos movimientos':'Movimientos'} · {rows?.length||0}</h2>
    {#if tab==='resumen'}<button class="btn ghost" onclick={()=>switchTo('movimientos')}>Ver todos</button>{/if}</header>
    {#if rows && !rows.length}<p class="empty">Sin gastos {category || q ? 'con ese filtro' : 'en este período'}. Agrégalos con "+ Gasto", una foto o Gmail.</p>{/if}
    <ul class="list">
        {#each (tab==='resumen'&&!detailed()?(rows||[]).slice(0,5):rows||[]) as r (r.id)}
            {@const c = catOf(r.category_id)}
            <li>
                <CategoryIcon name={c?.name || 'Otros'} color={c?.color || '#888'} />
                <button class="grow txt" onclick={() => { editing = r; }}>
                    <b>{r.vendor || c?.name || 'Gasto'}</b>
                    <small class="muted">{day(r.date)} · {c?.name || 'Otros'}{r.project_id ? ` · ${projectOf(r.project_id)?.name || 'Proyecto'}` : ''}{detailed()&&r.method ? ` · ${r.method}` : ''}{detailed()&&r.note ? ` · ${r.note}` : ''}</small>
                </button>
                {#if detailed() && r.created_by}<small class="muted">{r.created_by==='owner'?'Gabriel':'Stephany'}</small>{/if}
                {#if r.recurring_id}<span class="chip">Fijo</span>{:else if detailed() && r.source !== 'manual'}<span class="chip">{SOURCE[r.source] || r.source}</span>{/if}
                <b class="num amt">{money(r.amount)}</b>
            </li>
        {/each}
    </ul>
</section>

{/if}
<style>
    .tabs{display:grid;grid-template-columns:repeat(4,1fr);background:var(--surface-3);padding:4px;gap:4px;border-radius:16px;margin-bottom:var(--gap)}
    .tabs button{background:none;border:0;border-radius:12px;min-height:42px;font-weight:550;cursor:pointer;color:var(--ink-2);font-size:14px}
    .tabs .chosen{background:var(--raised);color:var(--accent-ink);box-shadow:0 2px 6px #0001}
    .filters,.addmenu{margin-bottom:var(--gap)}.addmenu{flex-direction:row;flex-wrap:wrap}
    @media(max-width:650px){.tabs{grid-template-columns:1fr 1fr}.kpis .kpi b{font-size:19px}.list li{flex-wrap:wrap}.list li .grow{min-width:100px}}

    .kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:var(--gap); margin-bottom:var(--gap); } .kpi { display:flex; flex-direction:column; gap:5px; } .kpi b { font-size:24px; } .pending { margin-bottom:var(--gap); }
    .drafts { margin-bottom: var(--gap); border-color: color-mix(in srgb, var(--warn) 35%, var(--line)); }
    .txt { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; }
    .list li>.grow { display:flex; flex-direction:column; gap:4px; }
    .txt b { font-weight: 500; }
    .txt small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .amt { min-width: 90px; text-align: right; }
    .flt { width: auto !important; min-width: 180px; }
    .date { min-width:145px; } .year { min-width:90px; width:100px!important; }
    @media(max-width:900px){.kpis{grid-template-columns:repeat(2,1fr)}}
    @media(max-width:560px){
        .kpis{grid-template-columns:1fr}
        .panel > header { align-items:stretch; }
        .panel > header .seg { flex-basis:100%; }
        .flt { width:100% !important; min-width:0; }
        .panel > header :global(.mp) { flex-basis:100%; }
        .panel > header .btn { width:100%; }
        .list > li { gap:9px; }
        .list .txt small { max-width:100%; }
    }
</style>
