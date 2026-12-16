<script>
    // Ingreso de referencia: lo que alimenta el presupuesto y los depósitos que salen en la Agenda.
    // Es configuración (fuentes, monto, cada cuánto, desde cuándo, de quién) más los ingresos adicionales.
    // No hay cifra grande: los montos se ven aquí, pero respetan el ojo de ocultar importes.
    import { Pencil, Plus, Trash2, CalendarDays, ChevronDown, Eye, EyeOff } from '@lucide/svelte';
    import { session, api, post, patch, del, toast, changed, ui } from '../../lib/api.svelte.js';
    import { money, monthName, today, day } from '../../lib/fmt.js';
    import { ledger, preferences, updatePrefs } from '../../lib/profile.svelte.js';
    import { personas, cargarPersonas } from '../../lib/personas.svelte.js';
    import Modal from '../Modal.svelte';
    import ConfirmDialog from '../ConfirmDialog.svelte';
    import MonthPicker from '../MonthPicker.svelte';
    import IngresoExtra from './IngresoExtra.svelte';
    import ErrorCarga from '../ErrorCarga.svelte';
    import Cargando from '../Cargando.svelte';

    const month = $derived(ledger.month);
    let sources = $state(null), entries = $state([]), loadError = $state('');
    let sourceForm = $state(null), busy = $state(false), confirmar = $state(null), extra = $state(false), calendario = $state(false);
    const people = $derived(personas.lista);
    const members = $derived(people.filter(p => p.scope !== 'household'));
    const sourceFor = personId => (sources || []).find(s => s.person_id === personId);
    const extraSources = $derived((sources || []).filter(source => !members.some(person => sourceFor(person.id)?.id === source.id)));

    let version = 0;
    async function load() {
        const current = ++version;
        const [, s, e] = await Promise.all([cargarPersonas(), api('/api/income-sources'), api(`/api/incomes?month=${month}`)]);
        if (version !== current) return;
        sources = s; entries = e;
    }
    $effect(() => { ui.refresh; month; loadError = ''; load().catch(e => { loadError = e.message; toast(e.message, true); }); });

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
    // depósitos del mes (los del salario cada 14 días y los adicionales), con su estado
    const depositos = $derived.by(() => {
        const lista = [], usados = new Set();
        for (const p of members) {
            const src = sourceFor(p.id); if (!src) continue;
            for (const f of fechasDe(src)) {
                const e = entries.find(x => x.source_id === src.id && x.date === f && !usados.has(x.id));
                if (e) usados.add(e.id);
                else if (f <= today()) continue;   // ya pasó y no está: se excluyó a mano
                lista.push({ key: 's' + src.id + f, date: f, persona: p.name, color: p.color, nombre: src.name, amount: e?.amount ?? src.amount, recibido: !!e, entry: e?.id, note: e?.note });
            }
        }
        for (const e of entries) if (!usados.has(e.id) && e.source_id) lista.push({ key: 'e' + e.id, date: e.date, persona: e.person_name, color: e.person_color, nombre: e.name, amount: e.amount, recibido: true, entry: e.id, note: e.note });
        return lista.sort((a, b) => a.date.localeCompare(b.date));
    });
    const extras = $derived(entries.filter(e => !e.source_id));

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

