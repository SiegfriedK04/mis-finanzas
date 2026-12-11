<script>
    // The month at a glance: spent vs budget, what's waiting for review, what's due in the next 2 weeks, each
    // category's bar, and the last 6 months.
    import { api, ui } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, shortMonth, day, daysUntil, ago } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';

    let month = $state(thisMonth()), s = $state(null), err = $state(''), adding = $state(false), cats = $state([]), projects = $state([]), people = $state([]), person = $state('');
    $effect(() => { ui.refresh; const m = month, p = person; api(`/api/summary?month=${m}${p ? `&person=${p}` : ''}`).then(v => { s = v; err = ''; }).catch(e => { err = e.message; }); });
    $effect(() => { api('/api/categories').then(v => { cats = v; }).catch(() => {}); api('/api/projects').then(v => { projects = v; }).catch(() => {}); api('/api/people').then(v => { people = v; if (!person) { person = String(v.find(p => p.scope === 'household')?.id || ''); } }).catch(() => {}); });
    const pct = (a, b) => b ? Math.min(100, Math.round(a / b * 100)) : 0;
    const tone = (a, b) => !b ? '' : a > b ? 'crit' : a > b * 0.8 ? 'warn' : '';
    // how far through the month we are: spending ahead of that pace is worth a look
    const pace = $derived.by(() => { if (month !== thisMonth()) { return 1; } const d = new Date(); return d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); });
    const used = $derived(s ? s.categories.filter(c => c.spent > 0 || c.budget).sort((a, b) => b.spent - a.spent) : []);
    const maxTrend = $derived(s ? Math.max(1, ...s.trend.map(t => t.total)) : 1);
</script>

