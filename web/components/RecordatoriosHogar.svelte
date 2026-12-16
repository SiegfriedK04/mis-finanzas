<script>
    import { post, patch, del, changed } from '../lib/api.svelte.js';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { day } from '../lib/fmt.js';
    import Modal from './Modal.svelte';
    import ConfirmDialog from './ConfirmDialog.svelte';
    import { Check, Plus, EyeOff, Eye, Home, User, HousePlug, Trash2 } from '@lucide/svelte';

    let { data, completar, ocupado, fallo } = $props();
    const UNITS = { dias: ['día', 'días'], semanas: ['semana', 'semanas'], meses: ['mes', 'meses'], anios: ['año', 'años'] };
    let confirmarBorrar = $state(false), form = $state(null), busy = $state(false), error = $state('');
    const hidden = $derived(!!preferences.values.remindersHidden);

    const every = r => r.every === 1 ? 'Cada ' + UNITS[r.unit][0] : `Cada ${r.every} ${UNITS[r.unit][1]}`;
    const estado = r => r.next_due < data.today ? 'late' : r.next_due === data.today ? 'today' : '';
    const when = r => r.next_due < data.today ? 'Atrasado desde el ' + day(r.next_due) : r.next_due === data.today ? 'Hoy' : day(r.next_due);

    export function edit(r) { error = ''; form = r ? { ...r, owner: r.shared ? 'casa' : 'propio' } : { title: '', every: 1, unit: 'meses', next_due: data.today, owner: 'casa', notify: true, note: '' }; }
    function suggest(s) { error = ''; form = { title: s.title, every: s.every, unit: s.unit, next_due: data.today, owner: 'casa', notify: true, note: '', icon: s.icon }; }
    async function save(e) {
        e.preventDefault(); busy = true;
        try {
            const body = { title: form.title, every: Number(form.every), unit: form.unit, next_due: form.next_due, owner: form.owner, notify: !!form.notify, note: form.note || null, ...(form.icon ? { icon: form.icon } : {}) };
            if (form.id) await patch('/api/reminders/' + form.id, body); else await post('/api/reminders', body);
            form = null; changed();
        } catch (err) { error = err.message; }
        busy = false;
    }

    async function remove() {
        busy = true;
        try { await del('/api/reminders/' + form.id); confirmarBorrar = false; form = null; changed(); }
        catch (err) { error = err.message; }
        finally { busy = false; }
    }
</script>

