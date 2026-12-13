<script>
    let { secciones = null } = $props();
    import { ledger,detailed } from '../lib/profile.svelte.js';
    import { session, api, post, patch, del, toast, changed, ui } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, today, day } from '../lib/fmt.js';
    import { Pencil, Plus, Trash2, CalendarDays } from '@lucide/svelte';
    import { personas, cargarPersonas } from '../lib/personas.svelte.js';
    import CabeceraFinanzas from '../components/finanzas/CabeceraFinanzas.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';

    let month=$derived(ledger.month);
    let people = $state(personas.lista), sources = $state([]), entries = $state([]), summary = $state(null), personSummary = $state({});
    let sourceForm = $state(null), extraForm = $state(null), busy = $state(false);
    const members = $derived(people.filter(p => p.scope !== 'household'));
    const extraSources = $derived(sources.filter(source => !members.some(person => sourceFor(person.id)?.id === source.id)));

    let version=0;
    async function load() {
        const current=++version;
        const [p, s, e, balance] = await Promise.all([cargarPersonas(), api('/api/income-sources'), api(`/api/incomes?month=${month}`), api(`/api/summary?month=${month}`)]);
        if(version!==current)return;
        people = p; sources = s; entries = e; summary = balance;
        const pairs = await Promise.all(p.filter(x => x.scope !== 'household').map(async x => [x.id, await api(`/api/summary?month=${month}&person=${x.id}`)]));
        if(version!==current)return;
        personSummary = Object.fromEntries(pairs);
    }
    $effect(() => { ui.refresh; month; load().catch(e => toast(e.message, true)); });

    function sourceFor(personId) { return sources.find(s => s.person_id === personId); }
    // ronda 5c: depósitos del mes (los del salario cada 14 días y los adicionales), con su estado
    let quien = $state(''), estado = $state('');
    const filtroNombre = $derived(members.find(p => p.id === quien)?.name || 'Familia');
    const mesNombre = $derived(monthName(month).split(' ')[0].toLowerCase());
    const fecha = d => new Date(d + 'T12:00:00');
    const corto = d => d ? fecha(d).toLocaleDateString('es-PA', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '') : '';
    const mesCorto = d => fecha(d).toLocaleDateString('es-PA', { month: 'short' }).replace('.', '').toUpperCase();
    const iso = d => d.toLocaleDateString('en-CA');
    function fechasDe(source) {
        const [y, m] = month.split('-').map(Number), fin = new Date(y, m, 0, 12), lista = [];
        const d = fecha(source.start_date), ini = new Date(y, m - 1, 1, 12);
        while (d < ini) d.setDate(d.getDate() + 14);
        for (; d <= fin; d.setDate(d.getDate() + 14)) lista.push(iso(d));
        return lista;
    }
    const todos = $derived.by(() => {
        const lista = [], usados = new Set();
        for (const p of members) {
            const src = sourceFor(p.id); if (!src) continue;
            for (const f of fechasDe(src)) {
                const e = entries.find(x => x.source_id === src.id && x.date === f && !usados.has(x.id));
                if (e) usados.add(e.id);
                else if (f <= today()) continue;   // ya pasó y no está: se excluyó a mano (o se registra hoy al sincronizar)
                lista.push({ key: 's' + src.id + f, date: f, persona: p.name, color: p.color, person_id: p.id, nombre: src.name, amount: e?.amount ?? src.amount, recibido: !!e, entry: e?.id, note: e?.note });
            }
        }
        for (const e of entries) if (!usados.has(e.id) && e.source_id) lista.push({ key: 'e' + e.id, date: e.date, persona: e.person_name, color: e.person_color, person_id: e.person_id, nombre: e.name, amount: e.amount, recibido: true, entry: e.id, note: e.note });
        return lista.sort((a, b) => a.date.localeCompare(b.date));
    });
    const extras = $derived(entries.filter(e => !e.source_id && (!quien || e.person_id === quien)));
    const depositos = $derived(todos.filter(d => (!quien || d.person_id === quien) && (!estado || (estado === 'recibido') === d.recibido)));
    const faltan = $derived(todos.filter(d => !d.recibido).length);
    const proximo = $derived(todos.find(d => !d.recibido));
    const pctRecibido = $derived(summary?.incomesExpected ? Math.min(100, Math.round(summary.incomesReceived * 100 / summary.incomesExpected)) : 0);
    const reparto = $derived.by(() => {
        const lista = members.map(p => ({ id: p.id, name: p.name, color: p.color, total: personSummary[p.id]?.incomesExpected || 0 })).filter(r => r.total > 0);
        const t = lista.reduce((a, r) => a + r.total, 0);
        return lista.map(r => ({ ...r, pct: t ? Math.round(r.total * 100 / t) : 0 }));
    });
    const repartoTotal = $derived(reparto.reduce((a, r) => a + r.total, 0));
    function editarSalarios() { configure(members.find(p => p.id === session.personId) || members[0]); }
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
        extraForm = { name: '', amount: '', person_id: session.personId || family?.id || '', date: today(), note: '' };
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

