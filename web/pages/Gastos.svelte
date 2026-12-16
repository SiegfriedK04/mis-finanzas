<script>
    import { FileUp, Plus } from '@lucide/svelte';
    let { secciones = null } = $props();
    import { session, api, post, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, monthName, today, day, SOURCE, photoData } from '../lib/fmt.js';
    import Pagos from './Pagos.svelte';
    import { ledger, detailed } from '../lib/profile.svelte.js';
    import { personas } from '../lib/personas.svelte.js';
    import { finanzas, seguirFinanzas, elegirPersona, nombrePersona } from '../lib/finanzas.svelte.js';
    import CabeceraFinanzas from '../components/finanzas/CabeceraFinanzas.svelte';
    import Mes from '../components/finanzas/Mes.svelte';
    import IngresoExtra from '../components/finanzas/IngresoExtra.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    import ImportarEstado from '../components/ImportarEstado.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';
    import Cargando from '../components/Cargando.svelte';
    import ErrorCarga from '../components/ErrorCarga.svelte';

    seguirFinanzas();
    const views={resumen:'Mes',movimientos:'Movimientos',fijos:'Pagos fijos',revisar:'Por revisar'};
    const tab=$derived(Object.hasOwn(views,ui.expenseTab)?ui.expenseTab:'resumen');
    let menu=$state(false),startKind=$state(''),importing=$state(false),extra=$state(false);
    const sources = { ...SOURCE, bank: 'Estado de cuenta' };
    const month=$derived(ledger.month);
    const people=$derived(personas.lista);
    const person=$derived(finanzas.person);
    function switchTo(id){
        if(id!=='fijos')startKind='';
        menu=false;ui.expenseTab=id;
        history.replaceState(null,'','#gastos?vista='+id);
    }
    // El período (semana, mes, año) solo existe en Movimientos; el Mes siempre es un mes.
    let periodo = $state('month'), anchor = $state(today()), year = $state(Number(today().slice(0,4))), category = $state(''), q = $state(''), qBuscar = $state('');
    const period = $derived(tab==='movimientos' ? periodo : 'month');
    // La búsqueda espera 300 ms tras la última tecla antes de preguntar al servidor.
    $effect(() => { const texto = q; const t = setTimeout(() => { qBuscar = texto; }, 300); return () => clearTimeout(t); });
    let loadError = $state(''), rows = $state(null), drafts = $state([]), cats = $state([]), projects = $state([]), editing = $state(null), adding = $state(false), busy = $state(''), photoInput;
    function iso(d){ return d.toLocaleDateString('en-CA'); }
    function dates(){
        if(period==='month') return {month};
        if(period==='year') return {from:`${year}-01-01`,to:`${year}-12-31`};
        const d=new Date(`${anchor}T12:00:00`), monday=new Date(d); monday.setDate(d.getDate()-((d.getDay()+6)%7)); const sunday=new Date(monday); sunday.setDate(monday.getDate()+6);
        return {from:iso(monday),to:iso(sunday)};
    }
    const periodLabel = $derived(period==='month' ? monthName(month) : period==='year' ? String(year) : `Semana del ${day(dates().from)} al ${day(dates().to)}`);
    // Los movimientos solo se piden cuando se ven; los borradores siempre, para el contador de «Por revisar».
    $effect(() => {
        ui.refresh;
        let current=true;
        api('/api/drafts').then(v => { if(current)drafts = v; }).catch(() => {});
        if(tab!=='movimientos'){ return ()=>{current=false}; }
        period; anchor; year; month;
        const params = new URLSearchParams({ ...dates(), ...(category ? { category } : {}), ...(person ? { person } : {}), ...(qBuscar.trim() ? { q: qBuscar.trim() } : {}) });
        loadError = '';
        api(`/api/expenses?${params}`).then(v => { if(current)rows = v; }).catch(e => { if(current){ loadError = e.message; toast(e.message, true); } });
        return ()=>{current=false};
    });
    $effect(() => { ui.refresh; api('/api/categories').then(v => { cats = v; }).catch(() => {}); api('/api/projects').then(v => { projects = v; }).catch(() => {}); });
    const catOf = (id) => cats.find(c => c.id === id);
    const projectOf = (id) => projects.find(p => p.id === id);
    // UI-7: mientras los datos no llegan se muestra «—», no $0.00
    const dinero = v => rows === null ? '—' : money(v);
    const total = $derived((rows || []).reduce((a, r) => a + (r.amount || 0), 0));
    const personName = $derived(nombrePersona());
    const quien = r => people.find(p => p.id === r.person_id && p.scope !== 'household')?.name || '';
    const porDia = $derived.by(() => { const m = new Map(); for (const r of rows || []) { if (!m.has(r.date)) m.set(r.date, []); m.get(r.date).push(r); } return [...m]; });
    const fecha = d => new Date(d + 'T12:00:00');
    const diaLargo = d => { const t = fecha(d).toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric', month: 'long' }); return d === today() ? 'Hoy, ' + t : t[0].toUpperCase() + t.slice(1); };

    async function confirm(d) {
        if (d.amount == null) { editing = d; return; }
        if (busy) return;
        busy = `c${d.id}`;
        try { await api(`/api/expenses/${d.id}`, { method: 'PATCH', body: { status: 'confirmed' } }); toast(`Confirmado: ${money(d.amount)} ${d.vendor || ''}`); changed(); } catch (e) { toast(e.message, true); } finally { busy = ''; }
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
    function imported({ created, skipped }) {
        importing = false;
        switchTo('revisar');
        changed();
        const added = created === 1 ? 'Se agregó 1 borrador.' : `Se agregaron ${created} borradores.`;
        const omitted = skipped === 1 ? ' Se omitió 1.' : skipped ? ` Se omitieron ${skipped}.` : '';
        toast(created ? added + omitted : 'No había gastos nuevos para agregar.');
    }
</script>

<CabeceraFinanzas title="Finanzas" resumen={tab==='fijos'?'Facturas y suscripciones':tab==='revisar'?'Recibos sin confirmar':tab==='movimientos'?`${periodLabel} · ${personName} · ${rows?.length ?? 0} movimientos`:`${monthName(month)} · ${personName}`} {secciones}>
    {#snippet acciones()}
        <button class="btn primary" aria-expanded={menu} onclick={()=>menu=!menu}><Plus size={17}/>Agregar</button>
    {/snippet}
    {#snippet barra()}
        {#if tab==='resumen'||tab==='movimientos'}
            {#if period==='month'}<MonthPicker bind:value={ledger.month}/>{:else if period==='week'}<input class="flt date" type="date" bind:value={anchor} aria-label="Semana que contiene esta fecha"/>{:else}<input class="flt year" type="number" min="2000" max="2100" bind:value={year} aria-label="Año"/>{/if}
            {#if tab==='movimientos'}<div class="seg periodo"><button class:on={periodo==='week'} onclick={()=>periodo='week'}>Semana</button><button class:on={periodo==='month'} onclick={()=>periodo='month'}>Mes</button><button class:on={periodo==='year'} onclick={()=>periodo='year'}>Año</button></div>{/if}
            <span class="sep"></span>
        {/if}
        <div class="pestanas" role="group" aria-label="Vistas de Finanzas">
            {#each Object.entries(views) as [key,label]}
                <button class:chosen={tab===key} aria-pressed={tab===key} onclick={()=>switchTo(key)}>{#if key==='revisar'&&drafts.length}<i class="punto"></i>{/if}{label}{key==='revisar'&&drafts.length?' · '+drafts.length:''}</button>
            {/each}
        </div>
        {#if tab==='resumen'||tab==='movimientos'}
            <select class="flt persona" value={person} onchange={e=>elegirPersona(e.currentTarget.value)} aria-label="Persona">{#each people as p (p.id)}<option value={String(p.id)}>{p.name}</option>{/each}</select>
        {/if}
    {/snippet}
</CabeceraFinanzas>
{#snippet importButton()}
    <button class="btn" onclick={() => { menu = false; importing = true; }} disabled={!!busy}>
        <FileUp size={17} /> Importar estado de cuenta
    </button>
{/snippet}
{#if busy==='photo'}<p class="panel leyendo" role="status" aria-live="polite">Leyendo recibo…</p>{/if}
{#if menu}
    <div class="panel addmenu">
        <button class="btn" onclick={()=>{adding=true;menu=false}}>Gasto</button>
        <button class="btn" onclick={()=>{extra=true;menu=false}}>Ingreso extra</button>
        {#each [['bill','Factura'],['subscription','Suscripción']] as [kind,label]}
            <button class="btn" onclick={()=>{startKind=kind;switchTo('fijos')}}>{label}</button>
        {/each}
        <button class="btn" onclick={()=>{menu=false;photoInput.click()}} disabled={!!busy}>Foto de recibo</button>
        {@render importButton()}
        {#if session.integrations}<button class="btn" onclick={syncNow} disabled={!!busy}>{busy==='gmail'?'Revisando…':'Revisar Gmail'}</button>{/if}
    </div>
{/if}
<input type="file" accept="image/*" hidden bind:this={photoInput} onchange={photo} />
{#if adding}<ExpenseForm categories={cats} {projects} {people} onclose={() => { adding = false; }} />{/if}
{#if editing}<ExpenseForm expense={editing.source === 'bank' ? { ...editing, source: sources.bank } : editing} categories={cats} {projects} {people} onclose={() => { editing = null; }} />{/if}
{#if extra}<IngresoExtra onclose={() => { extra = false; }} />{/if}
{#if importing}<ImportarEstado onclose={() => { importing = false; }} onimport={imported} />{/if}

{#snippet movimiento(r)}
    {@const c = catOf(r.category_id)}
    <li>
        <CategoryIcon name={c?.name || 'Otros'} color={c?.color || '#888'} />
        <button class="grow txt" onclick={() => { editing = r; }}>
            <b>{r.vendor || c?.name || 'Gasto'}</b>
            <small class="muted">{c?.name || 'Otros'}{quien(r) ? ' · ' + quien(r) : ''}{r.recurring_id ? ' · pago fijo' : ''}{r.project_id ? ` · ${projectOf(r.project_id)?.name || 'Proyecto'}` : ''}{detailed()&&r.method ? ` · ${r.method}` : ''}{detailed()&&r.note ? ` · ${r.note}` : ''}</small>
        </button>
        {#if detailed() && r.source !== 'manual' && !r.recurring_id}<span class="chip">{sources[r.source] || r.source}</span>{/if}
        <b class="num amt">{money(r.amount)}</b>
    </li>
{/snippet}

{#if tab==='fijos'}
    <Pagos bind:startKind/>
{:else if tab==='revisar'}
    {#if !drafts.length}<section class="panel"><header><p class="empty grow">No quedan recibos por revisar.</p>{#if !menu}{@render importButton()}{/if}</header></section>{/if}
{#if drafts.length}
    <section class="panel drafts">
        <header><h2 class="grow">Por revisar ({drafts.length})</h2>{#if !menu}{@render importButton()}{/if}</header>
        <span class="muted small">Estos gastos solo cuentan cuando los confirmas.</span>
        <ul class="list">
            {#each drafts as d (d.id)}
                {@const c = catOf(d.category_id)}
                <li>
                    <CategoryIcon name={c?.name || 'Otros'} color={c?.color || '#888'} />
                    <button class="grow txt" onclick={() => { editing = d; }}>
                        <b>{d.vendor || 'Sin nombre'}</b>
                        <small class="muted">{day(d.date)} · {sources[d.source]}{#if d.data?.summary || d.data?.subject} · {d.data.summary || d.data.subject}{/if}</small>
                        {#if d.note?.startsWith('Sin leer')}<small class="warnline">{d.note}</small>{/if}
                        {#if d.duplicate}<small class="warnline">¿Repetido? Ya hay {money(d.duplicate.amount)} en {d.duplicate.vendor} el {day(d.duplicate.date)}</small>{/if}
                    </button>
                    <b class="num">{money(d.amount)}</b>
                    <div class="row actions">
                        {#if d.data?.raw}<button class="btn sm" disabled={!!busy} onclick={() => reread(d)}>{busy === `r${d.id}` ? 'Leyendo…' : 'Leer con IA'}</button>{/if}
                        <button class="btn sm" onclick={() => { editing = d; }}>Revisar</button>
                        <button class="btn sm primary" disabled={!!busy} onclick={() => confirm(d)}>{busy === `c${d.id}` ? 'Guardando…' : 'Confirmar'}</button>
                    </div>
                </li>
            {/each}
        </ul>
    </section>
{/if}

{:else if tab==='movimientos'}
    <section class="panel">
        <header class="mov-head">
            <h2 class="grow">Movimientos · {rows ? rows.length : '—'}<small class="muted"> · {dinero(total)}</small></h2>
            <select class="flt" bind:value={category} aria-label="Categoría"><option value="">Todas las categorías</option>{#each cats as c (c.id)}<option value={String(c.id)}>{c.name}</option>{/each}</select>
            <input class="flt" type="search" placeholder="Buscar comercio o nota" bind:value={q} aria-label="Buscar comercio o nota" />
            {#if period==='month'}<a class="btn ghost sm" href="/api/export.csv?month={month}" download>Exportar CSV</a>{/if}
        </header>
        {#if loadError && rows === null}<ErrorCarga text={loadError} onretry={() => ui.refresh++} />{:else if rows === null}<Cargando />{/if}
        {#if rows && !rows.length}<p class="empty">Sin gastos {category || q ? 'con ese filtro' : 'en este período'}. Agrégalos con «Agregar», una foto o Gmail.</p>{/if}
        {#each porDia as [fecha, lista] (fecha)}
            <h3 class="dia-h"><span>{diaLargo(fecha)}</span><b class="num">{money(lista.reduce((a,r)=>a+(r.amount||0),0))}</b></h3>
            <ul class="list">{#each lista as r (r.id)}{@render movimiento(r)}{/each}</ul>
        {/each}
    </section>
{:else}
    <Mes ir={switchTo} />
{/if}

<style>
    .leyendo{margin-bottom:var(--gap);color:var(--ink-2);font-size:14px}
    .addmenu{margin-bottom:var(--gap);flex-direction:row;flex-wrap:wrap}
    .periodo{width:auto}
    .pestanas{display:flex;gap:6px;flex-wrap:wrap}
    .pestanas button{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 13px;border-radius:999px;border:1px solid var(--line-2);background:transparent;color:var(--ink-2);font:inherit;font-size:13.5px;cursor:pointer;white-space:nowrap}
    .pestanas button:hover{color:var(--ink)}
    .pestanas .chosen{background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 60%,transparent);color:var(--accent-ink);font-weight:600}
    .punto{width:7px;height:7px;border-radius:50%;background:var(--warn)}
    .flt{width:auto !important;min-width:150px}
    .persona{min-width:130px}
    .date{min-width:145px}.year{min-width:90px;width:100px!important}
    .mov-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .mov-head h2{margin:0;font-size:17px}
    .dia-h{display:flex;justify-content:space-between;gap:8px;margin:16px 0 4px;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-3)}
    .dia-h b{color:var(--ink-2);letter-spacing:0}
    .drafts { margin-bottom: var(--gap); border-color: color-mix(in srgb, var(--warn) 35%, var(--line)); }
    .drafts .txt b { overflow-wrap: anywhere; }
    .txt { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; min-width:0; }
    .list li>.grow { display:flex; flex-direction:column; gap:4px; }
    .txt b { font-weight: 550; }
    .txt small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .amt { min-width: 80px; text-align: right; }
    @media(width < 820px){
        .pestanas{display:grid;grid-template-columns:1fr 1fr;flex:1 1 100%}
        .pestanas button{min-height:44px;justify-content:center}
        .periodo{flex:1}
        .persona{flex:1 1 100%;min-width:0;width:100% !important}
        .mov-head .flt{flex:1 1 100%;width:100% !important}
        .drafts .actions { flex-basis: 100%; justify-content:flex-end; }
        .drafts .actions .btn { min-height: 44px; }
        .list li{flex-wrap:wrap}.list li .grow{min-width:100px}
        .txt small { white-space:normal; overflow:visible; text-overflow:clip; line-height:1.35; }
    }
</style>
