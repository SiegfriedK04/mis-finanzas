<script>
    // Compras: en la computadora, las listas a la izquierda, la abierta al centro y el pago a la derecha.
    // En el teléfono, las listas como tarjetas, la abierta debajo y una barra fija para pagar.
    import { untrack } from 'svelte';
    import { api, post, patch, del, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, today } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import Modal from '../components/Modal.svelte';
    import ConfirmDialog from '../components/ConfirmDialog.svelte';
    import { Plus, Pencil, Copy, Trash, Repeat2, ShoppingBag, ShoppingCart, Check, Link, RotateCcw, ReceiptText, Ellipsis, Sparkles } from '@lucide/svelte';
    import { SECCIONES, ETIQUETA_SECCION, leerLineas } from '../lib/compras.js';

    let busy = $state(false);
    let lists = $state(null), cats = $state([]), listForm = $state(null), itemForm = $state(null), duplicateForm = $state(null), deleteTarget = $state(null), desmarcando = $state(false), paying = $state(null);
    let elegida = $state(null), rapido = $state({ name: '', qty: '', price: '' }), pago = $state(null);
    const blankItem = listId => ({ listId, name: '', qty: '', price: '', url: '', note: '', section: '' });
    let sugs = $state([]), toca = $state([]), supermercado = $state(null);
    const load = () => api('/api/lists').then(v => { lists = v; }).catch(e => toast(e.message, true));
    $effect(() => { ui.refresh; load(); });
    $effect(() => { api('/api/categories').then(v => { cats = v; }).catch(() => {}); });
    const abierta = $derived(lists?.find(l => l.id === elegida) || lists?.[0] || null);
    const suma = items => items.reduce((s, i) => s + (Number(i.price) || 0), 0);
    const carrito = $derived(abierta ? abierta.items.filter(i => i.done) : []);
    const porComprar = $derived(abierta ? abierta.items.filter(i => !i.done) : []);
    const enCarrito = $derived(suma(carrito));
    const estimado = $derived(abierta ? suma(abierta.items) : 0);
    // el formulario de pago de la computadora sigue a la lista abierta y a lo que hay en el carrito
    // Solo se rehace al cambiar de lista o de total: una recarga en vivo no borra lo que se esté escribiendo.
    const clavePago = $derived(abierta ? abierta.id + '|' + enCarrito.toFixed(2) : '');
    $effect(() => {
        clavePago;
        untrack(() => {
            if (!abierta) { pago = null; return; }
            pago = { vendor: abierta.name, amount: enCarrito.toFixed(2), date: today(), category_id: cats.find(c => c.name === 'Supermercado')?.id || '' };
        });
    });
    // la categoría de Supermercado llega después: se completa sin pisar lo escrito
    $effect(() => { const id = cats.find(c => c.name === 'Supermercado')?.id; untrack(() => { if (pago && id && !pago.category_id) pago.category_id = id; }); });
    const editar = it => { itemForm = { ...it, listId: abierta.id, price: it.price ?? '', url: it.url || '', note: it.note || '', qty: it.qty || '', section: it.section || 'otros' }; };
    // pendientes agrupados por pasillo, en el orden del supermercado
    const pasillos = $derived(SECCIONES.map(([id, nombre]) => [id, nombre, porComprar.filter(i => (ETIQUETA_SECCION[i.section] ? i.section : 'otros') === id)]).filter(g => g[2].length));
    // presupuesto de Supermercado del mes, para avisar antes de pagar
    $effect(() => { ui.refresh; api('/api/summary').then(v => { supermercado = v?.categories?.find(c => c.name === 'Supermercado') || null; }).catch(() => {}); });
    // «te toca comprar»
    $effect(() => {
        ui.refresh;
        const id = abierta?.id;
        if (!id) { toca = []; return; }
        api(`/api/lists/${id}/toca`).then(v => { if (abierta?.id === id) toca = Array.isArray(v) ? v : []; }).catch(() => { toca = []; });
    });
    // sugerencias mientras escribes (espera 250 ms, mínimo 2 letras)
    $effect(() => {
        const q = rapido.name.trim(), id = abierta?.id;
        if (!id || q.length < 2 || q.includes('\n')) { sugs = []; return; }
        const t = setTimeout(() => {
            api(`/api/lists/sugerencias?q=${encodeURIComponent(q)}&list=${id}`).then(v => { if (rapido.name.trim() === q) sugs = Array.isArray(v) ? v.slice(0, 6) : []; }).catch(() => { sugs = []; });
        }, 250);
        return () => clearTimeout(t);
    });
    // aviso antes de pagar: estimado y lo que queda del presupuesto
    const aviso = (monto, categoryId) => {
        const sm = supermercado, n = Number(monto);
        if (!sm || !(sm.budget > 0) || !(n > 0)) return null;
        const cat = cats.find(c => c.id === categoryId);
        if (cat && cat.name !== 'Supermercado') return null;
        const quedan = sm.budget - (sm.spent || 0) - n;
        return { n, quedan };
    };
    const cantidad = q => /^\d+([.,]\d+)?$/.test(String(q || '').trim()) ? '×' + q : q;

    async function saveList(e) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try {
            const body = { name: listForm.name, repeatable: listForm.repeatable };
            if (listForm.id) { await patch(`/api/lists/${listForm.id}`, body); toast('Lista actualizada'); }
            else { const nueva = await post('/api/lists', body); if (nueva?.id) elegida = nueva.id; toast('Lista creada'); }
            listForm = null; changed();
        } catch (err) { toast(err.message, true); } finally { busy = false; }
    }
    async function saveItem(e) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try {
            const body = { ...itemForm, price: itemForm.price === '' ? null : Number(itemForm.price) };
            if (!body.section) delete body.section;
            if (itemForm.id) { await patch(`/api/items/${itemForm.id}`, body); toast('Artículo actualizado'); }
            else { await post(`/api/lists/${itemForm.listId}/items`, body); toast('Artículo agregado'); }
            itemForm = null; changed();
        } catch (err) { toast(err.message, true); } finally { busy = false; }
    }
    // agregar en una sola fila: «2 leche 3.50», «leche x2», «3 kg arroz»; varias líneas se agregan juntas
    async function agregarTexto(texto, extra = {}) {
        if (!abierta || busy) return;
        const filas = leerLineas(texto);
        if (!filas.length) return;
        busy = true;
        try {
            const mk = (f, i) => ({ name: f.name, qty: (filas.length === 1 && extra.qty) || f.qty, price: filas.length === 1 && extra.price !== '' && extra.price != null ? Number(extra.price) : f.price });
            if (filas.length === 1) await post(`/api/lists/${abierta.id}/items`, { ...mk(filas[0]), url: '', note: '' });
            else await post(`/api/lists/${abierta.id}/items`, { items: filas.slice(0, 60).map(mk) });
            rapido = { name: '', qty: '', price: '' }; sugs = []; changed();
            if (filas.length > 1) toast(`${Math.min(filas.length, 60)} artículos agregados`);
        } catch (err) { toast(err.message, true); } finally { busy = false; }
    }
    const agregarRapido = e => { e.preventDefault(); return agregarTexto(rapido.name, rapido); };
    const pegar = e => {
        const t = e.clipboardData?.getData('text') || '';
        if (/\r?\n/.test(t.trim())) { e.preventDefault(); agregarTexto(t); }
    };
    async function agregarSug(s) {
        if (!abierta || busy) return;
        busy = true;
        try {
            await post(`/api/lists/${abierta.id}/items`, { name: s.name, qty: s.qty || '', price: s.price ?? null, section: s.section, url: '', note: '' });
            rapido = { name: '', qty: '', price: '' }; sugs = []; changed();
        } catch (err) { toast(err.message, true); } finally { busy = false; }
    }
    async function duplicate(e) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try { await post(`/api/lists/${duplicateForm.source.id}/duplicate`, { name: duplicateForm.name, repeatable: duplicateForm.repeatable }); duplicateForm = null; changed(); toast('Lista reutilizada: ya puedes ajustarla'); }
        catch (err) { toast(err.message, true); } finally { busy = false; }
    }
    // marcar cambia al instante y se revierte si el servidor falla
    async function tick(it) {
        const antes = !!it.done;
        it.done = !antes;
        try { await patch(`/api/items/${it.id}`, { done: !antes }); changed(); }
        catch (e) { it.done = antes; toast(e.message, true); }
    }
    async function remove() {
        if (busy) return;
        busy = true;
        try {
            if (deleteTarget.kind === 'list') { await del(`/api/lists/${deleteTarget.value.id}`); if (elegida === deleteTarget.value.id) elegida = null; toast('Lista eliminada'); }
            else { await del(`/api/items/${deleteTarget.value.id}`); toast('Artículo eliminado'); }
            deleteTarget = null; changed();
        } catch (e) { toast(e.message, true); } finally { busy = false; }
    }
    function startPay(l) {
        const done = l.items.filter(i => i.done);
        paying = { list: l, vendor: l.name, amount: suma(done).toFixed(2), date: today(), category_id: cats.find(c => c.name === 'Supermercado')?.id || '' };
    }
    async function checkout(list, datos) {
        await post(`/api/lists/${list.id}/checkout`, { vendor: datos.vendor, amount: Number(datos.amount), date: datos.date, category_id: datos.category_id || null });
        toast(list.repeatable ? `Gasto guardado. "${list.name}" quedó lista para la próxima compra.` : `Gasto guardado: ${money(Number(datos.amount))}`);
        changed();
    }
    async function pay(e) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try { await checkout(paying.list, paying); paying = null; } catch (err) { toast(err.message, true); } finally { busy = false; }
    }
    async function payInline(e) {
        e.preventDefault();
        if (busy) return;
        if (!carrito.length) return toast('Marca primero lo que ya está en el carrito.', true);
        busy = true;
        try { await checkout(abierta, pago); } catch (err) { toast(err.message, true); } finally { busy = false; }
    }
