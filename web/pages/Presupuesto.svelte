<script>
    // Each category's monthly budget (the default for every month) and, when one month is different, that month's own
    // amount. New categories and archiving old ones also live here.
    import { api, post, del, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';

    let month = $state(thisMonth()), s = $state(null), edits = $state({}), people = $state([]), person = $state(''), confirming = $state(null), newCat = $state({ name: '', color: '#5b8cff', budget: '' });
    $effect(() => { ui.refresh; const p = person; api(`/api/summary?month=${month}${p ? `&person=${p}` : ''}`).then(v => { s = v; edits = {}; }).catch(e => toast(e.message, true)); });
    $effect(() => { api('/api/people').then(v => { people = v; if (!person) person = String(v.find(p => p.scope === 'household')?.id || ''); }).catch(() => {}); });
    const pct = (a, b) => b ? Math.min(100, Math.round(a / b * 100)) : 0;
    const tone = (a, b) => !b ? '' : a > b ? 'crit' : a > b * 0.8 ? 'warn' : '';

    async function saveBudget(c, onlyThisMonth) {
        const v = edits[c.id];
        try { await post('/api/budget', { category_id: c.id, person_id: Number(person), amount: v === '' ? null : Number(v), month: onlyThisMonth ? month : null }); toast(onlyThisMonth ? `Presupuesto de ${monthName(month)} guardado` : 'Presupuesto guardado para todos los meses'); changed(); }
        catch (e) { toast(e.message, true); }
    }
    async function addCategory(e) {
        e.preventDefault();
        try {
            const familyId = people.find(p => p.scope === 'household')?.id, personal = Number(person) !== Number(familyId);
            const made = await post('/api/categories', { name: newCat.name, icon: 'tag', color: newCat.color, budget: personal || newCat.budget === '' ? null : Number(newCat.budget) });
            if (personal && newCat.budget !== '') { await post('/api/budget', { category_id: made.id, person_id: Number(person), amount: Number(newCat.budget) }); }
            newCat = { name: '', color: '#5b8cff', budget: '' }; changed();
        }
        catch (err) { toast(err.message, true); }
    }
    async function archive(c) {
        try { await del(`/api/categories/${c.id}`); changed(); } catch (e) { toast(e.message, true); }
        confirming = null;
    }
</script>

<Head title="Presupuesto mensual" eyebrow="Plan del mes construido con ingresos, pagos fijos, gastos reales y reservas">
    <div class="seg">{#each people as p (p.id)}<button class:on={person === String(p.id)} onclick={() => person = String(p.id)}>{p.name}</button>{/each}</div>
    <MonthPicker bind:value={month} />
</Head>

{#if s}
    <div class="kpis">
        <div class="panel kpi"><span class="eyebrow">INGRESOS PREVISTOS</span><b>{money(s.incomesExpected)}</b><small class="muted">Depósitos habituales del período</small></div>
        <div class="panel kpi"><span class="eyebrow">PAGOS FIJOS PENDIENTES</span><b>{money(s.scheduledRecurring)}</b><small class="muted">Compromisos aún no pagados</small></div>
        <div class="panel kpi"><span class="eyebrow">GASTADO REALMENTE</span><b>{money(s.total)}</b><small class="muted">Fijos pagados y gastos adicionales</small></div>
        <div class="panel kpi emphasis"><span class="eyebrow">DISPONIBLE PROYECTADO</span><b>{money(s.adjustedProjectedBalance)}</b><small class="muted">Después del plan variable y las metas</small></div>
    </div>
    <section class="panel equation">
        <div><small>Ingresos previstos</small><b>{money(s.incomesExpected)}</b></div><span>−</span>
        <div><small>Pagos fijos</small><b>{money(s.fixedPaid+s.scheduledRecurring)}</b></div><span>−</span>
        <div><small>Plan variable</small><b>{money(Math.max(s.plannedVariable,s.variableSpent))}</b></div><span>−</span>
        <div><small>Metas</small><b>{money(s.goalCommitment)}</b></div><span>=</span>
        <div class="result"><small>Disponible</small><b>{money(s.adjustedProjectedBalance)}</b></div>
    </section>
    {#if s.scheduledPayments?.length}
        <section class="panel commitments"><header><h2 class="grow">Compromisos del mes</h2><span class="muted small">Se incorporan automáticamente desde Pagos fijos.</span></header><ul class="list">
            {#each s.scheduledPayments as payment (payment.id+payment.due)}<li><div class="grow"><b>{payment.name}</b><small class="muted">{payment.person_name} · vence {payment.due}</small></div><b class="num">{money(payment.amount)}</b></li>{/each}
        </ul></section>
    {/if}
    <section class="panel">
        <header><h2 class="grow">Plan para gastos variables</h2><span class="muted small">Reserva por categoría para {people.find(p => String(p.id) === person)?.name || 'Familia'}; los pagos fijos ya se agregan aparte.</span></header>
        <ul class="list">
            {#each s.categories as c (c.id)}
                <li class="bud">
                    <CategoryIcon name={c.name} color={c.color} />
                    <div class="grow info">
                        <div class="row"><b class="grow">{c.name}</b><span class="num">{money(c.spent)}</span>{#if c.budget}<span class="muted num small">de {money(c.budget)}{c.monthBudget ? ' (este mes)' : ''}</span>{/if}</div>
                        <div class="bar {tone(c.spent, c.budget)}"><i style="width:{c.budget ? pct(c.spent, c.budget) : 0}%"></i></div>
                    </div>
                    <input class="amt" type="number" min="0" step="1" inputmode="decimal" placeholder={c.budget ?? 'Sin tope'} value={edits[c.id] ?? ''} oninput={(e) => { edits[c.id] = e.currentTarget.value; }} aria-label="Presupuesto de {c.name}" />
                    {#if edits[c.id] !== undefined}
                        <button class="btn sm primary" onclick={() => saveBudget(c, false)}>Todos los meses</button>
                        <button class="btn sm" onclick={() => saveBudget(c, true)}>Solo {monthName(month).split(' ')[0]}</button>
                    {:else}
                        <button class="btn sm ghost" title="Quitar categoría" onclick={() => confirming=c}>Quitar</button>
                    {/if}
                </li>
            {/each}
        </ul>
    </section>
    <form class="panel newcat" onsubmit={addCategory}>
        <header><h2>Nueva categoría</h2></header>
        <div class="row">
            <label class="color" title="Color de la categoría"><input type="color" bind:value={newCat.color} aria-label="Color" /></label>
            <input class="grow" bind:value={newCat.name} placeholder="Mascotas, Gimnasio, Ropa…" maxlength="60" required aria-label="Nombre" />
            <input class="amt" type="number" min="0" bind:value={newCat.budget} placeholder="Tope al mes" aria-label="Presupuesto" />
            <button class="btn primary">Agregar</button>
        </div>
    </form>
{/if}

{#if confirming}
    <dialog open><div class="confirm"><h2>Quitar categoría</h2><p>¿Deseas quitar <b>{confirming.name}</b>? Los gastos anteriores conservarán esta categoría.</p><div class="row"><span class="grow"></span><button class="btn ghost" onclick={()=>confirming=null}>Cancelar</button><button class="btn primary" onclick={()=>archive(confirming)}>Quitar</button></div></div></dialog>
{/if}

<style>
    .kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:var(--gap); margin-bottom:var(--gap); }
    .kpi { display:flex; flex-direction:column; gap:5px; } .kpi b { font-size:25px; } .kpi.emphasis { background:color-mix(in srgb,var(--accent) 10%,var(--surface)); }
    .equation { display:flex; align-items:center; justify-content:center; gap:20px; margin-bottom:var(--gap); } .equation div { display:flex; flex-direction:column; gap:4px; } .equation span { color:var(--ink-3); font-size:21px; } .equation .result b { color:var(--accent); font-size:21px; }
    .commitments { margin-bottom:var(--gap); }
    .commitments .list li>.grow { display:flex; flex-direction:column; gap:4px; }
    .info { display: flex; flex-direction: column; gap: 6px; }
    .info b { font-weight: 500; }
    .amt { width: 130px !important; }
    .color { width:42px; height:42px; padding:5px; border:1px solid var(--line-2); border-radius:12px; background:var(--surface-2); flex:none; }
    .color input { width:100%; height:100%; padding:0; border:0; background:transparent; cursor:pointer; }
    .newcat { margin-top: var(--gap); }
    .bud { flex-wrap: wrap; }
    dialog[open] { position:fixed; inset:0; margin:auto; z-index:40; box-shadow:0 0 0 100vmax rgba(0,0,0,.45); } .confirm { min-width:min(430px,82vw); display:flex; flex-direction:column; gap:14px; }
    @media(max-width:1000px){.kpis{grid-template-columns:repeat(2,1fr)}.equation{align-items:flex-start;flex-wrap:wrap;justify-content:flex-start}}
    @media(max-width:600px){.kpis{grid-template-columns:1fr}}
</style>
