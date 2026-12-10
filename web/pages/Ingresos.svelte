<script>
    import { api, post, del, toast, changed, ui } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, today, day } from '../lib/fmt.js';
    import { CircleDollarSign, UserPlus, Trash2, CheckCircle2 } from '@lucide/svelte';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';

    const cadenceNames = { weekly: 'Semanal', biweekly: 'Quincenal', monthly: 'Mensual', quarterly: 'Trimestral', semiannual: 'Semestral', yearly: 'Anual' };
    let month = $state(thisMonth()), people = $state([]), sources = $state([]), entries = $state([]), summary = $state(null), busy = $state(false);
    let sourceForm = $state({ name: '', amount: '', person_id: '', cadence: 'monthly', start_date: today() });
    let incomeForm = $state({ name: '', amount: '', person_id: '', date: today(), note: '' });
    let personForm = $state({ name: '', color: '#5856d6' });

    async function load() {
        const [p, s, e, balance] = await Promise.all([api('/api/people'), api('/api/income-sources'), api(`/api/incomes?month=${month}`), api(`/api/summary?month=${month}`)]);
        people = p; sources = s; entries = e; summary = balance;
        const family = p.find(x => x.scope === 'household')?.id || p[0]?.id || '';
        if (!sourceForm.person_id) { sourceForm.person_id = family; }
        if (!incomeForm.person_id) { incomeForm.person_id = family; }
    }
    $effect(() => { ui.refresh; month; load().catch(e => toast(e.message, true)); });

    async function saveSource(e) {
        e.preventDefault(); busy = true;
        try { await post('/api/income-sources', { ...sourceForm, amount: Number(sourceForm.amount), person_id: Number(sourceForm.person_id) }); sourceForm.name = ''; sourceForm.amount = ''; toast('Fuente de ingreso guardada'); changed(); }
        catch (err) { toast(err.message, true); } busy = false;
    }
    async function receive(source) {
        busy = true;
        try { await post('/api/incomes', { source_id: source.id, date: month === thisMonth() ? today() : `${month}-01` }); toast(`Ingreso registrado: ${source.name}`); changed(); }
        catch (err) { toast(err.message, true); } busy = false;
    }
    async function saveIncome(e) {
        e.preventDefault(); busy = true;
        try { await post('/api/incomes', { ...incomeForm, amount: Number(incomeForm.amount), person_id: Number(incomeForm.person_id) }); incomeForm.name = ''; incomeForm.amount = ''; incomeForm.note = ''; toast('Ingreso recibido registrado'); changed(); }
        catch (err) { toast(err.message, true); } busy = false;
    }
    async function addPerson(e) {
        e.preventDefault(); busy = true;
        try { await post('/api/people', personForm); personForm.name = ''; toast('Persona agregada'); changed(); }
        catch (err) { toast(err.message, true); } busy = false;
    }
    async function remove(path) {
        try { await del(path); changed(); toast('Eliminado'); } catch (e) { toast(e.message, true); }
    }
</script>

<Head title="Ingresos" eyebrow="Fuentes esperadas y dinero realmente recibido">
    <MonthPicker bind:value={month} />
</Head>

