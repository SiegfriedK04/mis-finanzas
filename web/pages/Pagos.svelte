<script>
    // Bills and subscriptions that come back every week/month/quarter/year. "Pagado" records the expense and moves the
    // date on; a receipt from Gmail whose vendor matches ("Texto en el correo") does the same when you confirm it.
    import { api, post, patch, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, today, day, daysUntil, CADENCE } from '../lib/fmt.js';
    import { detailed } from '../lib/profile.svelte.js';
    let {startKind=$bindable('')}=$props();

    let rows = $state(null), cats = $state([]), people = $state([]), form = $state(null), paying = $state(null), submitting = $state(false);
    $effect(() => { ui.refresh; api('/api/recurring?all=1').then(v => { rows = v; }).catch(e => toast(e.message, true)); });
    $effect(() => { api('/api/categories').then(v => { cats = v; }).catch(() => {}); api('/api/people').then(v => { people = v; }).catch(() => {}); });
    const monthly = (r) => (r.amount || 0) * ({ daily: 365/12, weekly: 52/12, biweekly: 26/12, monthly: 1, quarterly: 1/3, semiannual: 1/6, yearly: 1/12, custom: 30/(r.custom_days || 30) }[r.cadence] || 1);
    const perMonth = $derived((rows || []).filter(r => r.active).reduce((s, r) => s + monthly(r), 0));
    const blank = (kind) => ({ kind, name: '', amount: '', auto: false, cadence: 'monthly', custom_days: '', next_due: today(), category_id: '', person_id: people.find(p => p.scope === 'household')?.id || '', match: '', note: '' });

    $effect(() => {
        if (!startKind || !people.length) return;
        form = blank(startKind);
        startKind = '';
    });
    async function save(e) {
        e.preventDefault();
        if (submitting) return;
        submitting = true;
        try { await post('/api/recurring', { ...form, amount: form.amount === '' ? null : Number(form.amount), category_id: form.category_id || null }); toast('Guardado'); form = null; changed(); }
        catch (err) { toast(err.message, true); }
        finally { submitting = false; }
    }
    async function pay(e) {
        e.preventDefault();
        if (submitting) return;
        submitting = true;
        try { await post(`/api/recurring/${paying.id}/pay`, { amount: Number(paying.amount), date: paying.date, due:paying.next_due }); toast(`${paying.name}: pagado`); paying = null; changed(); }
        catch (err) { toast(err.message, true); }
        finally { submitting = false; }
    }
    async function active(r, value) {
        try { await patch(`/api/recurring/${r.id}`, { active: value }); toast(value ? 'Pago reanudado' : 'Pago pausado'); changed(); } catch (err) { toast(err.message, true); }
    }
</script>

