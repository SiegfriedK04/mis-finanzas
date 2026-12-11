<script>
    import { api, post, patch, del, toast, changed, ui } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, today, day } from '../lib/fmt.js';
    import { Pencil, Plus, Trash2, CalendarDays } from '@lucide/svelte';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';

    let month = $state(thisMonth()), people = $state([]), sources = $state([]), entries = $state([]), summary = $state(null), personSummary = $state({});
    let sourceForm = $state(null), extraForm = $state(null), busy = $state(false);
    const members = $derived(people.filter(p => p.scope !== 'household'));
    const extraSources = $derived(sources.filter(source => !members.some(person => sourceFor(person.id)?.id === source.id)));

    async function load() {
        const [p, s, e, balance] = await Promise.all([api('/api/people'), api('/api/income-sources'), api(`/api/incomes?month=${month}`), api(`/api/summary?month=${month}`)]);
        people = p; sources = s; entries = e; summary = balance;
        const pairs = await Promise.all(p.filter(x => x.scope !== 'household').map(async x => [x.id, await api(`/api/summary?month=${month}&person=${x.id}`)]));
        personSummary = Object.fromEntries(pairs);
    }
    $effect(() => { ui.refresh; month; load().catch(e => toast(e.message, true)); });

    function sourceFor(personId) { return sources.find(s => s.person_id === personId); }
    function configure(person) {
        const source = sourceFor(person.id);
        sourceForm = source ? { ...source } : { name: 'Salario', amount: '', person_id: person.id, cadence: 'biweekly', start_date: today() };
    }
    async function saveSource(e) {
        e.preventDefault(); busy = true;
        const body = { ...sourceForm, amount: Number(sourceForm.amount), person_id: Number(sourceForm.person_id), cadence: 'biweekly' };
        try {
            if (sourceForm.id) await patch(`/api/income-sources/${sourceForm.id}`, body); else await post('/api/income-sources', body);
            sourceForm = null; toast('Ingreso bisemanal guardado'); changed();
        } catch (err) { toast(err.message, true); }
        busy = false;
    }
    function openExtra() {
        const family = people.find(p => p.scope === 'household');
        extraForm = { name: '', amount: '', person_id: members[0]?.id || family?.id || '', date: today(), note: '' };
    }
    async function saveExtra(e) {
        e.preventDefault(); busy = true;
        try {
            await post('/api/incomes', { ...extraForm, amount: Number(extraForm.amount), person_id: Number(extraForm.person_id) });
            extraForm = null; toast('Ingreso adicional registrado'); changed();
        } catch (err) { toast(err.message, true); }
        busy = false;
    }
    async function removeEntry(id) {
        try { await del(`/api/incomes/${id}`); toast('Depósito excluido del cálculo y del calendario'); changed(); } catch (e) { toast(e.message, true); }
    }
    async function disableSource(source) {
        busy = true;
        try { await del(`/api/income-sources/${source.id}`); sourceForm = null; toast('Ingreso habitual desactivado'); changed(); }
        catch (e) { toast(e.message, true); }
        busy = false;
    }
</script>

<Head title="Ingresos" eyebrow="Configura cada salario una sola vez; los depósitos se programan cada 14 días">
    <MonthPicker bind:value={month} />
    <button class="btn primary" onclick={openExtra}><Plus size={16}/>Ingreso adicional</button>
</Head>

