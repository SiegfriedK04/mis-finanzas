<script>
    import { api, ui, toast } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, day } from '../lib/fmt.js';
    import {ledger,detailed,personFor,selectPerson} from '../lib/profile.svelte.js';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';
    import { WalletCards, ReceiptText, CalendarClock, PiggyBank, SlidersHorizontal, CircleDollarSign, ArrowRight, ListFilter } from '@lucide/svelte';

    const month=$derived(ledger.month);
    const remaining=$derived.by(()=>{
        const now=new Date(),[y,m]=month.split('-').map(Number);
        return month<thisMonth()?0:new Date(y,m,0).getDate()-(month===thisMonth()?now.getDate()-1:0);
    });
    let summary=$state(null), expenses=$state([]), people=$state([]), person=$state(''), category=$state(''), type=$state('all'), loading=$state(true);

    $effect(() => {
        ui.refresh; const selected=person; month;
        if (!selected) return;
        let current=true;
        loading=true;
        Promise.all([
            api(`/api/summary?month=${month}&person=${selected}`),
            api(`/api/expenses?month=${month}&person=${selected}`),
        ]).then(([s, rows])=>{ if(!current)return;summary=s; expenses=rows; }).catch(error=>toast(error.message,true)).finally(()=>{if(current)loading=false});
        return ()=>{current=false};
    });
    $effect(() => { api('/api/people').then(rows=>{people=rows;if(!person)person=personFor(rows)}).catch(error=>toast(error.message,true)); });

    $effect(()=>{if(!detailed()){type='all';category=''}});
    const catOf=id=>summary?.categories.find(c=>c.id===id);
    const paidMovements=$derived(expenses.map(row=>({id:`expense-${row.id}`,name:row.vendor||catOf(row.category_id)?.name||'Gasto',amount:row.amount||0,date:row.date,category_id:row.category_id,kind:row.recurring_id||row.source==='recurring'?'fixed':'additional',state:'Pagado'})));
    const pendingMovements=$derived((summary?.scheduledPayments||[]).map(row=>({id:`pending-${row.id}-${row.due}`,name:row.name,amount:row.amount||0,date:row.due,category_id:row.category_id,kind:'pending',state:'Pendiente'})));
    const movements=$derived([...paidMovements,...pendingMovements].filter(row=>(!category||String(row.category_id)===category)&&(type==='all'||type===row.kind||(type==='fixed'&&row.kind==='pending'))).sort((a,b)=>b.date.localeCompare(a.date)));
    const categoryBreakdown=$derived((summary?.categories||[]).map(cat=>({
        ...cat,
        total:movements.filter(row=>row.category_id===cat.id).reduce((sum,row)=>sum+row.amount,0),
        count:movements.filter(row=>row.category_id===cat.id).length,
    })).filter(cat=>cat.total>0).sort((a,b)=>b.total-a.total));
    const breakdownTotal=$derived(categoryBreakdown.reduce((sum,cat)=>sum+cat.total,0));
    const chartBackground=$derived(categoryBreakdown.length ? `conic-gradient(${categoryBreakdown.map((cat,index)=>{
        const before=categoryBreakdown.slice(0,index).reduce((sum,item)=>sum+item.total,0)/breakdownTotal*100;
        const after=(categoryBreakdown.slice(0,index+1).reduce((sum,item)=>sum+item.total,0)/breakdownTotal*100);
        return `${cat.color||'#8e8e93'} ${before}% ${after}%`;
    }).join(',')})` : 'var(--surface-3)');
    const expected=$derived(summary?.incomesExpected||0), spent=$derived(summary?.total||0), pending=$derived(summary?.scheduledRecurring||0), goals=$derived(summary?.goalReserve||0);
    const available=$derived(summary?.cashAvailable??0);
    const committed=$derived(spent+pending+goals);
    const commitmentPct=$derived(expected?Math.min(100,Math.round(committed/expected*100)):0);
    const selectedPerson=$derived(people.find(p=>String(p.id)===person)?.name||'Familia');
</script>

<Head title="Presupuesto del hogar" eyebrow={`${monthName(month)} · ${selectedPerson}`} />

