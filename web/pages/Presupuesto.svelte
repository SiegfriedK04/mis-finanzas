<script>
    // Each category's monthly budget (the default for every month) and, when one month is different, that month's own
    // amount. New categories and archiving old ones also live here.
    import { api, post, del, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, thisMonth, monthName } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import MonthPicker from '../components/MonthPicker.svelte';
    import CategoryIcon from '../components/CategoryIcon.svelte';

    let month = $state(thisMonth()), s = $state(null), edits = $state({}), newCat = $state({ name: '', color: '#5b8cff', budget: '' });
    $effect(() => { ui.refresh; api(`/api/summary?month=${month}`).then(v => { s = v; edits = {}; }).catch(e => toast(e.message, true)); });
    const pct = (a, b) => b ? Math.min(100, Math.round(a / b * 100)) : 0;
    const tone = (a, b) => !b ? '' : a > b ? 'crit' : a > b * 0.8 ? 'warn' : '';

    async function saveBudget(c, onlyThisMonth) {
        const v = edits[c.id];
        try { await post('/api/budget', { category_id: c.id, amount: v === '' ? null : Number(v), month: onlyThisMonth ? month : null }); toast(onlyThisMonth ? `Presupuesto de ${monthName(month)} guardado` : 'Presupuesto guardado para todos los meses'); changed(); }
        catch (e) { toast(e.message, true); }
    }
    async function addCategory(e) {
        e.preventDefault();
        try { await post('/api/categories', { name: newCat.name, icon: 'tag', color: newCat.color, budget: newCat.budget === '' ? null : Number(newCat.budget) }); newCat = { name: '', color: '#5b8cff', budget: '' }; changed(); }
        catch (err) { toast(err.message, true); }
    }
    async function archive(c) {
        if (!window.confirm(`¿Quitar "${c.name}"? Sus gastos anteriores se quedan con esa categoría.`)) { return; }
        try { await del(`/api/categories/${c.id}`); changed(); } catch (e) { toast(e.message, true); }
    }
</script>

<Head title="Presupuesto" eyebrow={s ? `${monthName(month)} · ${money(s.total)} de ${money(s.budget)} presupuestado` : ''}>
    <MonthPicker bind:value={month} />
</Head>

{#if s}
    <section class="panel">
        <header><h2 class="grow">Por categoría</h2><span class="muted small">Escribe el monto y elige si vale para todos los meses o solo para {monthName(month)}.</span></header>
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
                        <button class="btn sm ghost" title="Quitar categoría" onclick={() => archive(c)}>Quitar</button>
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

<style>
    .info { display: flex; flex-direction: column; gap: 6px; }
    .info b { font-weight: 500; }
    .amt { width: 130px !important; }
    .color { width:42px; height:42px; padding:5px; border:1px solid var(--line-2); border-radius:12px; background:var(--surface-2); flex:none; }
    .color input { width:100%; height:100%; padding:0; border:0; background:transparent; cursor:pointer; }
    .newcat { margin-top: var(--gap); }
    .bud { flex-wrap: wrap; }
</style>