{#if summary}
    <div class="kpis">
        <div class="panel kpi"><span class="eyebrow">Esperado en {monthName(month)}</span><b>{money(summary.incomesExpected)}</b><small class="muted">Según las fuentes activas</small></div>
        <div class="panel kpi"><span class="eyebrow">Recibido</span><b>{money(summary.incomesReceived)}</b><small class="muted">Movimientos confirmados</small></div>
        <div class="panel kpi"><span class="eyebrow">Pendiente</span><b>{money(Math.max(0, summary.incomesExpected - summary.incomesReceived))}</b><small class="muted">Diferencia del mes</small></div>
    </div>
{/if}

<div class="layout">
    <div class="stack">
        <section class="panel">
            <header><CircleDollarSign size={20} /><h2>Fuentes de ingreso</h2></header>
            <form class="source" onsubmit={saveSource}>
                <label class="field">Nombre<input bind:value={sourceForm.name} placeholder="Salario, alquiler…" required /></label>
                <label class="field">Monto<input type="number" min="0.01" step="0.01" bind:value={sourceForm.amount} required /></label>
                <label class="field">Persona<select bind:value={sourceForm.person_id}>{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
                <label class="field">Frecuencia<select bind:value={sourceForm.cadence}>{#each Object.entries(cadenceNames) as [key, label]}<option value={key}>{label}</option>{/each}</select></label>
                <label class="field">Comienza<input type="date" bind:value={sourceForm.start_date} required /></label>
                <button class="btn primary" disabled={busy}>Agregar fuente</button>
            </form>
            {#if !sources.length}<p class="empty">Aún no hay fuentes recurrentes.</p>{/if}
            <ul class="list">
                {#each sources as source (source.id)}
                    <li><span class="dot" style={`background:${source.person_color}`}></span><div class="grow"><b>{source.name}</b><small class="muted">{source.person_name} · {cadenceNames[source.cadence]}</small></div><b class="num">{money(source.amount)}</b><button class="btn sm" disabled={busy} onclick={() => receive(source)}><CheckCircle2 size={15} />Recibido</button><button class="icon" aria-label="Desactivar fuente" title="Desactivar fuente" onclick={() => remove(`/api/income-sources/${source.id}`)}><Trash2 size={16} /></button></li>
                {/each}
            </ul>
        </section>

        <section class="panel">
            <header><h2>Ingresos recibidos</h2></header>
            {#if !entries.length}<p class="empty">No hay ingresos registrados en {monthName(month)}.</p>{/if}
            <ul class="list">
                {#each entries as entry (entry.id)}
                    <li><span class="dot" style={`background:${entry.person_color}`}></span><div class="grow"><b>{entry.name}</b><small class="muted">{day(entry.date)} · {entry.person_name}{entry.note ? ` · ${entry.note}` : ''}</small></div><b class="num good">+{money(entry.amount)}</b><button class="icon" aria-label="Eliminar ingreso" title="Eliminar ingreso" onclick={() => remove(`/api/incomes/${entry.id}`)}><Trash2 size={16} /></button></li>
                {/each}
            </ul>
        </section>
    </div>

    <div class="stack">
        <section class="panel">
            <header><h2>Registrar ingreso puntual</h2></header>
            <form onsubmit={saveIncome}>
                <label class="field">Concepto<input bind:value={incomeForm.name} placeholder="Venta, bono, reembolso…" required /></label>
                <div class="fields"><label class="field">Monto<input type="number" min="0.01" step="0.01" bind:value={incomeForm.amount} required /></label><label class="field">Fecha<input type="date" bind:value={incomeForm.date} required /></label></div>
                <label class="field">Persona<select bind:value={incomeForm.person_id}>{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
                <label class="field">Nota<input bind:value={incomeForm.note} maxlength="300" /></label>
                <button class="btn primary" disabled={busy}>Registrar ingreso</button>
            </form>
        </section>

        <section class="panel">
            <header><UserPlus size={20} /><h2>Personas del hogar</h2></header>
            <form class="person" onsubmit={addPerson}><label class="field grow">Nombre<input bind:value={personForm.name} placeholder="Nombre" required /></label><label class="field color">Color<input type="color" bind:value={personForm.color} /></label><button class="btn" disabled={busy}>Agregar</button></form>
            <ul class="list">{#each people as p (p.id)}<li><span class="dot" style={`background:${p.color}`}></span><span class="grow">{p.name}</span>{#if p.scope === 'household'}<span class="chip">Vista consolidada</span>{:else}<button class="icon" aria-label="Eliminar persona" title="Eliminar persona; sus registros pasan a Familia" onclick={() => remove(`/api/people/${p.id}`)}><Trash2 size={16} /></button>{/if}</li>{/each}</ul>
        </section>
    </div>
</div>

<style>
    .kpis { display:grid; grid-template-columns:repeat(3,1fr); gap:var(--gap); margin-bottom:var(--gap); }
    .kpi b { font-size:30px; font-weight:500; }
    .layout { display:grid; grid-template-columns:minmax(0,1.55fr) minmax(300px,.85fr); gap:var(--gap); align-items:start; }
    .stack, form { display:flex; flex-direction:column; gap:12px; }
    .source { display:grid; grid-template-columns:1.4fr .8fr 1fr 1fr 1fr auto; align-items:end; }
    .person { flex-direction:row; align-items:end; }
    .color { width:70px; }
    input[type=color] { height:42px; padding:4px; }
    .dot { width:10px; height:10px; border-radius:50%; flex:none; }
    .list small { display:block; }
    .good { color:var(--good-ink); }
    .icon { border:0; background:transparent; color:var(--ink-3); padding:6px; cursor:pointer; }
    .icon:hover { color:var(--crit-ink); }
    @media (max-width:1100px) { .layout { grid-template-columns:1fr; } .source { grid-template-columns:repeat(2,1fr); } }
    @media (max-width:650px) { .kpis { grid-template-columns:1fr; } .source { grid-template-columns:1fr; } }
</style>
