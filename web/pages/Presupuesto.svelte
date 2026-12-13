<script>
    let { secciones = null } = $props();
    import { api, post, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, day } from '../lib/fmt.js';
    import {ledger,detailed,personFor,selectPerson} from '../lib/profile.svelte.js';
    import { personas, cargarPersonas } from '../lib/personas.svelte.js';
    import CabeceraFinanzas from '../components/finanzas/CabeceraFinanzas.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';
    import { WalletCards, ReceiptText, CalendarClock, PiggyBank, SlidersHorizontal, Plus, Target, CircleAlert, X } from '@lucide/svelte';

    const month=$derived(ledger.month);
    const remaining=$derived.by(()=>{
        const now=new Date(),[y,m]=month.split('-').map(Number);
        return month<thisMonth()?0:new Date(y,m,0).getDate()-(month===thisMonth()?now.getDate()-1:0);
    });
    let summary=$state(null), expenses=$state([]), people=$state(personas.lista), person=$state(personas.lista.length?personFor(personas.lista):''), category=$state(''), type=$state('all'), loading=$state(true);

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
    $effect(() => { cargarPersonas().then(rows=>{people=rows;if(!person)person=personFor(rows)}).catch(error=>toast(error.message,true)); });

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
    // ronda 5c
    let projects=$state([]), ajuste=$state(null), guardando=$state(false);
    $effect(() => { ui.refresh; api('/api/projects').then(v=>projects=Array.isArray(v)?v:[]).catch(()=>{}); });
    const household=$derived(people.find(p=>p.scope==='household'));
    const metas=$derived(projects.filter(p=>p.status==='active'&&!p.archived&&(!person||String(household?.id)===person||String(p.person_id)===person)));
    const ultimoPago=$derived((summary?.scheduledPayments||[]).map(p=>p.due).sort().at(-1));
    const conPresupuesto=$derived((summary?.categories||[]).filter(c=>c.spent>0||c.budget>0).sort((a,b)=>(b.budget||0)-(a.budget||0)||b.spent-a.spent));
    const aviso=$derived(conPresupuesto.filter(c=>c.budget>0).map(c=>({...c,pct:Math.round(c.spent*100/c.budget)})).filter(c=>c.pct>=90).sort((a,b)=>b.pct-a.pct)[0]);
    const anillo=$derived.by(()=>{
        if(!expected) return 'var(--surface-3)';
        const a=Math.min(100,spent*100/expected), b=Math.min(100,a+goals*100/expected), c=Math.min(100,b+pending*100/expected);
        return `conic-gradient(var(--accent) 0 ${a}%, var(--violeta) ${a}% ${b}%, var(--warn) ${b}% ${c}%, var(--surface-3) ${c}% 100%)`;
    });
    function abrirAjuste(){
        ajuste={soloMes:true,filas:(summary?.categories||[]).map(c=>({id:c.id,name:c.name,color:c.color,amount:c.budget??'',antes:c.budget??''}))};
    }
    async function guardarAjuste(e){
        e.preventDefault(); guardando=true;
        try{
            for(const f of ajuste.filas.filter(f=>String(f.amount)!==String(f.antes))){
                await post('/api/budget',{category_id:f.id,amount:f.amount===''?null:Number(f.amount),month:ajuste.soloMes?month:null,person_id:Number(person)||null});
            }
            ajuste=null; toast('Lo previsto quedó guardado'); changed();
        }catch(err){toast(err.message,true)}
        guardando=false;
    }
</script>