{#if hidden}
    <button class="btn ghost mostrar" onclick={() => updatePrefs({ remindersHidden: false })}><Eye size={16}/>Mostrar recordatorios del hogar</button>
{:else}
    <section class="hogar">
        <header>
            <h2 class="grow">Recordatorios del hogar</h2>
            <button title="Ocultar de mi Agenda" aria-label="Ocultar recordatorios de mi Agenda" onclick={() => updatePrefs({ remindersHidden: true })}><EyeOff size={16}/></button>
            <button title="Agregar recordatorio" aria-label="Agregar recordatorio" onclick={() => edit(null)} disabled={!data}><Plus size={18}/></button>
        </header>
        {#if fallo}<p class="errline">{fallo}</p>
        {:else if !data}<p class="muted small">Cargando…</p>
        {:else if !data.items.length}
            <p class="muted small">Elige una idea para empezar o agrega tu propio recordatorio.</p>
            <div class="ideas">{#each data.suggestions as s (s.title)}<button class="btn ghost" onclick={() => suggest(s)}>{s.title}</button>{/each}</div>
        {:else}
            {#each data.items as r (r.id)}
                <div class="elemento" class:atrasado={estado(r) === 'late'}>
                    <button class="editar" aria-label="Editar {r.title}" onclick={() => edit(r)}>
                        <span class="marca"><HousePlug size={17}/></span>
                        <span class="grow">{r.title}<small>{every(r)} · {when(r)}{#if !r.shared} · solo tú{/if}{#if r.notify} · con aviso{/if}</small></span>
                    </button>
                    {#if estado(r)}
                        <button class="listo" disabled={ocupado} aria-label="Hecho: {r.title}" title="Hecho" onclick={() => completar(r)}><Check size={19}/></button>
                    {/if}
                </div>
            {/each}
        {/if}
    </section>
{/if}

{#if form}
    <Modal title={form.id ? 'Editar recordatorio' : 'Nuevo recordatorio'} onclose={() => { form = null; }} {busy}><form class="rem-form" onsubmit={save}>
        <label class="field">Qué hay que hacer<input bind:value={form.title} maxlength="80" required placeholder="Cambiar el filtro del aire" /></label>
        <div class="fields">
            <label class="field">Cada<input type="number" min="1" max="365" bind:value={form.every} required /></label>
            <label class="field">Unidad<select bind:value={form.unit}>{#each Object.entries(UNITS) as [k, [one, many]] (k)}<option value={k}>{form.every == 1 ? one : many}</option>{/each}</select></label>
            <label class="field">Próxima vez<input type="date" bind:value={form.next_due} required /></label>
        </div>
        <div class="owner" role="group" aria-label="De quién es">
            <button type="button" class:on={form.owner === 'casa'} aria-pressed={form.owner === 'casa'} onclick={() => form.owner = 'casa'}><Home size={15} />De la casa</button>
            <button type="button" class:on={form.owner === 'propio'} aria-pressed={form.owner === 'propio'} onclick={() => form.owner = 'propio'}><User size={15} />Solo mío</button>
        </div>
        <label class="row"><input type="checkbox" bind:checked={form.notify} />Avisarme ese día (si activaste los avisos de recordatorios)</label>
        <label class="field">Nota<input bind:value={form.note} maxlength="200" placeholder="Talla del filtro, número de cliente…" /></label>
        {#if error}<p class="errline" role="alert">{error}</p>{/if}
        <div class="pie">{#if form.id}<button type="button" class="btn danger ghost" disabled={busy} onclick={() => { confirmarBorrar = true; }}><Trash2 size={15} />Borrar</button>{/if}<span class="grow"></span>
            <button type="button" class="btn" disabled={busy} onclick={() => form = null}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div>
    </form></Modal>
{/if}
{#if form && confirmarBorrar}
    <ConfirmDialog title="Borrar recordatorio" text={`¿Borrar «${form.title}»?`} confirmLabel="Borrar" danger onconfirm={remove} onclose={() => { confirmarBorrar = false; }} />
{/if}


<style>
    .hogar { background:var(--surface); border:1px solid var(--line-2); border-radius:20px; padding:8px 18px 12px; min-width:0; }
    header, .elemento, .editar { display:flex; align-items:center; }
    h2 { font-size:11.5px; letter-spacing:.07em; font-weight:600; text-transform:uppercase; color:var(--ink-3); }
    header button, .listo, .editar { background:none; border:0; cursor:pointer; padding:0; }
    header button, .listo { display:grid; place-items:center; width:36px; height:40px; color:var(--ink-3); border-radius:12px; }
    .listo { color:var(--good-ink); }
    header button:hover, .listo:hover { background:var(--surface-3); }
    .elemento { border-top:1px solid var(--line); }
    .editar { gap:12px; min-height:53px; text-align:left; min-width:0; flex:1; padding:6px 0; overflow-wrap:anywhere; font-weight:550; line-height:1.3; }
    .editar:hover { color:var(--accent-ink); }
    .marca { width:34px; height:34px; border-radius:11px; background:color-mix(in srgb,var(--good) 15%,transparent); color:var(--good); display:grid; place-items:center; }
    small { display:block; font-size:12.5px; color:var(--ink-3); font-weight:400; margin-top:2px; }
    .atrasado small { color:var(--crit-ink); }
    /* ideas en dos columnas iguales: con seis, quedan tres y tres */
    .ideas { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; padding-bottom:6px; }
    .ideas .btn, .mostrar { white-space:normal; font-size:13px; }
    .ideas .btn { width:100%; min-height:44px; padding:7px 10px; justify-content:center; text-align:center; line-height:1.25; }
    .rem-form { display:grid; grid-template-columns:minmax(0,1fr); gap:12px; }
    .fields { grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr)); gap:10px; }
    .owner { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    .owner button { display:flex; align-items:center; justify-content:center; gap:6px; min-height:44px; border-radius:10px; border:1px solid var(--line-2); background:transparent; cursor:pointer; }
    .owner button.on { background:var(--brand-grad); color:var(--brand-ink); }
    label.row { flex-wrap:nowrap; min-height:44px; }
    input[type=checkbox] { flex:none; }
    @media(width < 820px) {
        header button, .listo { width:44px; height:44px; }
    }
</style>