</script>

<Head title="Compras" eyebrow={lists ? `${lists.length} ${lists.length === 1 ? 'lista' : 'listas'} · ${lists.reduce((s, l) => s + l.items.filter(i => !i.done).length, 0)} artículos por comprar` : ''}>
    <button class="btn primary" onclick={() => { listForm = { name: '', repeatable: false }; }}><Plus size={17} />Nueva lista</button>
</Head>

{#snippet fila(it)}
    <li class:done={it.done}>
        <!-- tocar la fila marca o desmarca; editar va en «…» -->
        <button class="tocar grow" onclick={() => tick(it)} aria-pressed={!!it.done} aria-label={it.done ? `Sacar del carrito ${it.name}` : `Poner en el carrito ${it.name}`}>
            <span class="check" class:on={it.done}><span>{#if it.done}<Check size={16} strokeWidth={2.6} />{/if}</span></span>
            <span class="item-info"><b>{it.name}</b>{#if it.note}<small class="muted">{it.note}</small>{/if}</span>
            {#if it.qty}<small class="qty">{cantidad(it.qty)}</small>{/if}
            {#if it.price != null}<span class="num price">{money(it.price)}</span>{/if}
        </button>
        {#if it.url}<a class="enlace" href={it.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir el enlace de {it.name}" title="Abrir el enlace"><Link size={15} /></a>{/if}
        <button class="icon-action" onclick={() => editar(it)} title="Editar o eliminar" aria-label="Más opciones de {it.name}"><Ellipsis size={18} /></button>
    </li>
{/snippet}

{#snippet avisoPago(monto, categoryId)}
    {@const a = aviso(monto, categoryId)}
    {#if a}<p class="aviso-pago" class:pasa={a.quedan < 0}>Estimado {money(a.n)} · {a.quedan < 0 ? 'te pasas ' + money(-a.quedan) + ' de' : 'te quedan ' + money(a.quedan) + ' de'} Supermercado este mes</p>{/if}
{/snippet}

{#if lists && !lists.length}
    <section class="panel empty-state"><ShoppingBag size={30} /><h2>Prepara tu primera compra</h2><p class="muted">Crea una lista normal o recurrente para compras mensuales como PriceSmart.</p><button class="btn primary" onclick={() => { listForm = { name: '', repeatable: true }; }}><Plus size={17} />Crear lista</button></section>
{:else if abierta}
<div class="compras">
    <nav class="listas" aria-label="Tus listas">
        {#each lists as l (l.id)}
            {@const hechos = l.items.filter(i => i.done).length}
            <button class="tarjeta" class:on={l.id === abierta.id} aria-pressed={l.id === abierta.id} onclick={() => elegida = l.id}>
                <span class="cabeza"><span class="ico"><ShoppingCart size={17} /></span><b class="grow">{l.name}</b>{#if l.repeatable}<span class="chip-repite">Se repite</span>{/if}</span>
                <span class="barra"><i style:width={(l.items.length ? hechos * 100 / l.items.length : 0) + '%'}></i></span>
                <span class="pie"><small>{hechos} de {l.items.length} en el carrito</small><small>{money(suma(l.items))} estimado</small></span>
            </button>
        {/each}
        <button class="tarjeta nueva" onclick={() => { listForm = { name: '', repeatable: false }; }}><Plus size={16} />Nueva lista</button>
    </nav>

    <section class="panel abierta">
        <header>
            <div class="grow titulo"><h2>{abierta.name}</h2><small class="muted">{abierta.repeatable ? 'Se repite: queda lista para la próxima compra' : 'Lista de una vez'} · {abierta.items.length} {abierta.items.length === 1 ? 'artículo' : 'artículos'}</small></div>
            <div class="acciones">
                <button class="btn ghost texto" onclick={() => { duplicateForm = { source: abierta, name: `${abierta.name} - nueva`, repeatable: !!abierta.repeatable }; }} title="Reutilizar lista"><Copy size={15} /><span>Reutilizar</span></button>
                <button class="btn ghost texto" onclick={() => { listForm = { id: abierta.id, name: abierta.name, repeatable: !!abierta.repeatable }; }} title="Editar lista"><Pencil size={15} /><span>Editar</span></button>
                <button class="btn ghost redondo" onclick={() => { deleteTarget = { kind: 'list', value: abierta }; }} title="Eliminar lista" aria-label="Eliminar {abierta.name}"><Trash size={15} /></button>
            </div>
        </header>
        <form class="rapido" onsubmit={agregarRapido}>
            <input class="nombre" bind:value={rapido.name} onpaste={pegar} maxlength="400" autocomplete="off" placeholder="Agregar: 2 leche 3.50, arroz x2…" aria-label="Artículo, con cantidad y precio si quieres" />
            <input class="cant" bind:value={rapido.qty} maxlength="20" placeholder="Cant." aria-label="Cantidad" />
            <input class="precio" type="number" min="0" step="0.01" bind:value={rapido.price} placeholder="Precio" aria-label="Precio estimado" />
            <button class="btn primary" disabled={!rapido.name.trim()} aria-label="Agregar artículo"><Plus size={17} /><span>Agregar</span></button>
        </form>
        {#if sugs.length}
            <ul class="sugs" aria-label="Compras anteriores">
                {#each sugs as sg (sg.name)}
                    <li><button type="button" disabled={busy} onclick={() => agregarSug(sg)}><b>{sg.name}</b><small class="muted">{ETIQUETA_SECCION[sg.section] || ''}{sg.qty ? ' · ' + sg.qty : ''}</small>{#if sg.price != null}<span class="num">{money(sg.price)}</span>{/if}<Plus size={15} /></button></li>
                {/each}
            </ul>
        {/if}
        {#if toca.length}
            <div class="toca"><span class="toca-t"><Sparkles size={14} />Te toca</span>
                {#each toca as t (t.name)}<button type="button" class="chip-toca" disabled={busy} onclick={() => agregarSug(t)} title="Agregar a la lista"><b>{t.name}</b><small>cada {t.cada} {t.cada === 1 ? 'día' : 'días'}</small><Plus size={14} /></button>{/each}
            </div>
        {/if}
        <button class="mas-datos" onclick={() => { itemForm = blankItem(abierta.id); }}>Con enlace o nota…</button>
        {#if !abierta.items.length}<p class="muted vacio">Todavía no hay artículos.</p>{/if}
        {#if porComprar.length}
            <h3>Por comprar · {porComprar.length}</h3>
            {#each pasillos as [id, nombre, filas] (id)}
                <h4 class="pasillo">{nombre}</h4>
                <ul class="items">{#each filas as it (it.id)}{@render fila(it)}{/each}</ul>
            {/each}
        {/if}
        {#if carrito.length}
            <h3 class="carrito-h">En el carrito · {carrito.length}<button class="btn ghost sm" onclick={() => { desmarcando = true; }}><RotateCcw size={14} />Desmarcar</button></h3>
            <ul class="items">{#each carrito as it (it.id)}{@render fila(it)}{/each}</ul>
        {/if}
    </section>

    {#if pago}
    <form class="panel pago" onsubmit={payInline}>
        <span class="pago-ico"><ReceiptText size={18} /></span>
        <h2>Pagar esta compra</h2>
        <p class="muted small">Guarda un gasto con lo que ya está en el carrito.</p>
        <div class="total"><small>En el carrito</small><strong>{money(enCarrito)}</strong></div>
        <span class="barra"><i style:width={(estimado ? Math.min(100, enCarrito * 100 / estimado) : 0) + '%'}></i></span>
        <small class="muted">{estimado > enCarrito ? 'Faltan ' + money(estimado - enCarrito) + ' de lo estimado' : 'Todo lo estimado está en el carrito'}</small>
        <label class="field">Total pagado ($)<input type="number" min="0.01" step="0.01" bind:value={pago.amount} required /></label>
        <label class="field">Comercio<input bind:value={pago.vendor} placeholder={abierta.name} /></label>
        <label class="field">Categoría<select bind:value={pago.category_id}>{#each cats as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></label>
        {@render avisoPago(pago.amount, pago.category_id)}
        <label class="field">Fecha<input type="date" bind:value={pago.date} max={today()} required /></label>
        <button class="btn primary guardar" disabled={!carrito.length}><Check size={16} />Guardar gasto</button>
        {#if abierta.repeatable}<small class="muted">Como la lista se repite, queda vacía para la próxima compra.</small>{/if}
    </form>
    {/if}
</div>
<!-- teléfono: barra fija para pagar -->
<div class="barra-pago" class:oculta={!carrito.length}>
    <span><small>En el carrito</small><strong>{money(enCarrito)}</strong></span>
    <button class="btn primary" onclick={() => startPay(abierta)}><ReceiptText size={16} />Pagar y guardar gasto</button>
</div>
{/if}

{#if listForm}
    <Modal title={listForm.id ? 'Editar lista' : 'Nueva lista'} onclose={() => { listForm = null; }} {busy}><form class="modal" onsubmit={saveList}><label class="field">Nombre<input bind:value={listForm.name} required maxlength="60" placeholder="PriceSmart mensual, Farmacia…" /></label><label class="repeat"><input type="checkbox" bind:checked={listForm.repeatable} /><span><b>Lista recurrente</b><small>Después de registrar la compra, conserva los artículos y los desmarca para el próximo ciclo.</small></span></label><div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => { listForm = null; }}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div></form></Modal>
{/if}

{#if itemForm}
    <Modal title={itemForm.id ? 'Editar artículo' : 'Agregar artículo'} onclose={() => { itemForm = null; }} {busy}><form class="modal" onsubmit={saveItem}><label class="field">Nombre<input bind:value={itemForm.name} required maxlength="120" placeholder="Detergente, papel toalla…" /></label><div class="fields"><label class="field">Cantidad o presentación<input bind:value={itemForm.qty} maxlength="20" placeholder="2 paquetes" /></label><label class="field">Precio estimado ($)<input type="number" min="0" step="0.01" bind:value={itemForm.price} /></label></div><label class="field">Pasillo<select bind:value={itemForm.section}>{#if !itemForm.id}<option value="">Automático</option>{/if}{#each SECCIONES as [id, nombre] (id)}<option value={id}>{nombre}</option>{/each}</select></label><label class="field">Enlace al producto (opcional)<div class="with-icon"><Link size={16} /><input type="url" bind:value={itemForm.url} maxlength="500" placeholder="https://…" /></div><small class="muted">El nombre abrirá esta referencia en una pestaña nueva.</small></label><label class="field">Nota o preferencia<textarea bind:value={itemForm.note} maxlength="300" rows="2" placeholder="Marca, tamaño, sabor o alternativa aceptable"></textarea></label><div class="pie">{#if itemForm.id}<button type="button" class="btn ghost danger-text" disabled={busy} onclick={() => { deleteTarget = { kind: 'item', value: itemForm }; itemForm = null; }}><Trash size={15} />Eliminar</button>{/if}<span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => { itemForm = null; }}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar artículo'}</button></div></form></Modal>
{/if}

{#if duplicateForm}
    <Modal title="Reutilizar lista" onclose={() => { duplicateForm = null; }} {busy}><form class="modal" onsubmit={duplicate}><p class="muted">Se copiarán todos los artículos de <b>{duplicateForm.source.name}</b> sin marcar. Después podrás quitar o cambiar lo que no necesites esta vez.</p><label class="field">Nombre de la nueva lista<input bind:value={duplicateForm.name} required maxlength="60" /></label><label class="repeat"><input type="checkbox" bind:checked={duplicateForm.repeatable} /><span><b>Mantener como recurrente</b><small>Los artículos también se conservarán después de futuras compras.</small></span></label><div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => { duplicateForm = null; }}>Cancelar</button><button class="btn primary" disabled={busy}>{#if busy}Guardando…{:else}<Copy size={16} />Crear copia{/if}</button></div></form></Modal>
{/if}

{#if desmarcando}
    <ConfirmDialog title="Desmarcar la lista" text="¿Desmarcar todos los artículos del carrito? Volverán a la lista por comprar." confirmLabel="Desmarcar" onconfirm={async () => { try { await post(`/api/lists/${abierta.id}/reset`); changed(); } catch (e) { toast(e.message, true); } desmarcando = false; }} onclose={() => { desmarcando = false; }} />
{/if}

{#if deleteTarget}
    <ConfirmDialog title={'Eliminar ' + (deleteTarget.kind === 'list' ? 'lista' : 'artículo')} text={`¿Seguro que quieres eliminar «${deleteTarget.value.name}»?${deleteTarget.kind === 'list' ? ' También se eliminarán sus artículos.' : ''}`} confirmLabel="Eliminar" danger onconfirm={remove} onclose={() => { deleteTarget = null; }} />
{/if}

{#if paying}
    <Modal title="Registrar compra" onclose={() => { paying = null; }} {busy}><form onsubmit={pay} class="modal"><p class="muted small">{paying.list.items.filter(i => i.done).map(i => i.name).join(', ')}</p>{#if paying.list.repeatable}<div class="repeat-note"><Repeat2 size={17} /><span>Al guardar, los artículos quedarán disponibles y desmarcados para la siguiente compra.</span></div>{/if}<div class="fields"><label class="field">Total pagado ($)<input type="number" min="0.01" step="0.01" bind:value={paying.amount} required /></label><label class="field">Fecha<input type="date" bind:value={paying.date} max={today()} required /></label></div><label class="field">Comercio<input bind:value={paying.vendor} placeholder={paying.list.name} /></label><label class="field">Categoría<select bind:value={paying.category_id}>{#each cats as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></label>{@render avisoPago(paying.amount, paying.category_id)}<div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => { paying = null; }}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar gasto'}</button></div></form></Modal>
{/if}

<style>
    .compras { display:grid; grid-template-columns:minmax(240px,300px) minmax(0,1fr) minmax(260px,300px); gap:var(--gap); align-items:start; }
    .listas { display:grid; gap:10px; align-content:start; min-width:0; }
    .tarjeta { display:grid; gap:10px; padding:14px; border-radius:18px; border:1px solid var(--line-2); background:var(--surface); color:var(--ink); text-align:left; font:inherit; cursor:pointer; min-width:0; }
    .tarjeta:hover { border-color:var(--line-3); }
    .tarjeta.on { border-color:var(--accent); background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 12%,var(--surface)),var(--surface) 65%); box-shadow:0 0 0 1px var(--accent); }
    .cabeza { display:flex; align-items:center; gap:10px; min-width:0; } .cabeza b { font-size:14.5px; overflow-wrap:anywhere; }
    .ico, .pago-ico { width:34px; height:34px; border-radius:10px; flex:none; display:grid; place-items:center; background:var(--surface-3); color:var(--ink-2); }
    .pago-ico { background:color-mix(in srgb,var(--good) 16%,transparent); color:var(--good-ink); }
    .chip-repite { flex:none; font-size:11.5px; font-weight:600; padding:3px 9px; border-radius:99px; background:var(--accent-soft); color:var(--accent-ink); }
    .barra { display:block; height:5px; border-radius:3px; background:var(--surface-3); overflow:hidden; }
    .barra i { display:block; height:100%; border-radius:3px; background:var(--brand-grad); }
    .pie { display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; } .pie small { font-size:12px; color:var(--ink-3); }
    .nueva { display:flex; align-items:center; justify-content:center; gap:8px; min-height:52px; border-style:dashed; color:var(--ink-2); background:none; }
    .abierta { gap:12px; min-width:0; }
    .abierta header { display:flex; align-items:flex-start; gap:12px; flex-wrap:wrap; }
    .titulo { display:grid; gap:3px; min-width:150px; } .titulo h2 { margin:0; font-size:20px; letter-spacing:-.02em; }
    .acciones { display:flex; gap:8px; align-items:center; }
    .texto { gap:7px; padding-inline:14px; }
    .redondo { width:44px; height:44px; padding:0; border-radius:50%; justify-content:center; }
    .rapido { display:grid; grid-template-columns:minmax(0,1fr) 72px 92px auto; gap:8px; }
    .rapido .btn { gap:7px; }
    .mas-datos { justify-self:start; border:0; background:none; padding:0; color:var(--accent-ink); font:inherit; font-size:12.5px; cursor:pointer; }
    .abierta h3 { margin:6px 0 0; font-size:11.5px; font-weight:700; letter-spacing:.07em; text-transform:uppercase; color:var(--ink-3); display:flex; align-items:center; gap:8px; }
    .carrito-h .btn { margin-left:auto; text-transform:none; letter-spacing:0; font-weight:500; }
    .vacio { margin:6px 0; }
    .items { list-style:none; margin:0; padding:0; }
    .items li { min-height:52px; display:flex; align-items:center; gap:10px; border-top:1px solid var(--line); min-width:0; }
    .tocar { display:flex; align-items:center; gap:10px; min-width:0; min-height:52px; border:0; background:none; padding:0; color:var(--ink); text-align:left; font:inherit; cursor:pointer; }
    .pasillo { margin:10px 0 0; font-size:12px; font-weight:600; color:var(--ink-2); }
    .sugs { list-style:none; margin:-4px 0 0; padding:4px; border:1px solid var(--line-2); border-radius:14px; background:var(--surface-2); display:grid; }
    .sugs button { width:100%; min-height:44px; display:flex; align-items:center; gap:10px; padding:0 10px; border:0; background:none; border-radius:10px; color:var(--ink); font:inherit; cursor:pointer; text-align:left; }
    .sugs button:hover { background:var(--surface-3); } .sugs b { font-weight:550; } .sugs small { flex:1; min-width:0; }
    .toca { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
    .toca-t { display:flex; align-items:center; gap:5px; font-size:12px; font-weight:700; color:var(--accent-ink); }
    .chip-toca { min-height:44px; display:inline-flex; align-items:center; gap:7px; padding:0 12px; border:1px solid var(--line-2); border-radius:99px; background:var(--accent-soft); color:var(--accent-ink); font:inherit; cursor:pointer; }
    .chip-toca small { color:var(--ink-3); font-size:11.5px; }
    .aviso-pago { margin:0; padding:9px 12px; border-radius:12px; font-size:13px; background:var(--surface-2); color:var(--ink-2); }
    .aviso-pago.pasa { background:color-mix(in srgb,var(--crit) 12%,transparent); color:var(--crit-ink); }
    .check { width:40px; height:40px; margin-left:-7px; display:grid; place-items:center; border:0; background:none; cursor:pointer; flex:none; padding:0; }
    .check span { width:26px; height:26px; display:grid; place-items:center; border-radius:8px; border:2px solid var(--line-3); color:var(--brand-ink); }
    .check.on span { background:var(--brand-grad); border-color:transparent; }
    .item-info { display:flex; flex-direction:column; gap:2px; min-width:0; border:0; background:none; padding:6px 0; color:var(--ink); text-align:left; font:inherit; cursor:pointer; }
    .danger-text { color:var(--crit-ink); } .item-info b { font-weight:550; font-size:14.5px; overflow-wrap:anywhere; }
    li.done .item-info b { text-decoration:line-through; color:var(--ink-3); }
    .qty { font-size:12.5px; color:var(--ink-3); flex:none; }
    .enlace { color:var(--accent-ink); display:grid; place-items:center; width:44px; height:44px; flex:none; }
    .price { font-weight:700; white-space:nowrap; min-width:58px; text-align:right; }
    .icon-action { width:44px; height:44px; padding:0; display:grid; place-items:center; border:1px solid var(--line-2); border-radius:50%; background:transparent; color:var(--ink-2); cursor:pointer; flex:none; }
    .icon-action:hover { color:var(--ink); background:var(--surface-3); }
    .pago { gap:10px; position:sticky; top:16px; }
    .pago h2 { margin:0; font-size:17px; } .pago p { margin:0; }
    .total { display:flex; align-items:baseline; justify-content:space-between; gap:8px; margin-top:6px; }
    .total small { color:var(--ink-2); font-size:13px; } .total strong { font-size:30px; letter-spacing:-.02em; }
    .guardar { justify-self:end; align-self:flex-end; margin-top:4px; gap:8px; }
    .barra-pago { display:none; }
    .empty-state { align-items:flex-start; max-width:560px; }.empty-state h2,.empty-state p { margin:0; }
    .modal { display:flex; flex-direction:column; gap:14px; }.modal p { margin:0; }
    .repeat { display:flex; align-items:flex-start; gap:10px; padding:12px; border:1px solid var(--line); background:var(--surface-2); border-radius:13px; cursor:pointer; }.repeat span { display:flex; flex-direction:column; gap:2px; }.repeat small { color:var(--ink-3); }
    .with-icon { position:relative; }.with-icon :global(svg) { position:absolute; left:11px; top:12px; color:var(--ink-3); }.with-icon input { padding-left:35px !important; }
    .repeat-note { display:flex; align-items:center; gap:9px; padding:10px 12px; border-radius:12px; background:color-mix(in srgb,var(--good) 12%,transparent); color:var(--good-ink); font-size:13px; }
    @media(width < 1150px) {
        .compras { grid-template-columns:minmax(220px,260px) minmax(0,1fr); }
        .pago { grid-column:2; position:static; }
    }
    @media(width < 820px) {
        .mas-datos { min-height:44px; padding:0 12px; }
        .compras { grid-template-columns:minmax(0,1fr); gap:14px; }
        .listas { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .listas .tarjeta.on { grid-column:1 / -1; }
        .nueva { display:none; }
        .pago { display:none; }
        .abierta { padding:16px; }
        .texto span, .rapido .btn span { display:none; }
        .texto { width:44px; height:44px; padding:0; border-radius:50%; justify-content:center; }
        .rapido { grid-template-columns:minmax(0,1fr) auto; }
        .rapido .cant, .rapido .precio { display:none; }
        .rapido .btn { width:48px; height:48px; padding:0; border-radius:50%; justify-content:center; }
        .item-info b { font-size:15px; }
        .barra-pago { display:flex; align-items:center; justify-content:space-between; gap:12px; position:sticky; bottom:calc(var(--bottom-bar,0px) + env(safe-area-inset-bottom) + 10px); z-index:5;
            margin-top:14px; padding:12px 12px 12px 16px; border-radius:18px; border:1px solid var(--line-2); background:var(--surface); box-shadow:0 10px 30px -10px rgba(0,0,0,.5); }
        .barra-pago.oculta { display:none; }
        .barra-pago span { display:grid; } .barra-pago small { font-size:12px; color:var(--ink-3); } .barra-pago strong { font-size:21px; }
    }
</style>