<Head title="Resumen" eyebrow={s ? `${monthName(month)} · ${money(s.total)} gastado${s.budget ? ` de ${money(s.budget)}` : ''}` : ''}>
    <div class="seg" aria-label="Vista familiar">{#each people as p (p.id)}<button class:on={person === String(p.id)} onclick={() => { person = String(p.id); }}>{p.name}</button>{/each}</div>
    <MonthPicker bind:value={month} />
    <button class="btn primary" onclick={() => { adding = true; }}>+ Gasto</button>
</Head>
{#if adding}<ExpenseForm categories={cats} {projects} {people} onclose={() => { adding = false; }} />{/if}
{#if err}<p class="errline">{err}</p>{/if}

{#if s}
    <div class="kpis">
        <a class="panel kpi" href="#ingresos">
            <span class="eyebrow">Ingresos recibidos</span><b class="num">{money(s.incomesReceived)}</b>
            <small class="muted">De {money(s.incomesExpected)} esperados este mes</small>
        </a>
        <div class="panel kpi">
            <span class="eyebrow">Saldo real</span><b class="num" class:negative={s.realBalance < 0}>{money(s.realBalance)}</b>
            <small class="muted">Recibido − gastos − {money(s.goalSaved)} ahorrado en metas</small>
        </div>
        {#if s.budgetScope === 'household'}
            <div class="panel kpi">
                <span class="eyebrow">Saldo proyectado</span><b class="num" class:negative={s.projectedBalance < 0}>{money(s.projectedBalance)}</b>
                <small class="muted">Ingresos esperados menos presupuesto familiar</small>
            </div>
            <div class="panel kpi">
                <span class="eyebrow">Disponible ajustado</span><b class="num" class:negative={s.adjustedProjectedBalance < 0}>{money(s.adjustedProjectedBalance)}</b>
                <small class="muted">Incluye {money(s.scheduledRecurring)} en pagos pendientes y {money(s.goalCommitment)} para metas</small>
            </div>
        {/if}
        <div class="panel kpi">
            <span class="eyebrow">Gastado</span><b class="num">{money(s.total)}</b>
            {#if s.budget}
                <div class="bar {tone(s.total, s.budget)}"><i style="width:{pct(s.total, s.budget)}%"></i></div>
                <small class="muted">{s.total <= s.budget ? `Quedan ${money(s.budget - s.total)}` : `Te pasaste ${money(s.total - s.budget)}`}{month === thisMonth() && s.total > s.budget * pace * 1.1 ? ' · vas más rápido que el mes' : ''}</small>
            {:else}<small class="muted">Pon un presupuesto en <a href="#presupuesto">Presupuesto</a></small>{/if}
        </div>
        <a class="panel kpi" href="#gastos">
            <span class="eyebrow">Por revisar</span><b class="num">{s.drafts}</b>
            <small class="muted">{s.drafts ? 'Recibos de Gmail o fotos esperando tu OK' : 'Nada pendiente'}</small>
        </a>
        <a class="panel kpi" href="#pagos">
            <span class="eyebrow">Pagos fijos pendientes</span><b class="num">{money(s.upcoming.reduce((a, r) => a + (r.amount || 0), 0))}</b>
            <small class="muted">{s.upcoming.length ? `${s.upcoming.length} en las próximas 2 semanas` : 'Nada en 2 semanas'}</small>
        </a>
        <a class="panel kpi" href="#agenda">
            <span class="eyebrow">Tareas próximas</span><b class="num">{s.alerts.count}</b>
            <small class="muted">{s.alerts.overdue.length ? `${s.alerts.overdue.length} vencidas · revisa la agenda` : 'Hoy y próximos 7 días'}</small>
        </a>
        <div class="panel kpi">
            <span class="eyebrow">Gmail</span><b class="sm">{s.sync ? ago(s.sync.ts) : '—'}</b>
            <small class="muted">{s.sync ? (s.sync.error ? s.sync.error : `${s.sync.added} nuevos en la última revisión`) : 'Conéctalo en Ajustes'}</small>
        </div>
    </div>

    <div class="cols">
        <section class="panel">
            <header><h2 class="grow">Por categoría</h2><a class="small" href="#presupuesto">Presupuestos</a></header>
            {#if !used.length}<p class="empty">Todavía no hay gastos este mes.</p>{/if}
            <ul class="list">
                {#each used as c (c.id)}
                    <li class="cat">
                        <CategoryIcon name={c.name} color={c.color} />
                        <div class="grow">
                            <div class="row"><span class="grow">{c.name}</span><b class="num">{money(c.spent)}</b>{#if c.budget}<span class="muted small num">/ {money(c.budget)}</span>{/if}</div>
                            {#if c.budget}<div class="bar {tone(c.spent, c.budget)}"><i style="width:{pct(c.spent, c.budget)}%"></i></div>{/if}
                        </div>
                    </li>
                {/each}
            </ul>
        </section>
        <div class="side">
            <section class="panel">
                <header><h2 class="grow">Vence pronto</h2><a class="small" href="#pagos">Todos</a></header>
                {#if !s.upcoming.length}<p class="empty">Nada en las próximas 2 semanas.</p>{/if}
                <ul class="list">
                    {#each s.upcoming as r (r.id)}
                        {@const d = daysUntil(r.next_due)}
                        <li><span class="grow">{r.name}</span><span class="chip {d < 0 ? 'crit' : d <= 3 ? 'warn' : ''}">{d < 0 ? `vencido ${-d} d` : d === 0 ? 'hoy' : `en ${d} d`}</span><b class="num">{money(r.amount)}</b></li>
                    {/each}
                </ul>
            </section>
            <section class="panel">
                <header><h2>Últimos 6 meses</h2></header>
                <div class="trend">
                    {#each s.trend as t (t.month)}
                        <div class="tb" title="{monthName(t.month)}: {money(t.total)}"><i style="height:{Math.max(2, t.total / maxTrend * 100)}%" class:now={t.month === month}></i><small>{shortMonth(t.month)}</small></div>
                    {/each}
                </div>
            </section>
            <section class="panel">
                <header><h2 class="grow">Metas activas</h2><a class="small" href="#proyectos">Todas</a></header>
                {#if !s.projects.length}<p class="empty">Crea una meta para organizar proyectos futuros.</p>{/if}
                <ul class="list">
                    {#each s.projects as p (p.id)}<li><span class="pdot" style={`background:${p.color}`}></span><div class="grow"><div class="row"><span class="grow">{p.name}</span><b>{p.progress}%</b></div><div class="bar"><i style={`width:${p.progress}%;background:${p.color}`}></i></div></div></li>{/each}
                </ul>
            </section>
        </div>
    </div>
{/if}

<style>
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--gap); margin-bottom: var(--gap); }
    .kpi { gap: 6px; text-decoration: none; color: inherit; }
    a.kpi:hover { border-color: var(--line-3); }
    .kpi b { font-size: 30px; font-weight: 500; letter-spacing: -.02em; }
    .kpi b.sm { font-size: 22px; }
    .kpi b.negative { color: var(--crit-ink); }
    .cols { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--gap); align-items: start; }
    .side { display: flex; flex-direction: column; gap: var(--gap); }
    @media (max-width: 1000px) { .cols { grid-template-columns: 1fr; } }
    .cat .grow { display: flex; flex-direction: column; gap: 6px; }
    .trend { display: flex; align-items: flex-end; gap: 10px; height: 140px; }
    .tb { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 6px; }
    .tb i { width: 100%; max-width: 38px; border-radius: 8px 8px 3px 3px; background: color-mix(in srgb, var(--accent) 35%, transparent); }
    .tb i.now { background: var(--brand-grad); }
    .tb small { color: var(--ink-3); text-transform: capitalize; }
    .pdot { width:9px; height:9px; border-radius:50%; flex:none; }
</style>