{#if summary}
    <section class="panel family-card">
        <div><span class="eyebrow">INGRESO FAMILIAR PREVISTO · {monthName(month)}</span><strong>{money(summary.incomesExpected)}</strong><small class="muted">Suma de los depósitos bisemanales programados para el hogar</small></div>
        <div class="family-metrics"><span><small>Recibido</small><b>{money(summary.incomesReceived)}</b></span><span><small>Pendiente</small><b>{money(Math.max(0, summary.incomesExpected-summary.incomesReceived))}</b></span></div>
    </section>
{/if}

<div class="member-grid">
    {#each members as person (person.id)}
        {@const source = sourceFor(person.id)}
        {@const balance = personSummary[person.id]}
        <section class="panel member-card">
            <header><span class="avatar" style={`--person:${person.color}`}>{person.name.slice(0,1)}</span><div class="grow"><h2>{person.name}</h2><small class="muted">{source ? 'Ingreso habitual configurado' : 'Falta configurar el ingreso habitual'}</small></div><button class="icon" title="Editar ingreso" aria-label="Editar ingreso de {person.name}" onclick={() => configure(person)}><Pencil size={16}/></button></header>
            <div class="member-amount"><small>Previsto este mes</small><b>{money(balance?.incomesExpected || 0)}</b></div>
            {#if source}
                <div class="source-details"><span><small>Por depósito</small><b>{money(source.amount)}</b></span><span><small>Próximo depósito</small><b>{day(source.next_due)}</b></span></div>
                <p class="schedule"><CalendarDays size={15}/>Cada 14 días desde {day(source.start_date)}. Las fechas aparecen automáticamente en la agenda.</p>
            {:else}
                <button class="btn setup" onclick={() => configure(person)}>Configurar ingreso bisemanal</button>
            {/if}
        </section>
    {/each}
</div>

{#if extraSources.length}
    <section class="panel old-sources"><header><h2 class="grow">Otros ingresos habituales configurados</h2><span class="muted small">Fuentes anteriores o asignadas directamente a Familia.</span></header><ul class="list">
        {#each extraSources as source (source.id)}<li><span class="dot" style={`background:${source.person_color}`}></span><div class="grow"><b>{source.name}</b><small class="muted">{source.person_name} · {money(source.amount)} cada 14 días · próximo {day(source.next_due)}</small></div><button class="btn sm ghost" onclick={()=>disableSource(source)}>Desactivar</button></li>{/each}
    </ul></section>
{/if}

<section class="panel history">
    <header><h2 class="grow">Ingresos recibidos en {monthName(month)}</h2><span class="muted small">Los depósitos habituales se registran al llegar su fecha.</span></header>
    {#if !entries.length}<p class="empty">Todavía no hay ingresos registrados para este período.</p>{/if}
    <ul class="list">
        {#each entries as entry (entry.id)}
            <li><span class="dot" style={`background:${entry.person_color}`}></span><div class="grow"><b>{entry.name}</b><small class="muted">{day(entry.date)} · {entry.person_name}{entry.note ? ` · ${entry.note}` : ''}</small></div><b class="num good">+{money(entry.amount)}</b><button class="icon" aria-label="Eliminar ingreso" title="Eliminar ingreso" onclick={() => removeEntry(entry.id)}><Trash2 size={16}/></button></li>
        {/each}
    </ul>
</section>

{#if sourceForm}
    <dialog open><form class="modal" onsubmit={saveSource}>
        <span class="eyebrow">INGRESO HABITUAL</span><h2>{people.find(p=>p.id===Number(sourceForm.person_id))?.name}</h2>
        <label class="field">Nombre<input bind:value={sourceForm.name} placeholder="Salario" required maxlength="80" /></label>
        <label class="field">Monto de cada depósito ($)<input type="number" min="0.01" step="0.01" bind:value={sourceForm.amount} required /><small class="muted">Escribe el monto bisemanal, no el total mensual.</small></label>
        <label class="field">Primera fecha de depósito<input type="date" bind:value={sourceForm.start_date} required /><small class="muted">Las fechas siguientes se calcularán automáticamente cada 14 días.</small></label>
        <div class="row">{#if sourceForm.id}<button type="button" class="btn ghost danger" onclick={()=>disableSource(sourceForm)} disabled={busy}>Desactivar ingreso</button>{/if}<span class="grow"></span><button type="button" class="btn ghost" onclick={()=>sourceForm=null}>Cancelar</button><button class="btn primary" disabled={busy}>Guardar</button></div>
    </form></dialog>
{/if}

{#if extraForm}
    <dialog open><form class="modal" onsubmit={saveExtra}>
        <span class="eyebrow">INGRESO NO HABITUAL</span><h2>Registrar ingreso adicional</h2>
        <label class="field">Concepto<input bind:value={extraForm.name} placeholder="Trabajo adicional, bono, reembolso…" required /></label>
        <div class="fields"><label class="field">Monto ($)<input type="number" min="0.01" step="0.01" bind:value={extraForm.amount} required /></label><label class="field">Fecha<input type="date" bind:value={extraForm.date} required /></label></div>
        <label class="field">Persona<select bind:value={extraForm.person_id}>{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
        <label class="field">Nota<input bind:value={extraForm.note} maxlength="300" /></label>
        <div class="row"><span class="grow"></span><button type="button" class="btn ghost" onclick={()=>extraForm=null}>Cancelar</button><button class="btn primary" disabled={busy}>Registrar</button></div>
    </form></dialog>
{/if}

<style>
    .family-card { display:flex; justify-content:space-between; align-items:center; margin-bottom:var(--gap); padding:28px; background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 13%,var(--surface)),var(--surface)); }
    .family-card strong { display:block; font-size:40px; margin:7px 0 3px; }
    .family-metrics { display:flex; gap:36px; } .family-metrics span,.source-details span { display:flex; flex-direction:column; gap:4px; } .family-metrics b { font-size:20px; }
    .member-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--gap); margin-bottom:var(--gap); }
    .member-card header { margin-bottom:18px; } .avatar { width:38px; height:38px; display:grid; place-items:center; border-radius:50%; color:white; background:var(--person); font-weight:700; }
    .member-amount small,.source-details small,.family-metrics small { color:var(--ink-3); } .member-amount b { display:block; font-size:28px; margin-top:3px; }
    .source-details { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:18px; padding-top:16px; border-top:1px solid var(--line); }
    .schedule { display:flex; gap:7px; align-items:flex-start; color:var(--ink-3); font-size:13px; margin:15px 0 0; }
    .setup { width:100%; margin-top:16px; } .old-sources,.history { margin-top:var(--gap); }
    .dot { width:10px; height:10px; border-radius:50%; flex:none; } .good { color:var(--good-ink); } .list small { display:block; } .list li>.grow { display:flex; flex-direction:column; gap:4px; }
    .danger { color:var(--crit-ink); }
    .icon { border:0; background:transparent; color:var(--ink-3); padding:7px; cursor:pointer; display:flex; align-items:center; } .icon:hover { color:var(--accent); }
    dialog[open] { position:fixed; inset:0; margin:auto; z-index:40; box-shadow:0 0 0 100vmax rgba(0,0,0,.45); }
    .modal { display:flex; flex-direction:column; gap:13px; min-width:min(480px,85vw); }
    @media(max-width:760px){ .family-card{align-items:flex-start;flex-direction:column;gap:22px}.member-grid{grid-template-columns:1fr}.family-metrics{width:100%;justify-content:space-between} }
</style>
