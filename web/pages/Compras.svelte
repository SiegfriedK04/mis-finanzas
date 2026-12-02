<script>
    // Shopping lists: add what's needed (price optional), tick it off at the store, then "Pagué esto" turns the ticked
    // items into one expense and clears them.
    import { api, post, patch, del, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, today } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';

    let lists = $state(null), cats = $state([]), add = $state({}), paying = $state(null), newName = $state('');
    $effect(() => { ui.refresh; api('/api/lists').then(v => { lists = v; }).catch(e => toast(e.message, true)); });
    $effect(() => { api('/api/categories').then(v => { cats = v; }).catch(() => {}); });

    async function newList(e) {
        e.preventDefault();
        try { await post('/api/lists', { name: newName || 'Súper' }); newName = ''; changed(); } catch (err) { toast(err.message, true); }
    }
    async function addItem(e, l) {
        e.preventDefault();
        const a = add[l.id] || {};
        try { await post(`/api/lists/${l.id}/items`, { name: a.name, qty: a.qty, price: a.price === '' || a.price == null ? null : Number(a.price) }); add[l.id] = {}; changed(); e.currentTarget.querySelector('input')?.focus(); }
        catch (err) { toast(err.message, true); }
    }
    const tick = (it) => patch(`/api/items/${it.id}`, { done: !it.done }).then(changed).catch(e => toast(e.message, true));
    const removeItem = (it) => del(`/api/items/${it.id}`).then(changed).catch(e => toast(e.message, true));
    async function removeList(l) {
        if (!window.confirm(`¿Borrar la lista "${l.name}" y todo lo que tiene?`)) { return; }
        try { await del(`/api/lists/${l.id}`); changed(); } catch (e) { toast(e.message, true); }
    }
    async function rename(l) {
        const name = window.prompt('Nuevo nombre de la lista', l.name);
        if (name && name.trim()) { try { await patch(`/api/lists/${l.id}`, { name }); changed(); } catch (e) { toast(e.message, true); } }
    }
    function startPay(l) {
        const done = l.items.filter(i => i.done);
        paying = { list: l, vendor: '', amount: done.reduce((s, i) => s + (i.price || 0), 0).toFixed(2), date: today(), category_id: cats.find(c => c.name === 'Supermercado')?.id || '' };
    }
    async function pay(e) {
        e.preventDefault();
        try { await post(`/api/lists/${paying.list.id}/checkout`, { vendor: paying.vendor, amount: Number(paying.amount), date: paying.date, category_id: paying.category_id || null }); toast(`Gasto guardado: ${money(Number(paying.amount))}`); paying = null; changed(); }
        catch (err) { toast(err.message, true); }
    }
</script>

<Head title="Listas de compra" eyebrow={lists ? `${lists.length} listas · ${lists.reduce((s, l) => s + l.items.filter(i => !i.done).length, 0)} cosas por comprar` : ''}>
    <form class="row" onsubmit={newList}>
        <input class="nl" bind:value={newName} placeholder="Nombre de la lista" maxlength="60" />
        <button class="btn primary">+ Lista</button>
    </form>
</Head>

{#if lists && !lists.length}<section class="panel"><p class="empty">Crea tu primera lista (por ejemplo "Súper" o "Farmacia").</p></section>{/if}
<div class="grid">
    {#each lists || [] as l (l.id)}
        {@const pending = l.items.filter(i => !i.done)}
        {@const done = l.items.filter(i => i.done)}
        <section class="panel">
            <header>
                <h2 class="grow">{l.name}</h2>
                <span class="muted small">{pending.length} por comprar{pending.some(i => i.price) ? ` · ~${money(pending.reduce((s, i) => s + (i.price || 0), 0))}` : ''}</span>
                <button class="btn ghost sm" onclick={() => rename(l)}>Renombrar</button>
                <button class="btn ghost sm danger" onclick={() => removeList(l)}>Borrar</button>
            </header>
            <form class="additem" onsubmit={(e) => addItem(e, l)}>
                <input class="grow" placeholder="Qué hay que comprar" value={add[l.id]?.name || ''} oninput={(e) => { add[l.id] = { ...(add[l.id] || {}), name: e.currentTarget.value }; }} required maxlength="120" />
                <input class="qty" placeholder="Cant." value={add[l.id]?.qty || ''} oninput={(e) => { add[l.id] = { ...(add[l.id] || {}), qty: e.currentTarget.value }; }} maxlength="20" />
                <input class="price" type="number" step="0.01" placeholder="$" value={add[l.id]?.price ?? ''} oninput={(e) => { add[l.id] = { ...(add[l.id] || {}), price: e.currentTarget.value }; }} />
                <button class="btn">Agregar</button>
            </form>
            <ul class="list">
                {#each [...pending, ...done] as it (it.id)}
                    <li class:done={it.done}>
                        <input type="checkbox" checked={!!it.done} onchange={() => tick(it)} aria-label="Comprado: {it.name}" />
                        <span class="grow">{it.qty ? `${it.qty} · ` : ''}{it.name}</span>
                        {#if it.price != null}<span class="num muted">{money(it.price)}</span>{/if}
                        <button class="btn ghost sm" onclick={() => removeItem(it)} aria-label="Quitar {it.name}">✕</button>
                    </li>
                {:else}<li class="empty">Lista vacía.</li>{/each}
            </ul>
            {#if done.length}
                <footer class="row">
                    <span class="muted small grow">{done.length} marcados</span>
                    <button class="btn ghost sm" onclick={() => post(`/api/lists/${l.id}/clear`).then(changed)}>Quitar marcados</button>
                    <button class="btn primary sm" onclick={() => startPay(l)}>Pagué esto</button>
                </footer>
            {/if}
        </section>
    {/each}
</div>

{#if paying}
    <dialog open>
        <form onsubmit={pay} class="payf">
            <h2>Pagué la compra</h2>
            <p class="muted small">{paying.list.items.filter(i => i.done).map(i => i.name).join(', ')}</p>
            <div class="fields">
                <label class="field">Total pagado ($)<input type="number" step="0.01" bind:value={paying.amount} required /></label>
                <label class="field">Fecha<input type="date" bind:value={paying.date} max={today()} required /></label>
            </div>
            <label class="field">Dónde<input bind:value={paying.vendor} placeholder={paying.list.name} /></label>
            <label class="field">Categoría<select bind:value={paying.category_id}>{#each cats as c (c.id)}<option value={c.id}>{c.icon} {c.name}</option>{/each}</select></label>
            <div class="row"><span class="grow"></span><button type="button" class="btn ghost" onclick={() => { paying = null; }}>Cancelar</button><button class="btn primary">Guardar gasto</button></div>
        </form>
    </dialog>
{/if}

<style>
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: var(--gap); align-items: start; }
    .additem { display: flex; gap: 8px; }
    .qty { width: 80px !important; }
    .price { width: 90px !important; }
    .nl { width: 220px !important; }
    li.done span.grow { text-decoration: line-through; color: var(--ink-3); }
    dialog[open] { position: fixed; inset: 0; margin: auto; z-index: 40; box-shadow: 0 0 0 100vmax rgba(0,0,0,.5); }
    .payf { display: flex; flex-direction: column; gap: 12px; }
</style>