<CabeceraFinanzas title="Presupuesto" resumen={`${monthName(month)} · ${selectedPerson}${remaining ? ' · ' + remaining + (remaining === 1 ? ' día por delante' : ' días por delante') : ''}`} {secciones}>
    {#snippet acciones()}
        <button class="btn ghost" onclick={abrirAjuste} disabled={!summary}><SlidersHorizontal size={15}/><span class="largo">Ajustar lo previsto</span><span class="corto">Ajustar</span></button>
        <a class="btn primary" href="#proyectos"><Plus size={16}/><span class="largo">Nueva meta</span><span class="corto">Meta</span></a>
    {/snippet}
    {#snippet barra()}
        <MonthPicker bind:value={ledger.month}/>
        <span class="sep"></span>
        <div class="chips" role="group" aria-label="Persona">{#each people as p (p.id)}<button class:on={person===String(p.id)} aria-pressed={person===String(p.id)} onclick={()=>{person=String(p.id);selectPerson(p.id)}}>{p.name}</button>{/each}</div>
        {#if detailed()}
            <span class="sep"></span>
            <select class="flt" bind:value={type} aria-label="Tipo de gasto"><option value="all">Todos los movimientos</option><option value="fixed">Pagos fijos</option><option value="additional">Gastos adicionales</option><option value="pending">Pendientes por pagar</option></select>
            <select class="flt" bind:value={category} aria-label="Categoría"><option value="">Todas las categorías</option>{#each summary?.categories||[] as cat (cat.id)}<option value={String(cat.id)}>{cat.name}</option>{/each}</select>
        {/if}
    {/snippet}
</CabeceraFinanzas>

{#if loading || !summary}
    <section class="panel loading"><span></span><div><b>Preparando el presupuesto</b><small class="muted">Calculando ingresos, movimientos y compromisos…</small></div></section>
{:else}
    <div class="arriba">
        <section class="panel hero" class:negative={available<0}>
            <div class="hero-texto">
                <span class="eyebrow">Disponible proyectado</span>
                <strong class="grande num">{money(available)}</strong>
                <span class="de">{#if remaining && available>=0}{money(available/remaining)} por día · {remaining} días del período{:else if available<0}Los compromisos superan los ingresos previstos.{:else}Cierre del período{/if}</span>
                <ul class="leyenda">
                    <li><i style:background="var(--accent)"></i><span class="grow">Gastado</span><b class="num">{money(spent)}</b></li>
                    <li><i style:background="var(--violeta)"></i><span class="grow">Reserva de metas</span><b class="num">{money(goals)}</b></li>
                    <li><i style:background="var(--warn)"></i><span class="grow">Fijos pendientes</span><b class="num">{money(pending)}</b></li>
                </ul>
                <small class="muted">{money(committed)} comprometidos de {money(expected)} previstos</small>
            </div>
            <div class="anillo" style:background={anillo}><div><b>{commitmentPct} %</b><small>comprometido</small></div></div>
        </section>
        <div class="kpis">
            <article class="panel kpi"><span class="kpi-icon verde"><WalletCards size={18}/></span><small>Ingresos previstos</small><b class="num">{money(expected)}</b><p>{money(summary.incomesReceived)} ya recibidos</p></article>
            <article class="panel kpi"><span class="kpi-icon azul"><ReceiptText size={18}/></span><small>Gastado</small><b class="num">{money(spent)}</b><p>{expected ? Math.round(spent * 100 / expected) : 0} % de lo previsto · {expenses.length} movimiento{expenses.length===1?'':'s'}</p></article>
            <article class="panel kpi"><span class="kpi-icon ambar"><CalendarClock size={18}/></span><small>Fijos pendientes</small><b class="num">{money(pending)}</b><p>{summary.scheduledPayments?.length||0} pago{summary.scheduledPayments?.length===1?'':'s'}{ultimoPago ? ' hasta el ' + Number(ultimoPago.slice(8)) : ''}</p></article>
            <article class="panel kpi"><span class="kpi-icon violeta"><PiggyBank size={18}/></span><small>Reserva de metas</small><b class="num">{money(goals)}</b><p>{metas.length} meta{metas.length===1?'':'s'} activa{metas.length===1?'':'s'}</p></article>
        </div>
    </div>

    <div class="abajo">
        <section class="panel por-cat">
            <header><h2 class="grow">Por categoría</h2><small class="muted">gastado / previsto</small></header>
            {#if conPresupuesto.length}
                <div class="cats">
                    {#each conPresupuesto as c (c.id)}
                        {@const pct = c.budget ? Math.round(c.spent * 100 / c.budget) : 0}
                        <button class="cat" class:alerta={c.budget && pct >= 90} class:elegida={category===String(c.id)} onclick={()=>category=category===String(c.id)?'':String(c.id)}>
                            <CategoryIcon name={c.name} color={c.color||'#8e8e93'}/>
                            <span class="grow"><span class="linea-cat"><b>{c.name}</b><span class="num"><b>{money(c.spent)}</b>{#if c.budget}<small> / {money(c.budget)}</small>{/if}</span></span>
                                {#if c.budget}<span class="barra-cat"><i style:width={Math.min(100, pct) + '%'} style:background={pct >= 90 ? 'var(--warn)' : c.color || 'var(--accent)'}></i></span>{/if}</span>
                        </button>
                    {/each}
                </div>
                {#if aviso}<p class="aviso-cat"><CircleAlert size={15}/>{aviso.name} va al {aviso.pct} %: {aviso.pct >= 100 ? 'ya pasó lo previsto por ' + money(aviso.spent - aviso.budget) : 'quedan ' + money(aviso.budget - aviso.spent) + ' para el resto del mes'}.</p>{/if}
            {:else}<p class="muted">Sin gastos ni presupuesto este mes. Usa «Ajustar lo previsto» para poner cuánto esperas gastar en cada categoría.</p>{/if}
        </section>
        <section class="panel metas">
            <header><h2 class="grow">Metas que reservan</h2><a class="enlace" href="#proyectos">Ver metas</a></header>
            {#each metas as p (p.id)}
                {@const reserva = p.monthly_commitment ?? p.monthly_needed ?? 0}
                {@const avance = p.target_amount ? Math.min(100, Math.round((p.saved || 0) * 100 / p.target_amount)) : 0}
                <div class="meta">
                    <span class="meta-ico" style:--c={p.color || 'var(--accent)'}><Target size={17}/></span>
                    <span class="grow"><b>{p.name}</b><small class="muted">Reserva este mes · {avance} % de {money(p.target_amount)}</small></span>
                    <b class="num">{money(reserva)}</b>
                    <span class="barra-cat ancha"><i style:width={avance + '%'} style:background={p.color || 'var(--accent)'}></i></span>
                </div>
            {:else}<p class="muted small">No hay metas activas{person && selectedPerson !== 'Familia' ? ' de ' + selectedPerson : ''}. Crea una en Agenda › Proyectos y metas.</p>{/each}
            <div class="total"><span>Reservado en {monthName(month).split(' ')[0].toLowerCase()}</span><b class="num">{money(goals)}</b></div>
        </section>
    </div>

    {#if detailed()}
    <div class="detalle">
        <section class="panel distribution">
            <header><div><h2>Distribución por categoría</h2><p class="muted small">{type==='all'?'Gastos realizados y compromisos pendientes':type==='fixed'?'Pagos fijos realizados y pendientes':type==='additional'?'Compras y gastos no recurrentes':'Compromisos todavía pendientes'}.</p></div><span class="total-chip">{money(breakdownTotal)}</span></header>
            {#if categoryBreakdown.length}
                <div class="chart-area"><div class="donut" style:background={chartBackground}><div><b>{money(breakdownTotal)}</b><small>Total filtrado</small></div></div><div class="legend">{#each categoryBreakdown as cat (cat.id)}<button class:active={category===String(cat.id)} onclick={()=>category=category===String(cat.id)?'':String(cat.id)} style:--cat={cat.color||'#8e8e93'}><CategoryIcon name={cat.name} color={cat.color||'#8e8e93'}/><span class="name"><b>{cat.name}</b><small>{cat.count} movimiento{cat.count===1?'':'s'}</small><i class="share"><em style:width={`${Math.round(cat.total/breakdownTotal*100)}%`}></em></i></span><span class="amount"><b>{money(cat.total)}</b><small>{Math.round(cat.total/breakdownTotal*100)} %</small></span></button>{/each}</div></div>
            {:else}<div class="empty"><SlidersHorizontal size={24}/><b>Sin movimientos con estos filtros</b><span>Cambia la categoría o el tipo para ampliar la vista.</span></div>{/if}
        </section>
        <section class="panel movements-panel">
            <header><div><h2>Movimientos del presupuesto</h2><p class="muted small">Pagado y pendiente en una misma vista.</p></div><span class="total-chip">{movements.length}</span></header>
            {#if movements.length}<ul class="movement-list">{#each movements as row (row.id)}{@const cat=catOf(row.category_id)}<li><CategoryIcon name={cat?.name||'Otros'} color={cat?.color||'#8e8e93'}/><div class="grow"><b>{row.name}</b><small>{day(row.date)} · {cat?.name||'Otros'}</small></div><span class="state {row.kind}">{row.state}</span><strong>{money(row.amount)}</strong></li>{/each}</ul>{:else}<div class="empty compact"><b>No hay movimientos</b><span>Esta selección no contiene registros.</span></div>{/if}
        </section>
    </div>
    {:else}<a class="btn ghost consultar" href="#gastos?vista=movimientos">Consultar gastos del período</a>{/if}
{/if}

{#if ajuste}
    <dialog open><form class="modal" onsubmit={guardarAjuste}>
        <header class="row"><h2 class="grow">Ajustar lo previsto</h2><button type="button" class="icon-x" onclick={()=>ajuste=null} aria-label="Cerrar"><X size={18}/></button></header>
        <p class="muted small">Cuánto esperas gastar en cada categoría{selectedPerson !== 'Familia' ? ' (' + selectedPerson + ')' : ''}. Déjalo vacío si no quieres un límite.</p>
        <div class="ajustes-lista">
            {#each ajuste.filas as f (f.id)}
                <label class="ajuste-fila"><CategoryIcon name={f.name} color={f.color||'#8e8e93'}/><span class="grow">{f.name}</span><span class="dinero">$<input type="number" min="0" step="0.01" bind:value={f.amount} aria-label="Previsto para {f.name}" /></span></label>
            {/each}
        </div>
        <label class="solo-mes"><input type="checkbox" bind:checked={ajuste.soloMes} /><span>Solo para {monthName(month)}<small class="muted">Si lo apagas, cambia lo previsto de todos los meses.</small></span></label>
        <footer class="row"><span class="grow"></span><button type="button" class="btn ghost" onclick={()=>ajuste=null}>Cancelar</button><button class="btn primary" disabled={guardando}>Guardar</button></footer>
    </form></dialog>
{/if}

<style>
    :global(:root) { --violeta:color-mix(in srgb,var(--accent) 45%,#b07cff); }
    .chips { display:flex; gap:6px; flex-wrap:wrap; }
    .flt { width:auto !important; min-width:170px; }
    .chips button { min-height:36px; padding:0 14px; border-radius:999px; border:1px solid var(--line-2); background:transparent; color:var(--ink-2); font:inherit; font-size:13.5px; cursor:pointer; }
    .chips .on { background:var(--accent-soft); border-color:color-mix(in srgb,var(--accent) 60%,transparent); color:var(--accent-ink); font-weight:600; }
    .arriba { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:var(--gap); align-items:stretch; margin-bottom:var(--gap); }
    .abajo { display:grid; grid-template-columns:minmax(0,1.45fr) minmax(0,1fr); gap:var(--gap); align-items:stretch; }
    .arriba > .panel, .abajo > .panel { min-width:0; gap:12px; }
    .hero { flex-direction:row; align-items:center; gap:20px; border-color:color-mix(in srgb,var(--accent) 35%,var(--line)); background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 13%,var(--surface)),var(--surface) 62%); }
    .hero.negative .grande { color:var(--crit-ink); }
    .hero-texto { flex:1; display:grid; gap:10px; min-width:0; }
    .eyebrow { font-size:11.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--accent-ink); }
    .grande { font-size:clamp(32px,3.6vw,44px); line-height:1.05; letter-spacing:-.03em; font-weight:700; }
    .de { color:var(--ink-2); font-size:14px; margin-top:-4px; }
    .leyenda { list-style:none; margin:4px 0 0; padding:0; display:grid; gap:8px; }
    .leyenda li { display:flex; align-items:center; gap:10px; font-size:13.5px; }
    .leyenda i { width:9px; height:9px; border-radius:50%; flex:none; }
    .anillo { width:clamp(120px,11vw,150px); aspect-ratio:1; border-radius:50%; flex:none; display:grid; place-items:center; align-self:flex-start; }
    .anillo > div { width:74%; aspect-ratio:1; border-radius:50%; background:var(--surface); display:grid; place-content:center; text-align:center; }
    .anillo b { font-size:22px; } .anillo small { font-size:11.5px; color:var(--ink-3); }
    .kpis { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--gap); }
    .kpi { gap:6px; min-width:0; }
    .kpi small { font-size:13px; color:var(--ink-2); display:flex; align-items:center; gap:10px; }
    .kpi b { font-size:clamp(22px,2.2vw,28px); letter-spacing:-.02em; }
    .kpi p { margin:0; font-size:12.5px; color:var(--ink-3); }
    .kpi-icon { width:34px; height:34px; border-radius:10px; display:grid; place-items:center; }
    .verde { background:color-mix(in srgb,var(--good) 16%,transparent); color:var(--good-ink); }
    .azul { background:var(--accent-soft); color:var(--accent-ink); }
    .ambar { background:color-mix(in srgb,var(--warn) 16%,transparent); color:var(--warn-ink); }
    .violeta { background:color-mix(in srgb,var(--violeta) 18%,transparent); color:var(--violeta); }
    .por-cat header, .metas header { display:flex; align-items:center; gap:10px; }
    .por-cat h2, .metas h2 { margin:0; font-size:17px; }
    .cats { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px 20px; }
    .cat { display:flex; align-items:center; gap:12px; padding:8px; margin:0 -8px; border:0; border-radius:12px; background:none; color:var(--ink); font:inherit; text-align:left; cursor:pointer; min-width:0; }
    .cat:hover, .cat.elegida { background:var(--surface-2); }
    .cat .grow { display:grid; gap:6px; min-width:0; }
    .linea-cat { display:flex; justify-content:space-between; gap:8px; font-size:14px; }
    .linea-cat b { font-weight:600; } .linea-cat small { color:var(--ink-3); }
    .barra-cat { display:block; height:5px; border-radius:99px; background:var(--surface-3); overflow:hidden; }
    .barra-cat i { display:block; height:100%; border-radius:inherit; }
    .barra-cat.ancha { flex-basis:100%; }
    .aviso-cat { display:flex; gap:8px; align-items:center; margin:4px 0 0; font-size:13px; color:var(--warn-ink); }
    .meta { display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; padding:10px 0; border-top:1px solid var(--line); }
    .meta:first-of-type { border-top:0; }
    .meta-ico { width:34px; height:34px; border-radius:10px; display:grid; place-items:center; flex:none; background:color-mix(in srgb,var(--c) 18%,transparent); color:var(--c); }
    .meta .grow { display:grid; gap:2px; min-width:0; } .meta .grow b { font-size:14.5px; } .meta small { font-size:12.5px; }
    .enlace { color:var(--accent-ink); font-size:13.5px; font-weight:600; text-decoration:none; }
    .total { display:flex; justify-content:space-between; padding-top:12px; border-top:1px solid var(--line); margin-top:auto; color:var(--ink-2); font-size:14px; } .total b { color:var(--ink); }
    .consultar { margin-top:var(--gap); }
    .detalle { display:grid; grid-template-columns:minmax(0,1.15fr) minmax(320px,.85fr); gap:var(--gap); align-items:start; margin-top:var(--gap); }
    .distribution header,.movements-panel header{justify-content:space-between}.distribution h2,.distribution p,.movements-panel h2,.movements-panel p{margin:0}.total-chip{padding:6px 10px;border-radius:999px;background:var(--surface-3);border:1px solid var(--line);font-size:12px;font-weight:700}.chart-area{display:grid;grid-template-columns:210px 1fr;gap:22px;align-items:center;padding:10px 0}.donut{width:190px;height:190px;border-radius:50%;display:grid;place-items:center}.donut>div{width:118px;height:118px;border-radius:50%;display:grid;place-content:center;text-align:center;background:var(--surface)}.donut b,.donut small{display:block}.donut b{font-size:18px}.donut small{color:var(--ink-3);font-size:11px;margin-top:3px}.legend{display:grid;gap:2px;align-self:stretch;align-content:center}.legend button{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;border:0;border-radius:12px;padding:9px 10px;background:transparent;color:var(--ink-2);cursor:pointer;text-align:left}.legend button:hover,.legend button.active{background:var(--surface-3);color:var(--ink)}.legend .name,.legend .amount{display:flex;flex-direction:column;gap:2px;min-width:0}.legend .amount{align-items:flex-end}.legend .name b{color:var(--ink);font-size:14px;font-weight:500}.legend small{font-size:12px;color:var(--ink-3)}.legend .share{display:block;height:4px;border-radius:2px;background:var(--surface-3);margin-top:4px;overflow:hidden}.legend .share em{display:block;height:100%;background:var(--cat);border-radius:2px}.legend .amount b{font-size:14px;color:var(--ink)}
    .movement-list{list-style:none;padding:0;margin:0;display:grid}.movement-list li{display:flex;align-items:center;gap:10px;padding:12px 2px;border-bottom:1px solid var(--line)}.movement-list li:last-child{border:0}.movement-list b,.movement-list small{display:block}.movement-list small{color:var(--ink-3);font-size:12px;margin-top:2px}.movement-list>li>strong{font-size:13px;min-width:72px;text-align:right}.state{font-size:11px;padding:4px 8px;border-radius:999px;background:var(--surface-3);color:var(--ink-3)}.state.pending{color:var(--warn-ink);background:color-mix(in srgb,var(--warn) 15%,transparent)}.state.additional{color:var(--accent-ink);background:var(--accent-soft)}.empty{min-height:210px;display:grid;place-content:center;justify-items:center;text-align:center;gap:6px;color:var(--ink-3)}.empty.compact{min-height:150px}
    .loading{min-height:240px;flex-direction:row;align-items:center;justify-content:center}.loading span{width:24px;height:24px;border:3px solid var(--line);border-top-color:var(--accent);border-radius:50%;animation:spin .8s linear infinite}.loading b,.loading small{display:block}.loading small{margin-top:4px}@keyframes spin{to{transform:rotate(360deg)}}
    dialog[open] { position:fixed; inset:0; margin:auto; z-index:40; box-shadow:0 0 0 100vmax rgba(0,0,0,.5); max-height:92vh; overflow:auto; }
    .modal { display:flex; flex-direction:column; gap:12px; min-width:min(460px,86vw); } .modal p { margin:0; }
    .icon-x { width:40px; height:40px; border:0; border-radius:50%; background:none; color:var(--ink-2); display:grid; place-items:center; cursor:pointer; }
    .ajustes-lista { display:grid; gap:4px; }
    .ajuste-fila { display:flex; align-items:center; gap:12px; padding:6px 0; border-top:1px solid var(--line); font-size:14px; }
    .dinero { display:flex; align-items:center; gap:4px; color:var(--ink-3); } .dinero input { width:110px; }
    .solo-mes { display:flex; gap:10px; align-items:flex-start; font-size:14px; cursor:pointer; } .solo-mes span { display:grid; gap:2px; } .solo-mes input { width:18px; height:18px; margin-top:2px; accent-color:var(--accent); }
    @media(width < 1150px) { .arriba, .abajo, .detalle { grid-template-columns:minmax(0,1fr); } }
    @media(width < 820px) {
        .hero { flex-direction:column-reverse; align-items:stretch; }
        .anillo { align-self:center; }
        .kpis { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
        .cats { grid-template-columns:minmax(0,1fr); }
        .chips { flex:1 1 100%; } .chips button { flex:1; min-height:44px; }
        .flt { flex:1 1 100%; width:100% !important; }
        .chart-area { grid-template-columns:1fr; justify-items:center; } .legend { width:100%; }
    }
</style>
