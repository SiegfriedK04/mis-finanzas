<script>
    // Every expense of a month (filter by category, search), the drafts from Gmail / photos to confirm first, and the
    // ways in: "+ Gasto" by hand, "Foto de recibo", "Revisar Gmail".
    import { api, post, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName, day, SOURCE, photoData } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import ExpenseForm from '../components/ExpenseForm.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';

    let month = $state(thisMonth()), category = $state(''), q = $state('');
    let rows = $state(null), drafts = $state([]), cats = $state([]), projects = $state([]), people = $state([]), person = $state(''), editing = $state(null), adding = $state(false), busy = $state(''), photoInput;
    $effect(() => {
        ui.refresh;
        const params = new URLSearchParams({ month, ...(category ? { category } : {}), ...(person ? { person } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
        api(`/api/expenses?${params}`).then(v => { rows = v; }).catch(e => toast(e.message, true));
        api('/api/drafts').then(v => { drafts = v; }).catch(() => {});
    });
    $effect(() => { ui.refresh; api('/api/categories').then(v => { cats = v; }).catch(() => {}); api('/api/projects').then(v => { projects = v; }).catch(() => {}); api('/api/people').then(v => { people = v; if (!person) { person = String(v.find(p => p.scope === 'household')?.id || ''); } }).catch(() => {}); });
    const catOf = (id) => cats.find(c => c.id === id);
    const projectOf = (id) => projects.find(p => p.id === id);
    const total = $derived((rows || []).reduce((a, r) => a + (r.amount || 0), 0));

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
        try { const p = await photoData(file); const d = await post('/api/expenses/photo', p); toast('Leído: revísalo y confirma'); changed(); editing = d; }
        catch (err) { toast(err.message, true); }
        busy = '';
    }
    async function syncNow() {
        busy = 'gmail';
        try { const r = await post('/api/gmail/sync'); toast(r ? `Gmail: ${r.read} correos revisados, ${r.added} nuevos` : 'Ya se estaba revisando'); changed(); } catch (e) { toast(e.message, true); }
        busy = '';
    }
</script>

<Head title="Gastos" eyebrow={rows ? `${monthName(month)} · ${rows.length} gastos · ${money(total)}` : ''}>
    <button class="btn" onclick={syncNow} disabled={!!busy}>{busy === 'gmail' ? 'Revisando Gmail…' : 'Revisar Gmail'}</button>
    <button class="btn" onclick={() => photoInput.click()} disabled={!!busy}>{busy === 'photo' ? 'Leyendo la foto…' : 'Foto de recibo'}</button>
    <input type="file" accept="image/*" hidden bind:this={photoInput} onchange={photo} />
    <button class="btn primary" onclick={() => { adding = true; }}>+ Gasto</button>
</Head>
{#if adding}<ExpenseForm categories={cats} {projects} {people} onclose={() => { adding = false; }} />{/if}
{#if editing}<ExpenseForm expense={editing} categories={cats} {projects} {people} onclose={() => { editing = null; }} />{/if}

{#if drafts.length}
    <section class="panel drafts">
        <header><h2 class="grow">Por revisar ({drafts.length})</h2><span class="muted small">Llegaron de Gmail o de una foto. Solo cuentan cuando los confirmas.</span></header>
        <ul class="list">
            {#each drafts as d (d.id)}
                {@const c = catOf(d.category_id)}
                <li>
                    <CategoryIcon name={c?.name || 'Otros'} color={c?.color || '#888'} />
                    <button class="grow txt" onclick={() => { editing = d; }}>
                        <b>{d.vendor || 'Sin nombre'}</b>
                        <small class="muted">{day(d.date)} · {SOURCE[d.source]} · {d.data?.summary || d.data?.subject || ''}</small>
                        {#if d.note?.startsWith('Sin leer')}<small class="warnline">{d.note}</small>{/if}
                        {#if d.duplicate}<small class="warnline">¿Repetido? Ya hay {money(d.duplicate.amount)} en {d.duplicate.vendor} el {day(d.duplicate.date)}</small>{/if}
                    </button>
                    <b class="num">{money(d.amount)}</b>
                    {#if d.data?.raw}<button class="btn sm" disabled={!!busy} onclick={() => reread(d)}>{busy === `r${d.id}` ? 'Leyendo…' : 'Leer con IA'}</button>{/if}
                    <button class="btn sm" onclick={() => { editing = d; }}>Revisar</button>
                    <button class="btn sm primary" onclick={() => confirm(d)}>Confirmar</button>
                </li>
            {/each}
        </ul>
    </section>
{/if}

<section class="panel">
    <header>
        <MonthPicker bind:value={month} />
        <span class="grow"></span>
        <select class="flt" bind:value={person} aria-label="Persona">{#each people as p (p.id)}<option value={String(p.id)}>{p.name}</option>{/each}</select>
        <select class="flt" bind:value={category} aria-label="Categoría"><option value="">Todas las categorías</option>{#each cats as c (c.id)}<option value={String(c.id)}>{c.name}</option>{/each}</select>
        <input class="flt" type="search" placeholder="Buscar comercio o nota" bind:value={q} />
        <a class="btn ghost sm" href="/api/export.csv?month={month}" download>Exportar CSV</a>
    </header>
    {#if rows && !rows.length}<p class="empty">Sin gastos {category || q ? 'con ese filtro' : 'este mes'}. Agrégalos con "+ Gasto", una foto o Gmail.</p>{/if}
    <ul class="list">
        {#each rows || [] as r (r.id)}
            {@const c = catOf(r.category_id)}
            <li>
                <CategoryIcon name={c?.name || 'Otros'} color={c?.color || '#888'} />
                <button class="grow txt" onclick={() => { editing = r; }}>
                    <b>{r.vendor || c?.name || 'Gasto'}</b>
                    <small class="muted">{day(r.date)} · {c?.name || 'Otros'}{r.project_id ? ` · ${projectOf(r.project_id)?.name || 'Proyecto'}` : ''}{r.method ? ` · ${r.method}` : ''}{r.note ? ` · ${r.note}` : ''}</small>
                </button>
                {#if r.source !== 'manual'}<span class="chip">{SOURCE[r.source] || r.source}</span>{/if}
                <b class="num amt">{money(r.amount)}</b>
            </li>
        {/each}
    </ul>
</section>

<style>
    .drafts { margin-bottom: var(--gap); border-color: color-mix(in srgb, var(--warn) 35%, var(--line)); }
    .txt { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; }
    .txt b { font-weight: 500; }
    .txt small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .amt { min-width: 90px; text-align: right; }
    .flt { width: auto !important; min-width: 180px; }
</style>
