<script>
    // New expense, edit one, or review a draft that came from Gmail or a photo (Confirmar / Descartar).
    import { onMount, untrack } from 'svelte';
    import { post, patch, del, toast, changed } from '../lib/api.svelte.js';
    import { money, today, day, SOURCE } from '../lib/fmt.js';
    import ConfirmDialog from './ConfirmDialog.svelte';
    let { expense = null, categories = [], projects = [], people = [], onclose } = $props();

    // The dialog is mounted again for every expense, so this is intentionally a one-time form snapshot.
    const initialExpense = untrack(() => expense);
    const defaultPerson = untrack(() => people.find(p => p.scope === 'household')?.id || '');
    const draft = initialExpense?.status === 'draft';
    let f = $state({ date: initialExpense?.date || today(), amount: initialExpense?.amount ?? '', vendor: initialExpense?.vendor || '', category_id: initialExpense?.category_id || '',
        project_id: initialExpense?.project_id || '', person_id: initialExpense?.person_id || defaultPerson, note: initialExpense?.note?.startsWith('Sin leer') ? '' : initialExpense?.note || '', method: initialExpense?.method || '' });
    let busy = $state(false), dlg;
    onMount(() => { dlg.showModal(); dlg.querySelector('input[name=amount]')?.focus(); });
    const close = () => { dlg.close(); onclose?.(); };

    async function save(e, confirm = false) {
        e?.preventDefault();
        busy = true;
        try {
            const body = { ...f, amount: f.amount === '' ? null : Number(f.amount), category_id: f.category_id || null, project_id: f.project_id || null };
            if (!expense) { await post('/api/expenses', body); toast(`Guardado: ${money(body.amount)} ${f.vendor ? `en ${f.vendor}` : ''}`); }
            else { await patch(`/api/expenses/${expense.id}`, { ...body, ...(confirm ? { status: 'confirmed' } : {}) }); toast(confirm ? 'Confirmado' : 'Guardado'); }
            changed(); close();
        } catch (err) { toast(err.message, true); }
        busy = false;
    }
    let confirmando = $state(false);
    async function remove() {
        confirmando = false;
        busy = true;
        try { await del(`/api/expenses/${expense.id}`); toast(draft ? 'Descartado' : 'Borrado'); changed(); close(); } catch (err) { toast(err.message, true); }
        busy = false;
    }
</script>

<dialog bind:this={dlg} onclose={() => onclose?.()}>
    <form onsubmit={(e) => save(e, draft)}>
        <header class="row">
            <h2 class="grow">{!expense ? 'Nuevo gasto' : draft ? 'Revisar gasto' : 'Editar gasto'}</h2>
            {#if expense}<span class="chip">{SOURCE[expense.source] || expense.source}</span>{/if}
        </header>
        {#if draft}
            <div class="tile small">
                {#if expense.data?.subject}<div><span class="muted">Correo:</span> {expense.data.subject}</div>{/if}
                {#if expense.data?.summary}<div><span class="muted">Leído:</span> {expense.data.summary}</div>{/if}
                {#if expense.data?.by}<div class="muted">Lo leyó: {expense.data.by}</div>{/if}
                {#if expense.note?.startsWith('Sin leer')}<p class="warnline">{expense.note}</p>{/if}
                {#if expense.duplicate}<p class="warnline">¿Repetido? Ya tienes {money(expense.duplicate.amount)} en {expense.duplicate.vendor} el {day(expense.duplicate.date)}.</p>{/if}
                {#if expense.data?.items?.length}
                    <details><summary>{expense.data.items.length} líneas</summary>
                        <ul class="items">{#each expense.data.items as it, i (i)}<li><span class="grow">{it.qty && it.qty !== 1 ? `${it.qty} × ` : ''}{it.name}</span><span class="num">{money(it.price)}</span></li>{/each}</ul>
                    </details>
                {/if}
            </div>
        {/if}
        <div class="fields">
            <label class="field">Monto ($)<input name="amount" type="number" step="0.01" inputmode="decimal" bind:value={f.amount} required /></label>
            <label class="field">Fecha<input type="date" bind:value={f.date} max={today()} required /></label>
        </div>
        <label class="field">Asignar a
            <select bind:value={f.person_id}>{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select>
            <small class="muted">Familia consolida el gasto; también puedes identificar quién lo realizó.</small>
        </label>
        <label class="field">Dónde / a quién<input bind:value={f.vendor} placeholder="Super 99, Uber, Naturgy…" maxlength="120" /></label>
        <div class="fields">
            <label class="field">Categoría
                <select bind:value={f.category_id}>
                    <option value="">Otros</option>
                    {#each categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
                </select>
            </label>
            <label class="field">Cómo pagaste<input bind:value={f.method} placeholder="Tarjeta, Yappy, efectivo…" maxlength="40" list="methods" /></label>
        </div>
        <label class="field">Proyecto relacionado (opcional)
            <select bind:value={f.project_id}><option value="">Ninguno</option>{#each projects as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select>
            <small class="muted">Permite comparar el dinero ahorrado con los gastos reales de esa meta.</small>
        </label>
        <datalist id="methods"><option>Tarjeta de crédito</option><option>Tarjeta de débito</option><option>Yappy</option><option>Efectivo</option><option>Transferencia</option><option>ACH</option></datalist>
        <label class="field">Nota<input bind:value={f.note} maxlength="500" /></label>
        <footer class="row">
            {#if expense}<button type="button" class="btn ghost danger" disabled={busy} onclick={() => { confirmando = true; }}>{draft ? 'Descartar' : 'Borrar'}</button>{/if}
            <span class="grow"></span>
            <button type="button" class="btn ghost" onclick={close}>Cancelar</button>
            {#if draft}<button type="button" class="btn" disabled={busy} onclick={(e) => save(e, false)}>Guardar sin confirmar</button>{/if}
            <button class="btn primary" disabled={busy}>{draft ? 'Confirmar' : 'Guardar'}</button>
        </footer>
    </form>
</dialog>
{#if confirmando}
    <ConfirmDialog danger title={draft ? 'Descartar gasto' : 'Borrar gasto'} text={draft ? '¿Descartar este gasto por revisar?' : '¿Borrar este gasto? No se puede deshacer.'} confirmLabel={draft ? 'Descartar' : 'Borrar'} onclose={() => { confirmando = false; }} onconfirm={remove} />
{/if}

<style>
    form { display: flex; flex-direction: column; gap: 14px; }
    h2 { font-size: 20px; }
    .tile { display: flex; flex-direction: column; gap: 4px; }
    .items { list-style: none; margin: 6px 0 0; padding: 0; max-height: 180px; overflow: auto; }
    .items li { display: flex; gap: 10px; padding: 3px 0; border-top: 1px solid var(--line); }
    footer { margin-top: 4px; }
    summary { cursor: pointer; color: var(--ink-2); }
</style>