{#snippet paymentName(r)}
    <div class="row name">
        <b>{r.name}</b>
        {#if r.auto}<span class="chip">Automático</span>{/if}
    </div>
{/snippet}

<div class="row fixed-head" style="flex-wrap:wrap;margin-bottom:16px"><div class="grow fixed-title"><h2>Pagos fijos</h2>
    {#if detailed()&&rows}<span class="small muted">Promedio mensual · {money(perMonth)}</span>{/if}</div>
    <button class="btn" onclick={() => { form = blank('subscription'); }}>+ Suscripción</button>
    <button class="btn primary" onclick={() => { form = blank('bill'); }}>+ Factura</button>
</div>

{#each [['bill', 'Facturas', 'Luz, agua, internet, teléfono, alquiler, tarjetas…'], ['subscription', 'Suscripciones', 'Netflix, Spotify, iCloud, gimnasio…']] as [kind, title, hint] (kind)}
    {@const list = (rows || []).filter(r => r.kind === kind && r.active)}
    <section class="panel sec">
        <header><h2 class="grow">{title}</h2><span class="muted small">{list.length === 1 ? '1 activo' : list.length ? `${list.length} activos` : hint}</span></header>
        {#if rows && !list.length}<p class="empty">Ninguna todavía.</p>{/if}
        <ul class="list">
            {#each list as r (r.id)}
                {@const d = daysUntil(r.next_due)}
                <li>
                    <div class="grow txt">{@render paymentName(r)}<small class="muted">{r.person_name} · {r.cadence === 'custom' ? `Cada ${r.custom_days} días` : CADENCE[r.cadence]} · próximo {day(r.next_due)}{r.last_paid ? ` · último pago ${day(r.last_paid)}` : ''}</small></div>
                    <span class="chip {d < 0 ? 'crit' : d <= 3 ? 'warn' : ''}">{d < 0 ? `vencido hace ${-d} d` : d === 0 ? 'hoy' : `en ${d} d`}</span>
                    <b class="num amt">{money(r.amount)}</b>
                    <div class="actions">
                        <button class="btn sm primary" disabled={!!paying} onclick={() => { paying = { ...r, amount: r.amount ?? '', date: today() }; }}>Pagado</button>
                        <button class="btn sm ghost" onclick={() => { form = { ...r, auto: !!r.auto, amount: r.amount ?? '', category_id: r.category_id || '', match: r.match || '', note: r.note || '' }; }}>Editar</button>
                        <button class="btn sm ghost" onclick={() => active(r, false)}>Pausar</button>
                    </div>
                </li>
            {/each}
        </ul>
    </section>
{/each}

{#if (rows || []).some(r => !r.active)}
    <section class="panel sec paused"><header><h2 class="grow">En pausa</h2><span class="muted small">No afectan la proyección mensual.</span></header><ul class="list">
        {#each rows.filter(r => !r.active) as r (r.id)}<li><div class="grow txt">{@render paymentName(r)}<small class="muted">{r.person_name} · {money(r.amount)}</small></div><button class="btn sm" onclick={() => active(r, true)}>Reanudar</button></li>{/each}
    </ul></section>
{/if}

{#if form}
    <dialog open>
        <form onsubmit={save} class="f">
            <h2>{form.id ? 'Editar' : form.kind === 'subscription' ? 'Nueva suscripción' : 'Nueva factura'}</h2>
            <label class="field">Nombre<input bind:value={form.name} placeholder={form.kind === 'subscription' ? 'Netflix' : 'Luz (Naturgy)'} required maxlength="80" /></label>
            <div class="fields">
                <label class="field">Monto normal ($)<input type="number" step="0.01" bind:value={form.amount} placeholder="Si varía, el aproximado" /></label>
                <label class="field">Cada cuánto<select bind:value={form.cadence}>{#each Object.entries(CADENCE) as [k, v] (k)}<option value={k}>{v}</option>{/each}</select></label>
                <label class="field">Próximo pago<input type="date" bind:value={form.next_due} required /></label>
            </div>
            {#if form.cadence === 'custom'}<label class="field">Repetir cada cuántos días<input type="number" min="1" max="365" step="1" bind:value={form.custom_days} required /></label>{/if}
            <label class="tile auto-option">
                <span class="grow">
                    <span id="auto-title">Se cobra solo</span>
                    <small id="auto-help" class="muted">Se registra como gasto en su fecha, sin tocar nada.</small>
                    {#if form.auto && !(form.amount > 0)}<small class="warnline">Para registrarlo hace falta un monto mayor que cero.</small>{/if}
                </span>
                <input type="checkbox" role="switch" aria-labelledby="auto-title" aria-describedby="auto-help" bind:checked={form.auto} />
            </label>
            <label class="field">Asignar a<select bind:value={form.person_id}>{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
            <label class="field">Categoría<select bind:value={form.category_id}><option value="">{form.kind === 'subscription' ? 'Suscripciones' : 'Servicios de la casa'}</option>{#each cats as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></label>
            <label class="field">Texto en el correo (opcional)<input bind:value={form.match} placeholder="naturgy" maxlength="80" />
                <small class="muted">Cuando confirmes un recibo de Gmail que diga esto, el pago se marca solo.</small></label>
            <div class="row"><span class="grow"></span><button type="button" class="btn ghost" disabled={submitting} onclick={() => { form = null; }}>Cancelar</button><button class="btn primary" disabled={submitting}>{submitting ? 'Guardando…' : 'Guardar'}</button></div>
        </form>
    </dialog>
{/if}
{#if paying}
    <dialog open>
        <form onsubmit={pay} class="f">
            <h2>{paying.name}: pagado</h2>
            <div class="fields">
                <label class="field">Cuánto pagaste ($)<input type="number" step="0.01" bind:value={paying.amount} required /></label>
                <label class="field">Fecha<input type="date" bind:value={paying.date} max={today()} required /></label>
            </div>
            <p class="muted small">Se guarda como gasto y el próximo pago pasa a {CADENCE[paying.cadence].toLowerCase()} después.</p>
            <div class="row"><span class="grow"></span><button type="button" class="btn ghost" disabled={submitting} onclick={() => { paying = null; }}>Cancelar</button><button class="btn primary" disabled={submitting}>{submitting ? 'Guardando…' : 'Guardar'}</button></div>
        </form>
    </dialog>
{/if}

<style>
    .fixed-title { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .sec > header { flex-wrap:wrap; gap:4px 10px; }
    @media(max-width:600px){ .fixed-title { flex-basis:100%; } .fixed-head :global(> .btn) { flex:1; } }
    .sec { margin-bottom: var(--gap); }
    .sec .list > li { display:grid; grid-template-columns:minmax(220px,1fr) auto auto auto; align-items:center; gap:12px; }
    .txt { display: flex; flex-direction: column; gap: 2px; }
    .name { gap: 4px 8px; }
    .name b { font-weight: 500; overflow-wrap: anywhere; }
    .txt small { line-height:1.45; overflow-wrap:anywhere; }
    .amt { min-width: 90px; text-align: right; }
    .actions { display:flex; align-items:center; gap:7px; }
    dialog[open] { position: fixed; inset: 0; margin: auto; z-index: 40; max-height: calc(100dvh - 24px); overflow: auto; box-shadow: 0 0 0 100vmax rgba(0,0,0,.5); }
    .f { display: flex; flex-direction: column; gap: 12px; }
    .auto-option { display: flex; align-items: center; gap: 12px; cursor: pointer; }
    .auto-option small { display: block; margin-top: 2px; }
    .auto-option input { appearance: none; flex: none; width: 46px; height: 28px; margin: 0; padding: 3px; border: 0; border-radius: 999px; background: var(--ink-3); cursor: pointer; }
    .auto-option input::before { content: ''; display: block; width: 22px; height: 22px; border-radius: 50%; background: white; }
    .auto-option input:checked { background: var(--accent-btn); }
    .auto-option input:checked::before { transform: translateX(18px); }
    @media(max-width:720px){
        .sec > header { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:start; }
        .sec > header .small { text-align:right; }
        .sec .list > li { grid-template-columns:minmax(0,1fr) auto; align-items:start; gap:10px 12px; padding:16px 2px; }
        .txt { grid-column:1; grid-row:1; min-width:0; }
        .name b { font-size:16px; }
        .txt small { margin-top:3px; font-size:13px; }
        .amt { grid-column:2; grid-row:1; min-width:0; text-align:right; white-space:nowrap; font-size:16px; }
        .list > li > .chip { grid-column:1; grid-row:2; justify-self:start; }
        .actions { grid-column:1 / -1; grid-row:3; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); width:100%; gap:8px; }
        .actions .btn { width:100%; min-width:0; }
    }
</style>