<CabeceraFinanzas title="Ingresos" resumen={`${monthName(month)} · ${filtroNombre} · ${depositos.length} ${depositos.length === 1 ? 'depósito' : 'depósitos'}`} {secciones}>
    {#snippet acciones()}
        <button class="btn ghost" onclick={editarSalarios} disabled={!members.length}><Pencil size={15}/><span class="largo">Editar salarios</span><span class="corto">Salarios</span></button>
        <button class="btn primary" onclick={openExtra}><Plus size={16}/><span class="largo">Ingreso adicional</span><span class="corto">Ingreso</span></button>
    {/snippet}
    {#snippet barra()}
        <MonthPicker bind:value={ledger.month} />
        <span class="sep"></span>
        <div class="chips" role="group" aria-label="Persona">
            <button class:on={!quien} aria-pressed={!quien} onclick={() => quien = ''}>Familia</button>
            {#each members as p (p.id)}<button class:on={quien === p.id} aria-pressed={quien === p.id} onclick={() => quien = p.id}>{p.name}</button>{/each}
        </div>
        <span class="sep"></span>
        <div class="seg estado" role="group" aria-label="Estado">
            {#each [['', 'Todos'], ['recibido', 'Recibidos'], ['pendiente', 'Por recibir']] as [k, l]}<button class:on={estado === k} aria-pressed={estado === k} onclick={() => estado = k}>{l}</button>{/each}
        </div>
    {/snippet}
</CabeceraFinanzas>

{#if summary}
<div class="arriba" style:--cols={members.length}>
    <section class="panel hero">
        <span class="eyebrow">Ingresos previstos en {mesNombre}</span>
        <strong class="grande num">{money(summary.incomesExpected)}</strong>
        <span class="de">Ya llegaron {money(summary.incomesReceived)}{faltan ? ' · faltan ' + faltan + (faltan === 1 ? ' depósito' : ' depósitos') : ''}</span>
        <span class="barra-uso"><i style:width={pctRecibido + '%'}></i></span>
        <span class="uso"><small>{pctRecibido} % recibido</small>{#if proximo}<small>Próximo: {corto(proximo.date)}</small>{/if}</span>
        <div class="mini">
            <span><small>Recibido</small><b class="num">{money(summary.incomesReceived)}</b></span>
            <span><small>Por recibir</small><b class="num">{money(Math.max(0, summary.incomesExpected - summary.incomesReceived))}</b></span>
            <span><small>Adicionales</small><b class="num">{money(summary.extraIncome)}</b></span>
        </div>
    </section>
    {#each members as person (person.id)}
        {@const source = sourceFor(person.id)}
        {@const balance = personSummary[person.id]}
        <section class="panel persona">
            <header><span class="avatar" style={`--person:${person.color}`}>{person.name.slice(0,1)}</span><div class="grow"><h2>{person.name}</h2><small class="muted">{source ? source.name + ' cada 14 días' : 'Falta configurar el ingreso habitual'}</small></div><button class="icon" title="Editar ingreso" aria-label="Editar ingreso de {person.name}" onclick={() => configure(person)}><Pencil size={16}/></button></header>
            <div class="cifras">
                <span><small>Previsto este mes</small><b class="num">{money(balance?.incomesExpected || 0)}</b></span>
                {#if source}<span class="der"><small>Próximo depósito</small><b>{corto(source.next_due)}</b></span>{/if}
            </div>
            {#if source}
                <span class="barra-uso verde"><i style:width={(balance?.incomesExpected ? Math.min(100, Math.round((balance.incomesReceived || 0) * 100 / balance.incomesExpected)) : 0) + '%'}></i></span>
                <small class="muted pie">Recibido {money(balance?.incomesReceived || 0)} · {money(source.amount)} por depósito</small>
                {#if detailed()}<p class="schedule"><CalendarDays size={15}/>Cada 14 días desde {day(source.start_date)}. Las fechas aparecen solas en la agenda.</p>{/if}
            {:else}
                <button class="btn setup" onclick={() => configure(person)}>Configurar ingreso bisemanal</button>
            {/if}
        </section>
    {/each}
</div>

<div class="abajo">
    <section class="panel depositos">
        <header><h2 class="grow">Depósitos de {mesNombre}</h2><small class="muted">{depositos.length}{members.some(p => sourceFor(p.id)) ? ' · cada 14 días' : ''}</small></header>
        {#if !depositos.length}<p class="empty">No hay depósitos {estado || quien ? 'con este filtro' : 'previstos este mes'}.</p>{/if}
        <ul class="linea">
            {#each depositos as d (d.key)}
                <li>
                    <span class="fecha" class:ok={d.recibido}><b>{Number(d.date.slice(8))}</b><small>{mesCorto(d.date)}</small></span>
                    <span class="avatar chico" style={`--person:${d.color}`}>{d.persona.slice(0,1)}</span>
                    <span class="grow"><b>{d.persona}</b><small class="muted">{d.nombre}{d.extra ? ' · adicional' : ' · cada 14 días'}{detailed() && d.note ? ' · ' + d.note : ''}</small></span>
                    <span class="chip-estado" class:ok={d.recibido}>{d.recibido ? 'Recibido' : 'Por recibir'}</span>
                    <b class="num monto" class:pend={!d.recibido}>{money(d.amount)}</b>
                    {#if d.entry}<button class="icon" aria-label="Eliminar ingreso" title="Eliminar ingreso" onclick={() => removeEntry(d.entry)}><Trash2 size={15}/></button>{:else}<span class="icon-hueco"></span>{/if}
                </li>
            {/each}
        </ul>
        {#if depositos.length}<div class="total"><span>Total del mes</span><b class="num">{money(depositos.reduce((a, d) => a + d.amount, 0))}</b></div>{/if}
    </section>
    <section class="panel reparte">
        <h2>Cómo se reparte</h2>
        {#if repartoTotal}
            <span class="barra-reparto">{#each reparto as r (r.id)}<i style:width={r.pct + '%'} style:background={r.color}></i>{/each}</span>
            <ul class="leyenda">{#each reparto as r (r.id)}<li><i style:background={r.color}></i><span class="grow">{r.name}</span><small>{r.pct} %</small><b class="num">{money(r.total)}</b></li>{/each}</ul>
        {:else}<p class="muted small">Configura los salarios para ver cómo se reparte el ingreso.</p>{/if}
        <h3>Ingresos adicionales</h3>
        {#if extras.length}
            <ul class="leyenda">{#each extras as e (e.id)}<li><i style:background={e.person_color}></i><span class="grow">{e.name}<small class="muted"> · {e.person_name} · {day(e.date)}</small></span><b class="num">{money(e.amount)}</b><button class="icon" aria-label="Eliminar ingreso" title="Eliminar ingreso" onclick={() => removeEntry(e.id)}><Trash2 size={15}/></button></li>{/each}</ul>
        {:else}<p class="muted small">Nada extra este mes. Un bono, una venta o un reembolso se anotan aquí y suman al disponible.</p>{/if}
        <button class="btn ghost agregar" onclick={openExtra}><Plus size={15}/>Agregar ingreso adicional</button>
    </section>
</div>
{/if}

{#if extraSources.length}
    <section class="panel old-sources"><header><h2 class="grow">Otros ingresos habituales configurados</h2><span class="muted small">Fuentes anteriores o asignadas directamente a Familia.</span></header><ul class="list">
        {#each extraSources as source (source.id)}<li><span class="dot" style={`background:${source.person_color}`}></span><div class="grow"><b>{source.name}</b><small class="muted">{source.person_name} · {money(source.amount)} cada 14 días · próximo {day(source.next_due)}</small></div><button class="btn sm ghost" onclick={()=>disableSource(source)}>Desactivar</button></li>{/each}
    </ul></section>
{/if}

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
    .chips { display:flex; gap:6px; flex-wrap:wrap; }
    .chips button { min-height:36px; padding:0 14px; border-radius:999px; border:1px solid var(--line-2); background:transparent; color:var(--ink-2); font:inherit; font-size:13.5px; cursor:pointer; }
    .chips .on { background:var(--accent-soft); border-color:color-mix(in srgb,var(--accent) 60%,transparent); color:var(--accent-ink); font-weight:600; }
    .estado { width:auto; }
    .arriba { display:grid; grid-template-columns:minmax(0,1.15fr) repeat(var(--cols,2),minmax(0,1fr)); gap:var(--gap); align-items:stretch; margin-bottom:var(--gap); }
    .abajo { display:grid; grid-template-columns:minmax(0,1.5fr) minmax(0,1fr); gap:var(--gap); align-items:stretch; }
    .arriba > .panel, .abajo > .panel { min-width:0; gap:12px; }
    .hero { border-color:color-mix(in srgb,var(--good) 40%,var(--line)); background:linear-gradient(150deg,color-mix(in srgb,var(--good) 13%,var(--surface)),var(--surface) 62%); }
    .eyebrow { font-size:11.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--good-ink); }
    .grande { font-size:clamp(32px,3.6vw,44px); line-height:1.05; letter-spacing:-.03em; font-weight:700; }
    .de { color:var(--ink-2); font-size:14px; margin-top:-4px; }
    .barra-uso { display:block; height:8px; border-radius:99px; background:var(--surface-3); overflow:hidden; }
    .barra-uso i { display:block; height:100%; border-radius:inherit; background:var(--good); }
    .uso { display:flex; justify-content:space-between; gap:8px; } .uso small { font-size:12.5px; color:var(--ink-3); }
    .mini { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-top:auto; }
    .mini span { display:grid; gap:2px; padding:10px 12px; border-radius:12px; border:1px solid var(--line-2); background:color-mix(in srgb,var(--surface) 70%,transparent); min-width:0; }
    .mini small { font-size:12px; color:var(--ink-3); } .mini b { font-size:15px; }
    .persona header { display:flex; align-items:center; gap:12px; }
    .persona h2 { margin:0; font-size:16px; }
    .avatar { width:40px; height:40px; display:grid; place-items:center; border-radius:50%; flex:none; color:var(--ink); font-weight:700; border:2px solid var(--person); background:color-mix(in srgb,var(--person) 18%,var(--surface)); }
    .avatar.chico { width:32px; height:32px; font-size:13px; }
    .cifras { display:flex; justify-content:space-between; align-items:flex-end; gap:10px; margin-top:auto; padding-top:18px; flex-wrap:wrap; }
    .cifras span { display:grid; gap:3px; } .cifras .der { text-align:right; }
    .cifras small { font-size:12.5px; color:var(--ink-3); } .cifras b { font-size:22px; } .cifras .der b { font-size:15px; }
    .pie { font-size:12.5px; }
    .schedule { display:flex; gap:7px; align-items:flex-start; color:var(--ink-3); font-size:13px; margin:0; }
    .setup { align-self:flex-start; margin-top:auto; }
    .depositos header { display:flex; align-items:center; gap:10px; } .depositos h2, .reparte h2 { margin:0; font-size:17px; }
    .linea { list-style:none; margin:0; padding:0; display:grid; }
    .linea li { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid var(--line); min-width:0; }
    .linea li:first-child { border-top:0; }
    .fecha { width:42px; height:46px; flex:none; display:grid; place-content:center; text-align:center; border-radius:12px; border:1px solid var(--line-2); background:var(--surface-2); line-height:1.05; }
    .fecha b { font-size:17px; } .fecha small { font-size:10.5px; font-weight:700; color:var(--ink-3); } .fecha.ok small { color:var(--good-ink); }
    .linea .grow { display:grid; gap:2px; min-width:0; } .linea .grow b { font-size:14.5px; } .linea .grow small { font-size:12.5px; }
    .chip-estado { flex:none; font-size:12px; font-weight:600; padding:3px 10px; border-radius:99px; background:var(--surface-3); color:var(--ink-2); }
    .chip-estado.ok { background:color-mix(in srgb,var(--good) 16%,transparent); color:var(--good-ink); }
    .monto { min-width:80px; text-align:right; } .monto.pend { color:var(--ink-2); }
    .icon-hueco { width:34px; flex:none; }
    .total { display:flex; justify-content:space-between; padding-top:12px; border-top:1px solid var(--line); margin-top:auto; color:var(--ink-2); font-size:14px; } .total b { color:var(--ink); }
    .barra-reparto { display:flex; height:10px; border-radius:99px; overflow:hidden; background:var(--surface-3); gap:2px; }
    .barra-reparto i { display:block; height:100%; }
    .leyenda { list-style:none; margin:0; padding:0; display:grid; gap:8px; }
    .leyenda li { display:flex; align-items:center; gap:10px; font-size:14px; min-width:0; }
    .leyenda i { width:10px; height:10px; border-radius:3px; flex:none; }
    .leyenda .grow { min-width:0; overflow-wrap:anywhere; } .leyenda small { color:var(--ink-3); font-size:12.5px; } .leyenda b { min-width:74px; text-align:right; }
    .reparte h3 { margin:8px 0 0; padding-top:12px; border-top:1px solid var(--line); font-size:14px; }
    .reparte p { margin:0; }
    .agregar { align-self:flex-end; margin-top:auto; gap:7px; }
    .old-sources { margin-top:var(--gap); }
    .dot { width:10px; height:10px; border-radius:50%; flex:none; } .list small { display:block; } .list li>.grow { display:flex; flex-direction:column; gap:4px; }
    .danger { color:var(--crit-ink); }
    .icon { border:0; background:transparent; color:var(--ink-3); width:34px; height:34px; border-radius:50%; cursor:pointer; display:grid; place-items:center; flex:none; } .icon:hover { color:var(--accent-ink); background:var(--surface-3); }
    .persona .icon { border:1px solid var(--line-2); }
    dialog[open] { position:fixed; inset:0; margin:auto; z-index:40; box-shadow:0 0 0 100vmax rgba(0,0,0,.45); }
    .modal { display:flex; flex-direction:column; gap:13px; min-width:min(480px,85vw); }
    @media(width < 1250px) { .arriba { grid-template-columns:repeat(2,minmax(0,1fr)); } .hero { grid-column:1 / -1; } }
    @media(width < 960px) { .abajo { grid-template-columns:minmax(0,1fr); } }
    @media(width < 820px) {
        .arriba { grid-template-columns:minmax(0,1fr); }
        .chips { flex:1 1 100%; } .chips button { min-height:44px; flex:1; }
        .estado { flex:1 1 100%; } .estado button { flex:1; min-height:44px; }
        .linea li { flex-wrap:wrap; } .avatar.chico { display:none; }
        .chip-estado { order:5; margin-left:54px; }
        .icon { width:40px; height:40px; }
    }
</style>