<div class="ref">
    <div class="intro">
        <p class="muted">Lo que cuentas recibir cada mes. Alimenta el presupuesto de Finanzas y los depósitos aparecen solos en la Agenda. No se muestra como cifra en Finanzas.</p>
        <button class="ojo" aria-label={preferences.values.hideMoney ? 'Mostrar importes' : 'Ocultar importes'} title={preferences.values.hideMoney ? 'Mostrar importes' : 'Ocultar importes'}
            onclick={() => updatePrefs({ hideMoney: !preferences.values.hideMoney })}>{#if preferences.values.hideMoney}<EyeOff size={17}/>{:else}<Eye size={17}/>{/if}</button>
    </div>

    {#if sources === null}
        {#if loadError}<ErrorCarga text={loadError} onretry={() => ui.refresh++} />{:else}<Cargando />{/if}
    {:else}
        <div class="personas" style:--cols={Math.max(1, members.length)}>
            {#each members as person (person.id)}
                {@const source = sourceFor(person.id)}
                <section class="panel persona">
                    <header><span class="avatar" style={`--person:${person.color}`}>{person.name.slice(0,1)}</span><div class="grow"><h3>{person.name}</h3><small class="muted">{source ? source.name + ' cada 14 días' : 'Falta configurar el ingreso habitual'}</small></div>
                        <button class="icon" title="Editar ingreso" aria-label="Editar ingreso de {person.name}" onclick={() => configure(person)}><Pencil size={16}/></button></header>
                    {#if source}
                        <div class="cifras">
                            <span><small>Cada depósito</small><b class="num">{money(source.amount)}</b></span>
                            <span class="der"><small>Próximo depósito</small><b>{corto(source.next_due)}</b></span>
                        </div>
                        <p class="schedule"><CalendarDays size={15}/>Cada 14 días desde {day(source.start_date)}. Las fechas aparecen solas en la agenda.</p>
                    {:else}
                        <button class="btn setup" onclick={() => configure(person)}>Configurar ingreso bisemanal</button>
                    {/if}
                </section>
            {/each}
        </div>

        {#if extraSources.length}
            <section class="panel">
                <header><h3 class="grow">Otros ingresos habituales</h3><span class="muted small">Fuentes anteriores o asignadas directamente a Familia.</span></header>
                <ul class="list">
                    {#each extraSources as source (source.id)}<li><span class="dot" style={`background:${source.person_color}`}></span><div class="grow"><b>{source.name}</b><small class="muted">{source.person_name} · {money(source.amount)} cada 14 días · próximo {day(source.next_due)}</small></div><button class="btn sm ghost" onclick={() => confirmar = { title: 'Desactivar ingreso', text: `¿Desactivar «${source.name}»? Dejará de generar depósitos.`, label: 'Desactivar', run: () => disableSource(source) }}>Desactivar</button></li>{/each}
                </ul>
            </section>
        {/if}

        <section class="panel">
            <header><h3 class="grow">Ingresos adicionales de {mesNombre}</h3><button class="btn ghost sm" onclick={() => extra = true}><Plus size={15}/>Ingreso extra</button></header>
            {#if extras.length}
                <ul class="leyenda">{#each extras as e (e.id)}<li><i style:background={e.person_color}></i><span class="grow">{e.name}<small class="muted"> · {e.person_name} · {day(e.date)}</small></span><b class="num">{money(e.amount)}</b><button class="icon" aria-label="Eliminar ingreso" title="Eliminar ingreso" onclick={() => confirmar = { title: 'Eliminar ingreso', text: '¿Eliminar este ingreso?', label: 'Eliminar', run: () => removeEntry(e.id) }}><Trash2 size={15}/></button></li>{/each}</ul>
            {:else}<p class="muted small">Nada extra este mes. Un bono, una venta o un reembolso se anotan aquí y suman al disponible.</p>{/if}
        </section>

        <section class="panel">
            <button class="plegar" aria-expanded={calendario} onclick={() => calendario = !calendario}>
                <h3 class="grow">Calendario de depósitos</h3><small class="muted">{depositos.length} en {mesNombre}</small><ChevronDown size={17} class={calendario ? 'abierto' : ''}/>
            </button>
            {#if calendario}
                <div class="mesbar"><MonthPicker bind:value={ledger.month} /></div>
                {#if !depositos.length}<p class="muted small">No hay depósitos previstos este mes.</p>{/if}
                <ul class="linea">
                    {#each depositos as d (d.key)}
                        <li>
                            <span class="fecha" class:ok={d.recibido}><b>{Number(d.date.slice(8))}</b><small>{mesCorto(d.date)}</small></span>
                            <span class="grow"><b>{d.persona}</b><small class="muted">{d.nombre}{d.note ? ' · ' + d.note : ''}</small></span>
                            <span class="chip-estado" class:ok={d.recibido}>{d.recibido ? 'Recibido' : 'Por recibir'}</span>
                            <b class="num monto">{money(d.amount)}</b>
                            {#if d.entry}<button class="icon" aria-label="Eliminar depósito" title="Eliminar depósito" onclick={() => confirmar = { title: 'Eliminar ingreso', text: '¿Eliminar este depósito? Se excluye del cálculo y del calendario.', label: 'Eliminar', run: () => removeEntry(d.entry) }}><Trash2 size={15}/></button>{:else}<span class="icon-hueco"></span>{/if}
                        </li>
                    {/each}
                </ul>
            {/if}
        </section>
    {/if}
</div>

{#if sourceForm}
    <Modal title={'Ingreso habitual · ' + (people.find(p => p.id === Number(sourceForm.person_id))?.name ?? '')} onclose={() => sourceForm = null} {busy}><form class="modal" onsubmit={saveSource}>
        <label class="field">Nombre<input bind:value={sourceForm.name} placeholder="Salario" required maxlength="80" /></label>
        <label class="field">Monto de cada depósito ($)<input type="number" min="0.01" step="0.01" bind:value={sourceForm.amount} required /><small class="muted">Escribe el monto bisemanal, no el total mensual.</small></label>
        <label class="field">Primera fecha de depósito<input type="date" bind:value={sourceForm.start_date} required /><small class="muted">Las fechas siguientes se calcularán automáticamente cada 14 días.</small></label>
        <div class="pie">{#if sourceForm.id}<button type="button" class="btn ghost danger" onclick={() => confirmar = { title: 'Desactivar ingreso', text: `¿Desactivar «${sourceForm.name}»? Dejará de generar depósitos.`, label: 'Desactivar', run: () => disableSource(sourceForm) }} disabled={busy}>Desactivar ingreso</button>{/if}<span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => sourceForm = null}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div>
    </form></Modal>
{/if}

{#if extra}<IngresoExtra onclose={() => extra = false} />{/if}

{#if confirmar}
    <ConfirmDialog danger title={confirmar.title} text={confirmar.text} confirmLabel={confirmar.label} onclose={() => confirmar = null}
        onconfirm={async () => { const c = confirmar; confirmar = null; await c.run(); }} />
{/if}

<style>
    .ref { display:grid; gap:var(--gap); min-width:0; }
    .intro { display:flex; align-items:flex-start; gap:12px; } .intro p { margin:0; flex:1; font-size:14px; }
    .ojo { width:40px; height:40px; border-radius:50%; display:grid; place-items:center; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink-2); cursor:pointer; flex:none; }
    .ojo:hover { color:var(--ink); }
    .personas { display:grid; grid-template-columns:repeat(var(--cols,2),minmax(0,1fr)); gap:var(--gap); }
    .ref .panel { min-width:0; gap:12px; }
    .ref header { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
    .ref h3 { margin:0; font-size:16px; }
    .avatar { width:40px; height:40px; display:grid; place-items:center; border-radius:50%; flex:none; color:var(--ink); font-weight:700; border:2px solid var(--person); background:color-mix(in srgb,var(--person) 18%,var(--surface)); }
    .cifras { display:flex; justify-content:space-between; align-items:flex-end; gap:10px; flex-wrap:wrap; }
    .cifras span { display:grid; gap:3px; } .cifras .der { text-align:right; }
    .cifras small { font-size:12.5px; color:var(--ink-3); } .cifras b { font-size:20px; } .cifras .der b { font-size:15px; }
    .schedule { display:flex; gap:7px; align-items:flex-start; color:var(--ink-3); font-size:13px; margin:0; }
    .setup { align-self:flex-start; }
    .plegar { display:flex; align-items:center; gap:10px; width:100%; border:0; background:none; padding:0; color:inherit; font:inherit; cursor:pointer; text-align:left; min-height:36px; }
    .plegar :global(svg.abierto) { transform:rotate(180deg); }
    .mesbar { display:flex; }
    .linea { list-style:none; margin:0; padding:0; display:grid; }
    .linea li { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid var(--line); min-width:0; }
    .linea li:first-child { border-top:0; }
    .fecha { width:42px; height:46px; flex:none; display:grid; place-content:center; text-align:center; border-radius:12px; border:1px solid var(--line-2); background:var(--surface-2); line-height:1.05; }
    .fecha b { font-size:17px; } .fecha small { font-size:11px; font-weight:700; color:var(--ink-3); } .fecha.ok small { color:var(--good-ink); }
    .linea .grow { display:grid; gap:2px; min-width:0; } .linea .grow b { font-size:14.5px; } .linea .grow small { font-size:12.5px; }
    .chip-estado { flex:none; font-size:12px; font-weight:600; padding:3px 10px; border-radius:99px; background:var(--surface-3); color:var(--ink-2); }
    .chip-estado.ok { background:color-mix(in srgb,var(--good) 16%,transparent); color:var(--good-ink); }
    .monto { min-width:80px; text-align:right; }
    .icon-hueco { width:34px; flex:none; }
    .leyenda { list-style:none; margin:0; padding:0; display:grid; gap:8px; }
    .leyenda li { display:flex; align-items:center; gap:10px; font-size:14px; min-width:0; }
    .leyenda i { width:10px; height:10px; border-radius:3px; flex:none; }
    .leyenda .grow { min-width:0; overflow-wrap:anywhere; } .leyenda small { color:var(--ink-3); font-size:12.5px; } .leyenda b { min-width:74px; text-align:right; }
    .dot { width:10px; height:10px; border-radius:50%; flex:none; } .list small { display:block; } .list li>.grow { display:flex; flex-direction:column; gap:4px; }
    .danger { color:var(--crit-ink); }
    .icon { border:0; background:transparent; color:var(--ink-3); width:34px; height:34px; border-radius:50%; cursor:pointer; display:grid; place-items:center; flex:none; } .icon:hover { color:var(--accent-ink); background:var(--surface-3); }
    .persona .icon { border:1px solid var(--line-2); }
    .modal { display:flex; flex-direction:column; gap:13px; }
    @media(width < 820px) {
        .personas { grid-template-columns:minmax(0,1fr); }
        .linea li { flex-wrap:wrap; }
        .chip-estado { order:5; margin-left:54px; }
        .icon { width:40px; height:40px; }
        .ref header .btn { min-height:44px; }
    }
</style>