<section class="panel filters">
    <div class="filter-main"><div class="filter-label"><ListFilter size={16}/><span>Vista</span></div><div class="seg">{#each people as p (p.id)}<button class:on={person===String(p.id)} onclick={()=>{person=String(p.id);selectPerson(p.id)}}>{p.name}</button>{/each}</div></div>
    <div class="filter-group" class:short={!detailed()}><MonthPicker bind:value={ledger.month}/>{#if detailed()}<select bind:value={type} aria-label="Tipo de gasto"><option value="all">Todos los movimientos</option><option value="fixed">Pagos fijos</option><option value="additional">Gastos adicionales</option><option value="pending">Pendientes por pagar</option></select><select bind:value={category} aria-label="Categoría"><option value="">Todas las categorías</option>{#each summary?.categories||[] as cat (cat.id)}<option value={String(cat.id)}>{cat.name}</option>{/each}</select>{/if}</div>
</section>

{#if loading || !summary}
    <section class="panel loading"><span></span><div><b>Preparando el presupuesto</b><small class="muted">Calculando ingresos, movimientos y compromisos…</small></div></section>
{:else}
    <section class="balance-hero" class:negative={available<0}>
        <div class="balance-copy"><span class="hero-icon"><CircleDollarSign size={25}/></span><div><span class="eyebrow">DISPONIBLE PROYECTADO</span><strong>{money(available)}</strong><p>{#if remaining && available>=0}{money(available/remaining)} por día · {remaining} días del período{:else if available<0}Los compromisos superan los ingresos previstos.{:else}Cierre del período{/if}</p></div></div>
        <div class="balance-meter"><div class="meter-label"><span>{commitmentPct}% comprometido</span><b>{money(committed)} de {money(expected)}</b></div><div class="meter"><i style:width={`${commitmentPct}%`}></i></div></div>
    </section>

    <div class="kpis">
        <article class="panel kpi income"><span class="kpi-icon"><WalletCards size={19}/></span><div><small>INGRESOS PREVISTOS</small><b>{money(expected)}</b><p>Incluye ingresos adicionales</p></div></article>
        <article class="panel kpi spent"><span class="kpi-icon"><ReceiptText size={19}/></span><div><small>GASTADO HASTA HOY</small><b>{money(spent)}</b><p>{expenses.length} movimiento{expenses.length===1?'':'s'}</p></div></article>
        <article class="panel kpi pending"><span class="kpi-icon"><CalendarClock size={19}/></span><div><small>POR PAGAR ESTE MES</small><b>{money(pending)}</b><p>{summary.scheduledPayments?.length||0} compromiso{summary.scheduledPayments?.length===1?'':'s'}</p></div></article>
        <article class="panel kpi goals"><span class="kpi-icon"><PiggyBank size={19}/></span><div><small>RESERVADO PARA METAS</small><b>{money(goals)}</b><p>Ahorro comprometido</p></div></article>
    </div>

    {#if detailed()}<section class="panel flow">
        <header><div><h2>Cómo se distribuye el ingreso</h2><p class="muted small">Distribución prevista para {selectedPerson}. Los filtros solo afectan el desglose inferior.</p></div></header>
        <div class="flow-line"><div><small>Ingreso</small><b>{money(expected)}</b></div><ArrowRight/><div><small>Gastado</small><b>{money(spent)}</b></div><ArrowRight/><div><small>Por pagar</small><b>{money(pending)}</b></div><ArrowRight/><div><small>Metas</small><b>{money(goals)}</b></div><ArrowRight/><div class="flow-result"><small>Disponible</small><b>{money(available)}</b></div></div>
    </section>

    {/if}
    <div class="budget-grid" class:quick={!detailed()}>
        <section class="panel distribution">
            <header><div><h2>Distribución por categoría</h2><p class="muted small">{type==='all'?'Gastos realizados y compromisos pendientes':type==='fixed'?'Pagos fijos realizados y pendientes':type==='additional'?'Compras y gastos no recurrentes':'Compromisos todavía pendientes'}.</p></div><span class="total-chip">{money(breakdownTotal)}</span></header>
            {#if categoryBreakdown.length}
                <div class="chart-area"><div class="donut" style:background={chartBackground}><div><b>{money(breakdownTotal)}</b><small>Total filtrado</small></div></div><div class="legend">{#each categoryBreakdown as cat (cat.id)}<button class:active={category===String(cat.id)} onclick={()=>category=category===String(cat.id)?'':String(cat.id)} style:--cat={cat.color||'#8e8e93'}><CategoryIcon name={cat.name} color={cat.color||'#8e8e93'}/><span class="name"><b>{cat.name}</b><small>{cat.count} movimiento{cat.count===1?'':'s'}</small><i class="share"><em style:width={`${Math.round(cat.total/breakdownTotal*100)}%`}></em></i></span><span class="amount"><b>{money(cat.total)}</b><small>{Math.round(cat.total/breakdownTotal*100)} %</small></span></button>{/each}</div></div>
            {:else}<div class="empty"><SlidersHorizontal size={24}/><b>Sin movimientos con estos filtros</b><span>Cambia la categoría o el tipo para ampliar la vista.</span></div>{/if}
        </section>

        {#if detailed()}<section class="panel movements-panel">
            <header><div><h2>Movimientos del presupuesto</h2><p class="muted small">Pagado y pendiente en una misma vista.</p></div><span class="total-chip">{movements.length}</span></header>
            {#if movements.length}<ul class="movement-list">{#each movements as row (row.id)}{@const cat=catOf(row.category_id)}<li><CategoryIcon name={cat?.name||'Otros'} color={cat?.color||'#8e8e93'}/><div class="grow"><b>{row.name}</b><small>{day(row.date)} · {cat?.name||'Otros'}</small></div><span class="state {row.kind}">{row.state}</span><strong>{money(row.amount)}</strong></li>{/each}</ul>{:else}<div class="empty compact"><b>No hay movimientos</b><span>Esta selección no contiene registros.</span></div>{/if}
        </section>
    {:else}<a class="btn ghost" href="#gastos?vista=movimientos">Consultar gastos del período</a>{/if}
    </div>
{/if}

<style>
    .filter-group.short{grid-template-columns:minmax(0,220px)}
    .budget-grid.quick{grid-template-columns:minmax(0,1fr)}.kpis .kpi small{font-size:11px}.kpis .kpi p{font-size:12px}
    .filters{margin-bottom:var(--gap);padding:14px 16px;flex-direction:row;align-items:center;justify-content:space-between;gap:16px}.filter-main,.filter-label{display:flex;align-items:center;gap:10px}.filter-label{color:var(--ink-3);font-size:12px;font-weight:700}.filter-group{display:grid;grid-template-columns:220px repeat(2,minmax(180px,200px));align-items:center;justify-content:end;gap:10px}.filter-group select{width:100%;min-width:0}
    .balance-hero{display:flex;align-items:center;justify-content:space-between;gap:28px;margin-bottom:var(--gap);padding:25px 28px;border:1px solid color-mix(in srgb,var(--accent) 28%,var(--line));border-radius:24px;background:linear-gradient(125deg,color-mix(in srgb,var(--accent) 12%,var(--surface)),var(--surface) 58%,color-mix(in srgb,#30d5c8 9%,var(--surface)));box-shadow:0 18px 44px rgba(15,23,42,.06)}.balance-copy{display:flex;align-items:center;gap:16px}.hero-icon{width:52px;height:52px;border-radius:17px;display:grid;place-items:center;color:white;background:var(--brand-grad);box-shadow:0 12px 26px color-mix(in srgb,var(--accent) 25%,transparent)}.balance-copy strong{display:block;font-size:36px;line-height:1.1;margin:5px 0}.balance-copy p{margin:0;color:var(--ink-3);font-size:13px}.balance-hero.negative .balance-copy strong{color:var(--crit-ink)}.balance-meter{min-width:310px}.meter-label{display:flex;justify-content:space-between;gap:15px;margin-bottom:8px;font-size:12px}.meter-label span{color:var(--ink-3)}.meter{height:10px;border-radius:999px;overflow:hidden;background:var(--surface-4)}.meter i{display:block;height:100%;border-radius:inherit;background:var(--brand-grad)}.negative .meter i{background:var(--crit)}
    .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--gap);margin-bottom:var(--gap)}.kpi{flex-direction:row;align-items:center;gap:12px}.kpi-icon{width:43px;height:43px;border-radius:14px;display:grid;place-items:center;flex:none}.kpi.income .kpi-icon{color:#0876cf;background:rgba(16,145,255,.12)}.kpi.spent .kpi-icon{color:#8a5a13;background:rgba(245,166,35,.13)}.kpi.pending .kpi-icon{color:#b25c00;background:rgba(255,149,0,.13)}.kpi.goals .kpi-icon{color:#16865a;background:rgba(48,209,88,.13)}.kpi small,.kpi b,.kpi p{display:block}.kpi small{font-size:9px;letter-spacing:.08em;color:var(--ink-3);font-weight:750}.kpi b{font-size:22px;margin:3px 0}.kpi p{font-size:11px;color:var(--ink-3);margin:0}
    .flow{margin-bottom:var(--gap)}.flow header h2,.flow header p{margin:0}.flow-line{display:grid;grid-template-columns:1fr auto 1fr auto 1fr auto 1fr auto 1.1fr;align-items:center;gap:12px}.flow-line>div{padding:13px;border-radius:14px;background:var(--surface-2)}.flow-line small,.flow-line b{display:block}.flow-line small{color:var(--ink-3);font-size:10px}.flow-line b{margin-top:4px;font-size:15px}.flow-line :global(svg){color:var(--ink-3);width:15px}.flow-line .flow-result{background:color-mix(in srgb,var(--accent) 11%,var(--surface-2));color:var(--accent-ink)}
    .budget-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(350px,.85fr);gap:var(--gap);align-items:start}.distribution header,.movements-panel header{justify-content:space-between}.distribution h2,.distribution p,.movements-panel h2,.movements-panel p{margin:0}.total-chip{padding:6px 10px;border-radius:999px;background:var(--surface-3);border:1px solid var(--line);font-size:12px;font-weight:700}.chart-area{display:grid;grid-template-columns:210px 1fr;gap:22px;align-items:center;padding:10px 0}.donut{width:190px;height:190px;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 1px rgba(0,0,0,.05)}.donut>div{width:118px;height:118px;border-radius:50%;display:grid;place-content:center;text-align:center;background:var(--surface);box-shadow:0 5px 18px rgba(15,23,42,.08)}.donut b,.donut small{display:block}.donut b{font-size:18px}.donut small{color:var(--ink-3);font-size:10px;margin-top:3px}.legend{display:grid;gap:2px;align-self:stretch;align-content:center}.legend button{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;border:0;border-radius:12px;padding:9px 10px;background:transparent;color:var(--ink-2);cursor:pointer;text-align:left}.legend button:hover,.legend button.active{background:var(--surface-3);color:var(--ink)}.legend .name,.legend .amount{display:flex;flex-direction:column;gap:2px;min-width:0}.legend .amount{align-items:flex-end}.legend .name b{color:var(--ink);font-size:14px;font-weight:500}.legend small{font-size:12px;color:var(--ink-3)}.legend .share{display:block;height:4px;border-radius:2px;background:var(--surface-3);margin-top:4px;overflow:hidden}.legend .share em{display:block;height:100%;background:var(--cat);border-radius:2px}.legend .amount b{font-size:14px;color:var(--ink)}.category-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.category-card{position:relative;display:flex;align-items:center;gap:10px;padding:11px;border:1px solid var(--line);border-radius:14px;background:var(--surface-2);color:var(--ink);text-align:left;cursor:pointer;overflow:hidden}.category-card:before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:var(--cat)}.category-card:hover,.category-card.active{border-color:color-mix(in srgb,var(--cat) 55%,var(--line));background:color-mix(in srgb,var(--cat) 7%,var(--surface))}.category-card b,.category-card small{display:block}.category-card small{color:var(--ink-3);font-size:10px;margin-top:2px}.category-card>strong{font-size:13px}
    .movement-list{list-style:none;padding:0;margin:0;display:grid}.movement-list li{display:flex;align-items:center;gap:10px;padding:12px 2px;border-bottom:1px solid var(--line)}.movement-list li:last-child{border:0}.movement-list b,.movement-list small{display:block}.movement-list small{color:var(--ink-3);font-size:10px;margin-top:2px}.movement-list>li>strong{font-size:13px;min-width:72px;text-align:right}.state{font-size:9px;padding:4px 7px;border-radius:999px;background:var(--surface-3);color:var(--ink-3)}.state.pending{color:#9a5a00;background:rgba(255,180,40,.14)}.state.additional{color:#1769aa;background:rgba(28,145,255,.11)}.empty{min-height:210px;display:grid;place-content:center;justify-items:center;text-align:center;gap:6px;color:var(--ink-3)}.empty.compact{min-height:150px}.loading{min-height:240px;flex-direction:row;align-items:center;justify-content:center}.loading span{width:24px;height:24px;border:3px solid var(--line);border-top-color:var(--accent);border-radius:50%;animation:spin .8s linear infinite}.loading b,.loading small{display:block}.loading small{margin-top:4px}@keyframes spin{to{transform:rotate(360deg)}}
    @media(max-width:1150px){.filters{align-items:stretch;flex-direction:column}.filter-group{grid-template-columns:220px repeat(2,minmax(0,1fr));justify-content:stretch}}
    @media(max-width:1050px){.kpis{grid-template-columns:repeat(2,1fr)}.budget-grid{grid-template-columns:1fr}.flow-line{grid-template-columns:1fr 1fr 1fr}.flow-line :global(svg){display:none}.balance-hero{align-items:flex-start;flex-direction:column}.balance-meter{min-width:0;width:100%}}
    @media(max-width:700px){.filters,.filter-main,.filter-group{align-items:stretch;flex-direction:column}.filter-group select{width:100%}.kpis{grid-template-columns:1fr}.flow-line{grid-template-columns:1fr 1fr}.chart-area{grid-template-columns:1fr;justify-items:center}.legend{width:100%}.category-cards{grid-template-columns:1fr}.balance-copy strong{font-size:29px}}
</style>
