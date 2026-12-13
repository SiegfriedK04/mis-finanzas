<script>
    import { api, post, patch, del, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, today } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import { Plus, Pencil, Copy, Trash, ExternalLink, Repeat2, ShoppingBag, Check, Link, RotateCcw, X } from '@lucide/svelte';

    let lists = $state(null), cats = $state([]), listForm = $state(null), itemForm = $state(null), duplicateForm = $state(null), deleteTarget = $state(null), paying = $state(null);
    const blankItem = listId => ({ listId, name: '', qty: '', price: '', url: '', note: '' });
    const load = () => api('/api/lists').then(v => { lists = v; }).catch(e => toast(e.message, true));
    $effect(() => { ui.refresh; load(); });
    $effect(() => { api('/api/categories').then(v => { cats = v; }).catch(() => {}); });

    async function saveList(e) {
        e.preventDefault();
        try {
            const body = { name: listForm.name, repeatable: listForm.repeatable };
            if (listForm.id) { await patch(`/api/lists/${listForm.id}`, body); toast('Lista actualizada'); }
            else { await post('/api/lists', body); toast('Lista creada'); }
            listForm = null; changed();
        } catch (err) { toast(err.message, true); }
    }
    async function saveItem(e) {
        e.preventDefault();
        try {
            const body = { ...itemForm, price: itemForm.price === '' ? null : Number(itemForm.price) };
            if (itemForm.id) { await patch(`/api/items/${itemForm.id}`, body); toast('Artículo actualizado'); }
            else { await post(`/api/lists/${itemForm.listId}/items`, body); toast('Artículo agregado'); }
            itemForm = null; changed();
        } catch (err) { toast(err.message, true); }
    }
    async function duplicate(e) {
        e.preventDefault();
        try { await post(`/api/lists/${duplicateForm.source.id}/duplicate`, { name: duplicateForm.name, repeatable: duplicateForm.repeatable }); duplicateForm = null; changed(); toast('Lista reutilizada: ya puedes ajustarla'); }
        catch (err) { toast(err.message, true); }
    }
    const tick = it => patch(`/api/items/${it.id}`, { done: !it.done }).then(changed).catch(e => toast(e.message, true));
    async function remove() {
        try {
            if (deleteTarget.kind === 'list') { await del(`/api/lists/${deleteTarget.value.id}`); toast('Lista eliminada'); }
            else { await del(`/api/items/${deleteTarget.value.id}`); toast('Artículo eliminado'); }
            deleteTarget = null; changed();
        } catch (e) { toast(e.message, true); }
    }
    function startPay(l) {
        const done = l.items.filter(i => i.done);
        paying = { list: l, vendor: l.name, amount: done.reduce((s, i) => s + (i.price || 0), 0).toFixed(2), date: today(), category_id: cats.find(c => c.name === 'Supermercado')?.id || '' };
    }
    async function pay(e) {
        e.preventDefault();
        try {
            await post(`/api/lists/${paying.list.id}/checkout`, { vendor: paying.vendor, amount: Number(paying.amount), date: paying.date, category_id: paying.category_id || null });
            toast(paying.list.repeatable ? `Gasto guardado. "${paying.list.name}" quedó lista para la próxima compra.` : `Gasto guardado: ${money(Number(paying.amount))}`);
            paying = null; changed();
        } catch (err) { toast(err.message, true); }
    }
</script>

<Head title="Listas de compra" eyebrow={lists ? `${lists.length} listas · ${lists.reduce((s, l) => s + l.items.filter(i => !i.done).length, 0)} artículos pendientes` : ''}>
    <button class="btn primary" onclick={() => { listForm = { name: '', repeatable: false }; }}><Plus size={17} />Nueva lista</button>
</Head>

