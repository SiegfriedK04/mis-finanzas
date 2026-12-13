<script>
    // Recordatorios que se repiten (filtro del aire, agua, vacunas…). Cada quien puede ocultar esta sección de su Agenda.
    import { api, post, patch, del, toast, ui } from '../lib/api.svelte.js';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { day } from '../lib/fmt.js';
    import { BellRing, Check, Plus, Pencil, Trash2, EyeOff, Eye, Home, User } from '@lucide/svelte';

    const UNITS = { dias: ['día', 'días'], semanas: ['semana', 'semanas'], meses: ['mes', 'meses'], anios: ['año', 'años'] };
    let data = $state(null), form = $state(null), busy = $state(false);
    const hidden = $derived(!!preferences.values.remindersHidden);

    async function load() { try { data = await api('/api/reminders'); } catch (e) { toast(e.message, true); } }
    $effect(() => { ui.refresh; if (!hidden) load(); });

    const every = r => r.every === 1 ? 'Cada ' + UNITS[r.unit][0] : `Cada ${r.every} ${UNITS[r.unit][1]}`;
    const state = r => r.next_due < data.today ? 'late' : r.next_due === data.today ? 'today' : '';
    const when = r => r.next_due < data.today ? 'Atrasado desde el ' + day(r.next_due) : r.next_due === data.today ? 'Hoy' : day(r.next_due);

    function edit(r) { form = r ? { ...r, owner: r.shared ? 'casa' : 'propio' } : { title: '', every: 1, unit: 'meses', next_due: data.today, owner: 'casa', notify: true, note: '' }; }
    function suggest(s) { form = { title: s.title, every: s.every, unit: s.unit, next_due: data.today, owner: 'casa', notify: true, note: '', icon: s.icon }; }
    async function save(e) {
        e.preventDefault(); busy = true;
        try {
            const body = { title: form.title, every: Number(form.every), unit: form.unit, next_due: form.next_due, owner: form.owner, notify: !!form.notify, note: form.note || null, ...(form.icon ? { icon: form.icon } : {}) };
            if (form.id) await patch('/api/reminders/' + form.id, body); else await post('/api/reminders', body);
            form = null; await load();
        } catch (err) { toast(err.message, true); }
        busy = false;
    }
    async function done(r) { try { const n = await post(`/api/reminders/${r.id}/done`); toast(`Hecho. El próximo: ${day(n.next_due)}`); await load(); } catch (e) { toast(e.message, true); } }
    async function remove() {
        if (!window.confirm(`¿Borrar «${form.title}»?`)) return;
        try { await del('/api/reminders/' + form.id); form = null; await load(); } catch (e) { toast(e.message, true); }
    }
</script>

{#if hidden}
    <button class="btn ghost show" onclick={() => updatePrefs({ remindersHidden: false })}><Eye size={15} />Mostrar recordatorios del hogar</button>
{:else}
<section class="panel reminders">
    <header><span class="mark"><BellRing size={17} /></span><h2 class="grow">Recordatorios del hogar</h2>
        <button class="icon" title="Ocultar de mi Agenda" aria-label="Ocultar recordatorios de mi Agenda" onclick={() => updatePrefs({ remindersHidden: true })}><EyeOff size={16} /></button>
        <button class="btn" onclick={() => edit(null)} disabled={!data}><Plus size={15} />Agregar</button></header>
    {#if !data}<p class="muted">Cargando…</p>
    {:else if !data.items.length}
        <p class="muted small">Cosas que se repiten y se olvidan. Toca una idea para empezar, o agrega la tuya:</p>
        <div class="ideas">{#each data.suggestions as s (s.title)}<button class="chip" onclick={() => suggest(s)}>{s.title}</button>{/each}</div>
    {:else}
        <ul>
            {#each data.items as r (r.id)}
                <li class={state(r)}>
                    <span class="grow"><b>{r.title}</b><small class="muted">{every(r)} · {when(r)}{#if !r.shared} · solo tú{/if}{#if r.notify} · con aviso{/if}</small></span>
                    {#if state(r)}<button class="btn primary sm" onclick={() => done(r)}><Check size={15} />Hecho</button>{/if}
                    <button class="icon" aria-label="Editar {r.title}" onclick={() => edit(r)}><Pencil size={15} /></button>
                </li>
            {/each}
        </ul>
    {/if}
</section>
{/if}

{#if form}
    <dialog open><form class="rem-form" onsubmit={save}>
        <header class="row"><h2 class="grow">{form.id ? 'Editar recordatorio' : 'Nuevo recordatorio'}</h2></header>
        <label class="field">Qué hay que hacer<input bind:value={form.title} maxlength="80" required placeholder="Cambiar el filtro del aire" /></label>
        <div class="fields">
            <label class="field">Cada<input type="number" min="1" max="365" bind:value={form.every} required /></label>
            <label class="field">Unidad<select bind:value={form.unit}>{#each Object.entries(UNITS) as [k, [one, many]] (k)}<option value={k}>{form.every == 1 ? one : many}</option>{/each}</select></label>
            <label class="field">Próxima vez<input type="date" bind:value={form.next_due} required /></label>
        </div>
        <div class="owner" role="radiogroup" aria-label="De quién es">
            <button type="button" class:on={form.owner === 'casa'} aria-pressed={form.owner === 'casa'} onclick={() => form.owner = 'casa'}><Home size={15} />De la casa</button>
            <button type="button" class:on={form.owner === 'propio'} aria-pressed={form.owner === 'propio'} onclick={() => form.owner = 'propio'}><User size={15} />Solo mío</button>
        </div>
        <label class="row"><input type="checkbox" bind:checked={form.notify} />Avisarme ese día (si activaste los avisos de recordatorios)</label>
        <label class="field">Nota<input bind:value={form.note} maxlength="200" placeholder="Talla del filtro, número de cliente…" /></label>
        <footer class="row">{#if form.id}<button type="button" class="btn danger ghost" onclick={remove}><Trash2 size={15} />Borrar</button>{/if}<span class="grow"></span>
            <button type="button" class="btn" onclick={() => form = null}>Cancelar</button><button class="btn primary" disabled={busy}>Guardar</button></footer>
    </form></dialog>
{/if}

<style>
    .reminders { display: grid; gap: 10px; margin-top: 16px; }
    .show { margin-top: 12px; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
    li { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 4px 8px; border-radius: 10px; }
    li span { display: grid; gap: 2px; }
    li.today { background: color-mix(in srgb, var(--accent) 10%, transparent); }
    li.late { background: color-mix(in srgb, #ff3b30 12%, transparent); }
    .sm { min-height: 40px; padding: 0 12px; }
    .ideas { display: flex; flex-wrap: wrap; gap: 8px; }
    .ideas .chip { min-height: 40px; padding: 0 14px; border: 1px solid var(--line, #8884); background: transparent; color: inherit; border-radius: 999px; }
    .rem-form { display: grid; gap: 12px; min-width: min(420px, 92vw); }
    .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; }
    .owner { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .owner button { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; border-radius: 10px; border: 1px solid var(--line, #8884); background: transparent; color: inherit; }
    .owner button.on { background: var(--accent); color: #fff; border-color: transparent; }
</style>
