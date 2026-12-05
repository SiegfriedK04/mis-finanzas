<script>
    import { api, ui, toast } from '../lib/api.svelte.js';
    import { thisMonth, shiftMonth, monthName, today, day, money } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';

    let month = $state(thisMonth()), data = $state(null);
    const names = { task: 'Tarea', project: 'Meta', payment: 'Pago' };
    function range(ym) { const [y,m] = ym.split('-').map(Number); const last = new Date(y,m,0).getDate(); return { from:`${ym}-01`, to:`${ym}-${String(last).padStart(2,'0')}` }; }
    function cells(ym) {
        const [y,m] = ym.split('-').map(Number), offset = (new Date(y,m-1,1).getDay()+6)%7, n = new Date(y,m,0).getDate();
        return [...Array(offset).fill(null), ...Array.from({length:n},(_,i)=>`${ym}-${String(i+1).padStart(2,'0')}`)];
    }
    function eventsOn(date) { return (data?.events || []).filter(e => e.date === date); }
    async function load() { try { const r=range(month); data=await api(`/api/agenda?from=${r.from}&to=${r.to}`); } catch(e){ toast(e.message,true); } }
    $effect(() => { month; ui.refresh; load(); });
</script>

<Head title="Agenda financiera" eyebrow="Tareas, metas y pagos fijos en un solo calendario">
    <button class="btn" onclick={() => { month = shiftMonth(month,-1); }}>‹</button><button class="btn" onclick={() => { month = thisMonth(); }}>Hoy</button><button class="btn" onclick={() => { month = shiftMonth(month,1); }}>›</button>
</Head>

<div class="alert-grid">
    {#each [['overdue','Vencidas','crit'],['today','Para hoy','warn'],['upcoming','Próximos 7 días','']] as [key,title,tone] (key)}
        <section class="panel mini"><header><h2 class="grow">{title}</h2><span class="chip {tone}">{data?.alerts?.[key]?.length || 0}</span></header>
            {#each (data?.alerts?.[key] || []).slice(0,3) as t (t.id)}<div class="mini-task"><span class="dot" style={`background:${t.color}`}></span><div class="grow"><b>{t.title}</b><small class="muted">{t.project_name} · {day(t.due_date)}</small></div></div>{/each}
            {#if data && !data.alerts[key].length}<span class="muted small">Nada pendiente.</span>{/if}
        </section>
    {/each}
</div>

<section class="panel calendar">
    <header><h2>{monthName(month)}</h2><span class="grow"></span><div class="legend"><span><i class="task"></i>Tarea</span><span><i class="project"></i>Meta</span><span><i class="payment"></i>Pago</span></div></header>
    <div class="week">{#each ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'] as d}<b>{d}</b>{/each}</div>
    <div class="grid">
        {#each cells(month) as date, i (i)}
            <div class="day" class:blank={!date} class:current={date===today()}>
                {#if date}<span class="number">{Number(date.slice(-2))}</span>{#each eventsOn(date).slice(0,4) as e (e.type+e.id)}<div class="event {e.type}" title={`${names[e.type]}: ${e.title}`}><span>{e.title}</span>{#if e.type==='payment' && e.amount!=null}<small>{money(e.amount)}</small>{/if}</div>{/each}{#if eventsOn(date).length>4}<small class="muted">+{eventsOn(date).length-4} más</small>{/if}{/if}
            </div>
        {/each}
    </div>
</section>

<style>
    .alert-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--gap);margin-bottom:var(--gap)}
    .mini{gap:9px}.mini-task{display:flex;gap:8px;align-items:center}.mini-task .grow{display:flex;flex-direction:column;min-width:0}.mini-task b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dot{width:8px;height:8px;border-radius:50%;flex:none}
    .calendar{overflow:auto}.calendar>header{min-width:720px}.legend{display:flex;gap:14px;font-size:12px;color:var(--ink-3)}.legend span{display:flex;align-items:center;gap:5px}.legend i{width:8px;height:8px;border-radius:2px}.legend .task{background:var(--accent)}.legend .project{background:var(--good)}.legend .payment{background:#a78bfa}
    .week,.grid{display:grid;grid-template-columns:repeat(7,minmax(100px,1fr));min-width:720px}.week b{padding:7px;text-align:center;color:var(--ink-3);font-size:12px}.grid{border-left:1px solid var(--line);border-top:1px solid var(--line)}
    .day{min-height:112px;padding:7px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:4px;background:var(--surface-2)}.day.blank{background:transparent}.day.current{box-shadow:inset 0 0 0 2px var(--accent)}.number{font-size:12px;color:var(--ink-3);font-variant-numeric:tabular-nums}
    .event{padding:3px 6px;border-radius:6px;font-size:11px;display:flex;gap:4px;background:var(--accent-soft);border-left:3px solid var(--accent);min-width:0}.event span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.event small{margin-left:auto}.event.project{border-color:var(--good);background:color-mix(in srgb,var(--good) 12%,transparent)}.event.payment{border-color:#a78bfa;background:rgba(167,139,250,.12)}
    @media(max-width:760px){.alert-grid{grid-template-columns:1fr}}
</style>