{#if lists && !lists.length}
    <section class="panel empty-state"><ShoppingBag size={30} /><h2>Prepara tu primera compra</h2><p class="muted">Crea una lista normal o recurrente para compras mensuales como PriceSmart.</p><button class="btn primary" onclick={() => { listForm = { name: '', repeatable: true }; }}><Plus size={17} />Crear lista</button></section>
{/if}

<div class="grid">
    {#each lists || [] as l (l.id)}
        {@const pending = l.items.filter(i => !i.done)}
        {@const done = l.items.filter(i => i.done)}
        <section class="panel shopping-list">
            <header>
                <div class="grow title"><div class="row"><h2>{l.name}</h2>{#if l.repeatable}<span class="chip good"><Repeat2 size={13} />Recurrente</span>{/if}</div><span class="muted small">{pending.length} por comprar{pending.some(i => i.price) ? ` · estimado ${money(pending.reduce((s, i) => s + (i.price || 0), 0))}` : ''}</span></div>
                <div class="actions">
                    <button class="icon-action" onclick={() => { duplicateForm = { source: l, name: `${l.name} - nueva`, repeatable: !!l.repeatable }; }} title="Reutilizar lista" aria-label="Reutilizar {l.name}"><Copy size={16} /></button>
                    <button class="icon-action" onclick={() => { listForm = { id: l.id, name: l.name, repeatable: !!l.repeatable }; }} title="Editar lista" aria-label="Editar {l.name}"><Pencil size={16} /></button>
                    <button class="icon-action danger" onclick={() => { deleteTarget = { kind: 'list', value: l }; }} title="Eliminar lista" aria-label="Eliminar {l.name}"><Trash size={16} /></button>
                </div>
            </header>

            <button class="add-row" onclick={() => { itemForm = blankItem(l.id); }}><Plus size={17} /><span>Agregar artículo</span><small>cantidad, precio, enlace o nota</small></button>

            <ul class="items">
                {#each [...pending, ...done] as it (it.id)}
                    <li class:done={it.done}>
                        <button class="check" class:on={it.done} onclick={() => tick(it)} aria-label={it.done ? `Marcar pendiente ${it.name}` : `Marcar comprado ${it.name}`}>{#if it.done}<Check size={15} strokeWidth={2.5} />{/if}</button>
                        <div class="item-info grow">
                            <div class="item-title">
                                {#if it.url}<a href={it.url} target="_blank" rel="noopener noreferrer">{it.name}<ExternalLink size={13} /></a>{:else}<b>{it.name}</b>{/if}
                                {#if it.qty}<span class="chip">{it.qty}</span>{/if}
                            </div>
                            {#if it.note}<small class="muted">{it.note}</small>{/if}
                        </div>
                        {#if it.price != null}<span class="num price">{money(it.price)}</span>{/if}
                        <button class="icon-action" onclick={() => { itemForm = { ...it, listId: l.id, price: it.price ?? '', url: it.url || '', note: it.note || '', qty: it.qty || '' }; }} title="Editar artículo" aria-label="Editar {it.name}"><Pencil size={15} /></button>
                        <button class="icon-action danger" onclick={() => { deleteTarget = { kind: 'item', value: it }; }} title="Eliminar artículo" aria-label="Eliminar {it.name}"><X size={16} /></button>
                    </li>
                {:else}<li class="empty">Todavía no hay artículos.</li>{/each}
            </ul>

            {#if done.length}
                <footer class="row">
                    <span class="muted small grow">{done.length} comprado{done.length === 1 ? '' : 's'}</span>
                    <button class="btn ghost sm" onclick={() => post(`/api/lists/${l.id}/reset`).then(changed)}><RotateCcw size={14} />Desmarcar</button>
                    <button class="btn primary sm" onclick={() => startPay(l)}><ShoppingBag size={14} />Registrar compra</button>
                </footer>
            {/if}
        </section>
    {/each}
</div>

{#if listForm}
    <dialog open><form class="modal" onsubmit={saveList}><header class="row"><h2 class="grow">{listForm.id ? 'Editar lista' : 'Nueva lista'}</h2><button type="button" class="icon-action" onclick={() => { listForm = null; }} aria-label="Cerrar"><X size={18} /></button></header><label class="field">Nombre<input bind:value={listForm.name} required maxlength="60" placeholder="PriceSmart mensual, Farmacia…" /></label><label class="repeat"><input type="checkbox" bind:checked={listForm.repeatable} /><span><b>Lista recurrente</b><small>Después de registrar la compra, conserva los artículos y los desmarca para el próximo ciclo.</small></span></label><footer class="row"><span class="grow"></span><button type="button" class="btn ghost" onclick={() => { listForm = null; }}>Cancelar</button><button class="btn primary">Guardar</button></footer></form></dialog>
{/if}

{#if itemForm}
    <dialog open><form class="modal" onsubmit={saveItem}><header class="row"><h2 class="grow">{itemForm.id ? 'Editar artículo' : 'Agregar artículo'}</h2><button type="button" class="icon-action" onclick={() => { itemForm = null; }} aria-label="Cerrar"><X size={18} /></button></header><label class="field">Nombre<input bind:value={itemForm.name} required maxlength="120" placeholder="Detergente, papel toalla…" /></label><div class="fields"><label class="field">Cantidad o presentación<input bind:value={itemForm.qty} maxlength="20" placeholder="2 paquetes" /></label><label class="field">Precio estimado ($)<input type="number" min="0" step="0.01" bind:value={itemForm.price} /></label></div><label class="field">Enlace al producto (opcional)<div class="with-icon"><Link size={16} /><input type="url" bind:value={itemForm.url} maxlength="500" placeholder="https://…" /></div><small class="muted">El nombre abrirá esta referencia en una pestaña nueva.</small></label><label class="field">Nota o preferencia<textarea bind:value={itemForm.note} maxlength="300" rows="2" placeholder="Marca, tamaño, sabor o alternativa aceptable"></textarea></label><footer class="row"><span class="grow"></span><button type="button" class="btn ghost" onclick={() => { itemForm = null; }}>Cancelar</button><button class="btn primary">Guardar artículo</button></footer></form></dialog>
{/if}

{#if duplicateForm}
    <dialog open><form class="modal" onsubmit={duplicate}><header class="row"><h2 class="grow">Reutilizar lista</h2><button type="button" class="icon-action" onclick={() => { duplicateForm = null; }} aria-label="Cerrar"><X size={18} /></button></header><p class="muted">Se copiarán todos los artículos de <b>{duplicateForm.source.name}</b> sin marcar. Después podrás quitar o cambiar lo que no necesites esta vez.</p><label class="field">Nombre de la nueva lista<input bind:value={duplicateForm.name} required maxlength="60" /></label><label class="repeat"><input type="checkbox" bind:checked={duplicateForm.repeatable} /><span><b>Mantener como recurrente</b><small>Los artículos también se conservarán después de futuras compras.</small></span></label><footer class="row"><span class="grow"></span><button type="button" class="btn ghost" onclick={() => { duplicateForm = null; }}>Cancelar</button><button class="btn primary"><Copy size={16} />Crear copia</button></footer></form></dialog>
{/if}

{#if deleteTarget}
    <dialog open><div class="modal"><header><h2>Eliminar {deleteTarget.kind === 'list' ? 'lista' : 'artículo'}</h2></header><p>¿Seguro que quieres eliminar <b>{deleteTarget.value.name}</b>?{deleteTarget.kind === 'list' ? ' También se eliminarán sus artículos.' : ''}</p><footer class="row"><span class="grow"></span><button class="btn ghost" onclick={() => { deleteTarget = null; }}>Cancelar</button><button class="btn danger" onclick={remove}><Trash size={16} />Eliminar</button></footer></div></dialog>
{/if}

{#if paying}
    <dialog open><form onsubmit={pay} class="modal"><header class="row"><h2 class="grow">Registrar compra</h2><button type="button" class="icon-action" onclick={() => { paying = null; }} aria-label="Cerrar"><X size={18} /></button></header><p class="muted small">{paying.list.items.filter(i => i.done).map(i => i.name).join(', ')}</p>{#if paying.list.repeatable}<div class="repeat-note"><Repeat2 size={17} /><span>Al guardar, los artículos quedarán disponibles y desmarcados para la siguiente compra.</span></div>{/if}<div class="fields"><label class="field">Total pagado ($)<input type="number" min="0.01" step="0.01" bind:value={paying.amount} required /></label><label class="field">Fecha<input type="date" bind:value={paying.date} max={today()} required /></label></div><label class="field">Comercio<input bind:value={paying.vendor} placeholder={paying.list.name} /></label><label class="field">Categoría<select bind:value={paying.category_id}>{#each cats as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></label><footer class="row"><span class="grow"></span><button type="button" class="btn ghost" onclick={() => { paying = null; }}>Cancelar</button><button class="btn primary">Guardar gasto</button></footer></form></dialog>
{/if}

<style>
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,470px),1fr)); gap:var(--gap); align-items:start; }
    .shopping-list { padding:0; overflow:hidden; gap:0; }.shopping-list>header { padding:18px 20px 14px; }.title { display:flex; flex-direction:column; gap:3px; }.title h2 { font-size:18px; }.actions { display:flex; gap:3px; }
    .icon-action { width:32px; height:32px; padding:0; display:grid; place-items:center; border:1px solid transparent; border-radius:9px; background:transparent; color:var(--ink-3); cursor:pointer; flex:none; }.icon-action:hover { color:var(--ink); background:var(--surface-3); border-color:var(--line); }.icon-action.danger:hover { color:var(--crit-ink); }
    .add-row { margin:0 20px 12px; border:1px dashed var(--line-3); border-radius:12px; padding:10px 12px; display:flex; align-items:center; gap:8px; background:transparent; color:var(--accent-ink); cursor:pointer; text-align:left; }.add-row:hover { background:var(--accent-soft); border-color:var(--accent); }.add-row small { margin-left:auto; color:var(--ink-3); }
    .items { list-style:none; margin:0; padding:0 20px; }.items li { min-height:58px; display:flex; align-items:center; gap:9px; border-top:1px solid var(--line); }.items li.empty { color:var(--ink-3); padding:15px 0; }
    .check { width:22px; height:22px; display:grid; place-items:center; border-radius:7px; border:1px solid var(--line-3); background:var(--surface-2); color:white; cursor:pointer; flex:none; }.check.on { background:var(--accent); border-color:var(--accent); }
    .item-info { display:flex; flex-direction:column; gap:2px; min-width:0; }.item-title { display:flex; align-items:center; gap:7px; min-width:0; }.item-title a { display:inline-flex; align-items:center; gap:5px; color:var(--ink); text-decoration:none; font-weight:550; min-width:0; }.item-title a:hover { color:var(--accent-ink); text-decoration:underline; }.item-title b { font-weight:550; }.price { color:var(--ink-2); white-space:nowrap; }
    li.done .item-info { opacity:.62; } li.done .item-title a, li.done .item-title b { text-decoration:line-through; }
    .shopping-list>footer { padding:13px 20px 16px; border-top:1px solid var(--line); background:var(--surface-2); }
    .empty-state { align-items:flex-start; max-width:560px; }.empty-state h2,.empty-state p { margin:0; }
    dialog[open] { position:fixed; inset:0; margin:auto; z-index:40; box-shadow:0 0 0 100vmax rgba(0,0,0,.52); max-height:92vh; overflow:auto; }.modal { display:flex; flex-direction:column; gap:14px; }.modal p { margin:0; }.modal footer { margin-top:3px; }
    .repeat { display:flex; align-items:flex-start; gap:10px; padding:12px; border:1px solid var(--line); background:var(--surface-2); border-radius:13px; cursor:pointer; }.repeat span { display:flex; flex-direction:column; gap:2px; }.repeat small { color:var(--ink-3); }
    .with-icon { position:relative; }.with-icon :global(svg) { position:absolute; left:11px; top:12px; color:var(--ink-3); }.with-icon input { padding-left:35px !important; }
    .repeat-note { display:flex; align-items:center; gap:9px; padding:10px 12px; border-radius:12px; background:color-mix(in srgb,var(--good) 12%,transparent); color:var(--good-ink); font-size:13px; }
    @media(max-width:620px){.add-row small{display:none}.items{padding:0 14px}.shopping-list>header{padding:15px 14px}.shopping-list>footer{padding:12px 14px}.price{display:none}}
    /* teléfono: nada cortado y botones de al menos 40 px para el dedo (informe de npm run capturas) */
    @media(max-width:600px){ .icon-action { width:40px; height:40px; } .check { width:40px; height:40px; border-radius:11px; } }
</style>
