<script>
    import { FileUp, Plus } from '@lucide/svelte';
    let { secciones = null } = $props();
    import { session, api, post, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, today, day, SOURCE, photoData } from '../lib/fmt.js';
    import Pagos from './Pagos.svelte';
    import {ledger,detailed,personFor,selectPerson} from '../lib/profile.svelte.js';
    import { personas, cargarPersonas } from '../lib/personas.svelte.js';
    import CabeceraFinanzas from '../components/finanzas/CabeceraFinanzas.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    import ImportarEstado from '../components/ImportarEstado.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';

    const views={resumen:'Resumen',movimientos:'Movimientos',fijos:'Pagos fijos',revisar:'Por revisar'};
    const tab=$derived(Object.hasOwn(views,ui.expenseTab)?ui.expenseTab:'resumen');
    let menu=$state(false),startKind=$state(''),importing=$state(false);
    const sources = { ...SOURCE, bank: 'Estado de cuenta' };
    const month=$derived(ledger.month);
    function switchTo(id){
        if(id!=='fijos')startKind='';
        menu=false;ui.expenseTab=id;
        history.replaceState(null,'','#gastos?vista='+id);
    }
    let period = $state('month'), anchor = $state(today()), year = $state(Number(today().slice(0,4))), category = $state(''), q = $state('');
    let rows = $state(null), summary = $state(null), drafts = $state([]), cats = $state([]), projects = $state([]), people = $state(personas.lista), person = $state(personas.lista.length ? personFor(personas.lista) : ''), editing = $state(null), adding = $state(false), busy = $state(''), photoInput;
    function iso(d){ return d.toLocaleDateString('en-CA'); }
    function dates(){
        if(period==='month') return {month};
        if(period==='year') return {from:`${year}-01-01`,to:`${year}-12-31`};
        const d=new Date(`${anchor}T12:00:00`), monday=new Date(d); monday.setDate(d.getDate()-((d.getDay()+6)%7)); const sunday=new Date(monday); sunday.setDate(monday.getDate()+6);
        return {from:iso(monday),to:iso(sunday)};
    }
    const periodLabel = $derived(period==='month' ? monthName(month) : period==='year' ? String(year) : `Semana del ${day(dates().from)} al ${day(dates().to)}`);
    $effect(() => {
        ui.refresh;
        let current=true;
        period; anchor; year; month;
        const params = new URLSearchParams({ ...dates(), ...(category && tab==='movimientos' ? { category } : {}), ...(person ? { person } : {}), ...(tab==='movimientos'&&q.trim() ? { q: q.trim() } : {}) });
        api(`/api/expenses?${params}`).then(v => { if(current)rows = v; }).catch(e => toast(e.message, true));
        if(period==='month') api(`/api/summary?month=${month}${person?`&person=${person}`:''}`).then(v=>{if(current)summary=v}).catch(()=>{}); else summary=null;
        api('/api/drafts').then(v => { if(current)drafts = v; }).catch(() => {});
        return ()=>{current=false};
    });
    $effect(() => { ui.refresh; api('/api/categories').then(v => { cats = v; }).catch(() => {}); api('/api/projects').then(v => { projects = v; }).catch(() => {}); cargarPersonas().then(v => { people = v; if (!person) { person=personFor(v); } }).catch(() => {}); });
    const catOf = (id) => cats.find(c => c.id === id);
    const projectOf = (id) => projects.find(p => p.id === id);
    const total = $derived((rows || []).reduce((a, r) => a + (r.amount || 0), 0));
    const fixedTotal = $derived((rows || []).filter(r=>r.recurring_id||r.source==='recurring').reduce((a,r)=>a+(r.amount||0),0));
    const extraTotal = $derived(total-fixedTotal);
    // ronda 5c: datos del resumen
    const personName = $derived(people.find(p => String(p.id) === person)?.name || 'Familia');
    const quien = r => people.find(p => p.id === r.person_id && p.scope !== 'household')?.name || '';
    const mesNombre = $derived(monthName(month).split(' ')[0].toLowerCase());
    const quedan = $derived.by(() => { if (period !== 'month' || month < thisMonth()) return 0; const [y, m] = month.split('-').map(Number); return month > thisMonth() ? new Date(y, m, 0).getDate() : new Date(y, m, 0).getDate() - new Date().getDate() + 1; });
    const transcurridos = $derived.by(() => {
        if (period === 'month') { const [y, m] = month.split('-').map(Number); return month < thisMonth() ? new Date(y, m, 0).getDate() : month === thisMonth() ? new Date().getDate() : 1; }
        if (period === 'week') return 7;
        return year < new Date().getFullYear() ? 365 : Math.max(1, Math.ceil((Date.now() - new Date(year, 0, 1)) / 864e5));
    });
    const porDiaMonto = $derived(total / Math.max(1, transcurridos));
    const usado = $derived(summary?.projectedExpenses ? Math.round(total * 100 / summary.projectedExpenses) : 0);
    const comparado = $derived.by(() => {
        const t = summary?.trend; if (period !== 'month' || !t || t.length < 2 || !t.at(-2).total) return null;
        const antes = t.at(-2).total, cambio = Math.round((total - antes) * 100 / antes), nombre = monthName(t.at(-2).month).split(' ')[0].toLowerCase();
        return cambio === 0 ? { texto: 'Igual que ' + nombre, mas: false } : { texto: Math.abs(cambio) + ' % ' + (cambio < 0 ? 'menos' : 'más') + ' que ' + nombre, mas: cambio > 0 };
    });
    const repartido = $derived.by(() => {
        const m = new Map();
        for (const r of rows || []) m.set(r.category_id, (m.get(r.category_id) || 0) + (r.amount || 0));
        return [...m].map(([id, t]) => { const c = catOf(id); return { id: id ?? 0, name: c?.name || 'Sin categoría', color: c?.color, total: t, pct: total ? Math.round(t * 100 / total) : 0 }; })
            .filter(c => c.total > 0).sort((a, b) => b.total - a.total);
    });
    const dona = $derived.by(() => {
        let acc = 0; if (!total) return 'var(--surface-3)';
        return 'conic-gradient(' + repartido.map(c => { const a = acc; acc += c.total * 100 / total; return `${c.color || '#8e8e93'} ${a}% ${acc}%`; }).join(',') + ')';
    });
    const porDia = $derived.by(() => { const m = new Map(); for (const r of rows || []) { if (!m.has(r.date)) m.set(r.date, []); m.get(r.date).push(r); } return [...m]; });
    const fecha = d => new Date(d + 'T12:00:00');
    const diaLargo = d => { const t = fecha(d).toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric', month: 'long' }); return d === today() ? 'Hoy, ' + t : t[0].toUpperCase() + t.slice(1); };
    const diaCorto = d => d === today() ? 'Hoy' : (t => t[0].toUpperCase() + t.slice(1))(fecha(d).toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric' }));
    const mesCorto = d => fecha(d).toLocaleDateString('es-PA', { month: 'short' }).replace('.', '').toUpperCase();
    const vence = d => { const n = Math.round((fecha(d) - fecha(today())) / 864e5); return n < 0 ? 'venció hace ' + -n + (n === -1 ? ' día' : ' días') : n === 0 ? 'vence hoy' : n === 1 ? 'vence mañana' : 'vence en ' + n + ' días'; };

    async function confirm(d) {
        if (d.amount == null) { editing = d; return; }
        try { await api(`/api/expenses/${d.id}`, { method: 'PATCH', body: { status: 'confirmed' } }); toast(`Confirmado: ${money(d.amount)} ${d.vendor || ''}`); changed(); } catch (e) { toast(e.message, true); }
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

<CabeceraFinanzas title="Gastos" resumen={tab==='fijos'?'Facturas y suscripciones':tab==='revisar'?'Recibos sin confirmar':`${periodLabel} · ${personName} · ${rows?.length ?? 0} movimientos`} {secciones}>
    {#snippet acciones()}
        <button class="btn primary" aria-expanded={menu} onclick={()=>menu=!menu}><Plus size={17}/>Agregar</button>
    {/snippet}
    {#snippet barra()}
        {#if tab==='resumen'||tab==='movimientos'}
            {#if period==='month'}<MonthPicker bind:value={ledger.month}/>{:else if period==='week'}<input class="flt date" type="date" bind:value={anchor} aria-label="Semana que contiene esta fecha"/>{:else}<input class="flt year" type="number" min="2000" max="2100" bind:value={year} aria-label="Año"/>{/if}
            <div class="seg periodo"><button class:on={period==='week'} onclick={()=>period='week'}>Semana</button><button class:on={period==='month'} onclick={()=>period='month'}>Mes</button><button class:on={period==='year'} onclick={()=>period='year'}>Año</button></div>
            <span class="sep"></span>
        {/if}
        <div class="pestanas" role="group" aria-label="Vistas de Gastos">
            {#each Object.entries(views) as [key,label]}
                <button class:chosen={tab===key} aria-pressed={tab===key} onclick={()=>switchTo(key)}>{#if key==='revisar'&&drafts.length}<i class="punto"></i>{/if}{label}{key==='revisar'&&drafts.length?' · '+drafts.length:''}</button>
            {/each}
        </div>
        {#if tab==='resumen'||tab==='movimientos'}
            <select class="flt persona" bind:value={person} onchange={e=>selectPerson(e.currentTarget.value)} aria-label="Persona">{#each people as p (p.id)}<option value={String(p.id)}>{p.name}</option>{/each}</select>
        {/if}
    {/snippet}
</CabeceraFinanzas>
{#snippet importButton()}
    <button class="btn" onclick={() => { menu = false; importing = true; }} disabled={!!busy}>
        <FileUp size={17} /> Importar estado de cuenta
    </button>
{/snippet}
{#if menu}
    <div class="panel addmenu">
        <button class="btn" onclick={()=>{adding=true;menu=false}}>Gasto</button>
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
                        <button class="btn sm primary" onclick={() => confirm(d)}>Confirmar</button>
                    </div>
                </li>
            {/each}
        </ul>
    </section>
{/if}

{:else if tab==='movimientos'}
    <section class="panel">
        <header class="mov-head">
            <h2 class="grow">Movimientos · {rows?.length||0}<small class="muted"> · {money(total)}</small></h2>
            <select class="flt" bind:value={category} aria-label="Categoría"><option value="">Todas las categorías</option>{#each cats as c (c.id)}<option value={String(c.id)}>{c.name}</option>{/each}</select>
            <input class="flt" type="search" placeholder="Buscar comercio o nota" bind:value={q} aria-label="Buscar comercio o nota" />
            {#if period==='month'}<a class="btn ghost sm" href="/api/export.csv?month={month}" download>Exportar CSV</a>{/if}
        </header>
        {#if rows && !rows.length}<p class="empty">Sin gastos {category || q ? 'con ese filtro' : 'en este período'}. Agrégalos con «Agregar», una foto o Gmail.</p>{/if}
        {#each porDia as [fecha, lista] (fecha)}
            <h3 class="dia-h"><span>{diaLargo(fecha)}</span><b class="num">{money(lista.reduce((a,r)=>a+(r.amount||0),0))}</b></h3>
            <ul class="list">{#each lista as r (r.id)}{@render movimiento(r)}{/each}</ul>
        {/each}
    </section>
{:else}
    <!-- Resumen: cuatro bloques de igual altura -->
    <div class="resumen">
        <section class="panel hero">
            <span class="eyebrow">{period==='month' ? 'Llevas gastado en ' + mesNombre : 'Gastado en el período'}</span>
            <strong class="grande num">{money(total)}</strong>
            {#if period==='month' && summary?.projectedExpenses}<span class="de">de {money(summary.projectedExpenses)} que esperabas gastar</span>{/if}
            {#if period==='month' && comparado}<span class="chip-cmp" class:mas={comparado.mas}>{comparado.texto}</span>{/if}
            {#if period==='month' && summary?.projectedExpenses}
                <span class="barra-uso" class:pasado={usado > 100}><i style:width={Math.min(100, usado) + '%'}></i></span>
                <span class="uso"><small>{usado} % usado</small><small>{quedan ? 'Quedan ' + quedan + (quedan === 1 ? ' día' : ' días') : 'Mes cerrado'}</small></span>
            {/if}
            <div class="mini">
                <span><small>Pagos fijos</small><b class="num">{money(fixedTotal)}</b></span>
                <span><small>Adicionales</small><b class="num">{money(extraTotal)}</b></span>
                <span><small>Por día</small><b class="num">{money(porDiaMonto)}</b></span>
            </div>
        </section>

        <section class="panel categorias">
            <header><h2 class="grow">En qué se fue</h2><small class="muted">{repartido.length} {repartido.length === 1 ? 'categoría' : 'categorías'}</small></header>
            {#if repartido.length}
                <div class="dona-area">
                    <div class="dona" style:background={dona}><div><small>Total {period==='month'?'del mes':'del período'}</small><b class="num">{money(total)}</b></div></div>
                    <ul class="leyenda">
                        {#each repartido.slice(0, detailed() ? 10 : 5) as c (c.id)}
                            <li><i style:background={c.color || '#8e8e93'}></i><span class="grow">{c.name}</span><small>{c.pct} %</small><b class="num">{money(c.total)}</b></li>
                        {/each}
                    </ul>
                </div>
            {:else}<p class="empty">Sin gastos en este período.</p>{/if}
        </section>

        <section class="panel fijos">
            <header><h2 class="grow">Próximos pagos fijos</h2>{#if period==='month' && summary?.scheduledRecurring}<b class="pendiente">{money(summary.scheduledRecurring)} pendientes</b>{/if}</header>
            {#if period==='month' && summary?.scheduledPayments?.length}
                <ul class="linea">
                    {#each (detailed()?summary.scheduledPayments:summary.scheduledPayments.slice(0,4)) as p (p.id+p.due)}
                        <li>
                            <span class="fecha"><b>{Number(p.due.slice(8))}</b><small>{mesCorto(p.due)}</small></span>
                            <span class="grow"><b>{p.name}</b><small class="muted">{p.person_name} · {vence(p.due)}</small></span>
                            <span class="monto"><b class="num">{money(p.amount)}</b><span class="chip-pend">Pendiente</span></span>
                        </li>
                    {/each}
                </ul>
            {:else}<p class="empty">{period==='month' ? 'No quedan pagos fijos por hacer este mes.' : 'Los pagos fijos se ven en la vista Mes.'}</p>{/if}
            <button class="enlace" onclick={()=>switchTo('fijos')}>Gestionar pagos fijos</button>
        </section>

        <section class="panel ultimos">
            <header><h2 class="grow">Últimos movimientos</h2>{#if rows?.length}<button class="enlace" onclick={()=>switchTo('movimientos')}>Ver los {rows.length}</button>{/if}</header>
            {#if rows && !rows.length}<p class="empty">Sin gastos en este período. Agrégalos con «Agregar», una foto o Gmail.</p>{/if}
            <ul class="list">
                {#each (rows||[]).slice(0, 6) as r (r.id)}
                    {@const c = catOf(r.category_id)}
                    <li>
                        <CategoryIcon name={c?.name || 'Otros'} color={c?.color || '#888'} />
                        <button class="grow txt" onclick={() => { editing = r; }}><b>{r.vendor || c?.name || 'Gasto'}</b><small class="muted">{c?.name || 'Otros'}{quien(r) ? ' · ' + quien(r) : ''}{r.recurring_id ? ' · pago fijo' : ''}</small></button>
                        <small class="muted cuando">{diaCorto(r.date)}</small>
                        <b class="num amt">{money(r.amount)}</b>
                    </li>
                {/each}
            </ul>
        </section>
    </div>
{/if}

<style>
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
    .resumen{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--gap);align-items:stretch}
    .resumen>.panel{min-width:0;gap:12px}
    .resumen header,.mov-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .resumen h2,.mov-head h2{margin:0;font-size:17px}
    .hero{border-color:color-mix(in srgb,var(--accent) 35%,var(--line));background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 13%,var(--surface)),var(--surface) 62%)}
    .eyebrow{font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--accent-ink)}
    .grande{font-size:clamp(34px,4vw,46px);line-height:1.05;letter-spacing:-.03em;font-weight:700}
    .de{color:var(--ink-2);font-size:14px;margin-top:-6px}
    .chip-cmp{justify-self:start;font-size:12px;font-weight:600;padding:4px 10px;border-radius:99px;background:color-mix(in srgb,var(--good) 15%,transparent);color:var(--good-ink)}
    .chip-cmp.mas{background:color-mix(in srgb,var(--warn) 15%,transparent);color:var(--warn-ink)}
    .barra-uso{display:block;height:8px;border-radius:99px;background:var(--surface-3);overflow:hidden;margin-top:4px}
    .barra-uso i{display:block;height:100%;border-radius:inherit;background:var(--brand-grad)}
    .barra-uso.pasado i{background:var(--crit)}
    .uso{display:flex;justify-content:space-between;gap:8px}.uso small{font-size:12.5px;color:var(--ink-3)}
    .mini{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:auto}
    .mini span{display:grid;gap:2px;padding:10px 12px;border-radius:12px;border:1px solid var(--line-2);background:color-mix(in srgb,var(--surface) 70%,transparent);min-width:0}
    .mini small{font-size:12px;color:var(--ink-3)}.mini b{font-size:16px}
    .dona-area{display:grid;grid-template-columns:minmax(150px,190px) minmax(0,1fr);gap:22px;align-items:center;flex:1}
    .dona{aspect-ratio:1;width:100%;border-radius:50%;display:grid;place-items:center}
    .dona>div{width:70%;aspect-ratio:1;border-radius:50%;background:var(--surface);display:grid;place-content:center;text-align:center;gap:2px}
    .dona small{font-size:11.5px;color:var(--ink-3)}.dona b{font-size:clamp(16px,1.6vw,21px)}
    .leyenda{list-style:none;margin:0;padding:0;display:grid;gap:10px;min-width:0}
    .leyenda li{display:flex;align-items:center;gap:10px;font-size:14px;min-width:0}
    .leyenda i{width:10px;height:10px;border-radius:3px;flex:none}
    .leyenda .grow{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .leyenda small{color:var(--ink-3);font-size:12.5px;min-width:38px;text-align:right}
    .leyenda b{min-width:74px;text-align:right}
    .pendiente{font-size:13px;color:var(--warn-ink)}
    .linea{list-style:none;margin:0;padding:0;display:grid}
    .linea li{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line);min-width:0}
    .linea li:first-child{border-top:0}
    .fecha{width:42px;height:46px;flex:none;display:grid;place-content:center;text-align:center;border-radius:12px;border:1px solid var(--line-2);background:var(--surface-2);line-height:1.05}
    .fecha b{font-size:17px}.fecha small{font-size:10.5px;font-weight:700;color:var(--warn-ink)}
    .linea .grow{display:grid;gap:2px;min-width:0}.linea .grow b{font-size:14.5px;overflow-wrap:anywhere}.linea .grow small{font-size:12.5px}
    .monto{display:grid;justify-items:end;gap:4px;flex:none}
    .chip-pend{font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:7px;background:color-mix(in srgb,var(--warn) 18%,transparent);color:var(--warn-ink)}
    .enlace{justify-self:start;align-self:flex-start;margin-top:auto;border:0;background:none;padding:0;color:var(--accent-ink);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}
    header .enlace{margin:0}
    .dia-h{display:flex;justify-content:space-between;gap:8px;margin:16px 0 4px;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-3)}
    .dia-h b{color:var(--ink-2);letter-spacing:0}
    .cuando{flex:none;min-width:84px}
    .drafts { margin-bottom: var(--gap); border-color: color-mix(in srgb, var(--warn) 35%, var(--line)); }
    .drafts .txt b { overflow-wrap: anywhere; }
    .txt { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; min-width:0; }
    .list li>.grow { display:flex; flex-direction:column; gap:4px; }
    .txt b { font-weight: 550; }
    .txt small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .amt { min-width: 80px; text-align: right; }
    @media(width < 1100px){ .resumen{grid-template-columns:minmax(0,1fr)} }
    @media(width < 820px){
        .enlace { min-height:44px; display:inline-flex; align-items:center; }
        .pestanas{display:grid;grid-template-columns:1fr 1fr;flex:1 1 100%}
        .pestanas button{min-height:44px;justify-content:center}
        .periodo{flex:1}
        .persona{flex:1 1 100%;min-width:0;width:100% !important}
        .dona-area{grid-template-columns:minmax(0,1fr);justify-items:center}
        .dona{width:min(62vw,220px)}
        .leyenda{width:100%}
        .cuando{display:none}
        .mov-head .flt{flex:1 1 100%;width:100% !important}
        .drafts .actions { flex-basis: 100%; justify-content:flex-end; }
        .drafts .actions .btn { min-height: 44px; }
        .list li{flex-wrap:wrap}.list li .grow{min-width:100px}
        .txt small { white-space:normal; overflow:visible; text-overflow:clip; line-height:1.35; }
    }
</style>
