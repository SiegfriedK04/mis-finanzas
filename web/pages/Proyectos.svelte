<script>
    let { secciones } = $props();
    import { api, post, patch, del, ui, toast, changed } from '../lib/api.svelte.js';
    import { money, today, day, daysUntil } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import Modal from '../components/Modal.svelte';
    import ConfirmDialog from '../components/ConfirmDialog.svelte';

    let busy = $state(false), archiveTarget = $state(null);
    let rows = $state(null), people = $state([]), selected = $state(null), form = $state(null), contribution = $state(null), task = $state(null);
    const blankProject = () => ({ name: '', description: '', target_amount: '', monthly_commitment: '', person_id: people.find(p => p.scope === 'household')?.id || '', deadline: '', priority: 'medium', status: 'active', color: '#5b8cff' });
    const blankTask = () => ({ title: '', description: '', due_date: '', reminder_days: 1, priority: 'medium', status: 'pending', estimated_cost: '' });
    const labels = { low: 'Baja', medium: 'Media', high: 'Alta', active: 'Activo', paused: 'En pausa', completed: 'Completado', pending: 'Pendiente', doing: 'En curso', done: 'Terminada' };

    async function load(keep = true) {
        try {
            rows = await api('/api/projects');
            if (keep && selected) { selected = await api(`/api/projects/${selected.id}`); }
        } catch (e) { toast(e.message, true); }
    }
    $effect(() => { ui.refresh; load(); api('/api/people').then(v => people = v).catch(() => {}); });
    async function open(p) { try { selected = await api(`/api/projects/${p.id}`); } catch (e) { toast(e.message, true); } }
    async function saveProject(e) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try {
            const body = { ...form, target_amount: Number(form.target_amount), monthly_commitment: form.monthly_commitment === '' ? null : Number(form.monthly_commitment), person_id: Number(form.person_id) };
            if (form.id) { await patch(`/api/projects/${form.id}`, body); } else { await post('/api/projects', body); }
            toast('Proyecto guardado'); form = null; await load(); changed();
        } catch (e2) { toast(e2.message, true); } finally { busy = false; }
    }
    async function archive(p) {
        try { await del(`/api/projects/${p.id}`); archiveTarget = null; selected = null; await load(false); changed(); } catch (e) { toast(e.message, true); }
    }
    async function addContribution(e) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try { await post(`/api/projects/${selected.id}/contributions`, { ...contribution, amount: Number(contribution.amount) }); contribution = null; await load(); changed(); toast('Aporte registrado'); }
        catch (e2) { toast(e2.message, true); } finally { busy = false; }
    }
    async function saveTask(e) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try {
            const body = { ...task, estimated_cost: task.estimated_cost === '' ? null : Number(task.estimated_cost) };
            if (task.id) { await patch(`/api/tasks/${task.id}`, { ...body, project_id: selected.id }); } else { await post(`/api/projects/${selected.id}/tasks`, body); }
            task = null; await load(); changed(); toast('Tarea guardada');
        } catch (e2) { toast(e2.message, true); } finally { busy = false; }
    }
    async function deleteTask() {
        if (busy) return;
        busy = true;
        try { await del(`/api/tasks/${task.id}`); task = null; await load(); changed(); } catch (e) { toast(e.message, true); } finally { busy = false; }
    }
    async function toggleTask(t) {
        if (busy) return;
        busy = true;
        try { await patch(`/api/tasks/${t.id}`, { ...t, project_id: selected.id, status: t.status === 'done' ? 'pending' : 'done' }); await load(); changed(); }
        catch (e) { toast(e.message, true); } finally { busy = false; }
    }
</script>

<Head title="Proyectos y metas">
    {@render secciones()}
    <button class="btn primary" onclick={() => { form = blankProject(); }}>+ Nuevo proyecto</button>
</Head>

{#if rows && !rows.length}
    <section class="panel empty-state"><h2>Convierte una idea en un plan</h2><p class="muted">Define una meta, registra aportes y organiza las tareas necesarias para cumplirla.</p><button class="btn primary" onclick={() => { form = blankProject(); }}>Crear primer proyecto</button></section>
{/if}
<div class="cards">
    {#each rows || [] as p (p.id)}
        <article class="panel project" style={`--project:${p.color}`}>
            <header><span class="dot"></span><div class="grow"><h2>{p.name}</h2><span class="muted small">{labels[p.status]} · prioridad {labels[p.priority].toLowerCase()}</span></div><span class="chip {p.deadline && daysUntil(p.deadline) < 0 ? 'crit' : ''}">{p.deadline ? day(p.deadline) : 'Sin fecha'}</span></header>
            {#if p.description}<p>{p.description}</p>{/if}
            <div class="numbers"><div><small class="muted">Ahorro</small><b>{money(p.saved)}</b></div><div><small class="muted">Meta</small><b>{money(p.target_amount)}</b></div><div><small class="muted">Gasto vinculado</small><b>{money(p.spent)}</b></div></div>
            <div class="bar"><i style={`width:${p.progress}%`}></i></div>
            <div class="row small"><b>{p.progress}% completado</b><span class="grow"></span>{#if (p.monthly_commitment ?? p.monthly_needed) > 0}<span class="muted">Reserva mensual: {money(p.monthly_commitment ?? p.monthly_needed)}</span>{/if}</div>
            <div class="row tasks"><span>{p.task_done}/{p.task_count} tareas</span>{#if p.task_overdue}<span class="chip crit">{p.task_overdue} vencida{p.task_overdue === 1 ? '' : 's'}</span>{/if}<span class="grow"></span><button class="btn sm" onclick={() => open(p)}>Abrir</button></div>
        </article>
    {/each}
</div>

{#if selected}
    <Modal wide title={selected.name} onclose={() => { selected = null; }} {busy}>
        <div class="detail">
            <p class="row muted small"><span class="dot" style={`background:${selected.color}`}></span>Meta {money(selected.target_amount)} · {selected.progress}% ahorrado</p>
            <div class="detail-grid">
                <section>
                    <header class="row"><h3 class="grow">Aportes</h3><button class="btn sm" onclick={() => { contribution = { amount: '', date: today(), note: '' }; }}>+ Registrar</button></header>
                    <ul class="list compact">
                        {#each selected.contributions as c (c.id)}<li><div class="grow"><b>{money(c.amount)}</b>{#if c.note}<small class="muted">{c.note}</small>{/if}</div><span class="muted small">{day(c.date)}</span></li>{/each}
                    </ul>
                    {#if !selected.contributions.length}<p class="empty">Aún no hay aportes.</p>{/if}
                </section>
                <section>
                    <header class="row"><h3 class="grow">Tareas</h3><button class="btn sm primary" onclick={() => { task = blankTask(); }}>+ Tarea</button></header>
                    <ul class="list compact">
                        {#each selected.tasks as t (t.id)}
                            <li class:done={t.status === 'done'}><button class="check" aria-label="Cambiar estado" onclick={() => toggleTask(t)}>{t.status === 'done' ? '✓' : ''}</button><button class="task-name grow" onclick={() => { task = { ...t, estimated_cost: t.estimated_cost ?? '' }; }}><b>{t.private_for?'Privada · ':''}{t.title}</b><small class="muted">{labels[t.status]}{t.due_date ? ` · ${day(t.due_date)}` : ''}{t.estimated_cost != null ? ` · ${money(t.estimated_cost)}` : ''}</small></button><span class="chip {t.priority === 'high' ? 'warn' : ''}">{labels[t.priority]}</span></li>
                        {/each}
                    </ul>
                    {#if !selected.tasks.length}<p class="empty">Agrega los pasos necesarios para completar la meta.</p>{/if}
                </section>
            </div>
            <div class="pie"><button class="btn ghost danger" onclick={() => { archiveTarget = selected; }}>Archivar</button><span class="grow"></span><button class="btn" onclick={() => { form = { ...selected }; }}>Editar proyecto</button><button class="btn ghost" onclick={() => { selected = null; }}>Cerrar</button></div>
        </div>
    </Modal>
{/if}
{#if archiveTarget}
    <ConfirmDialog title="Archivar proyecto" text={`¿Archivar «${archiveTarget.name}»? Sus datos dejarán de aparecer, pero no se borrarán los gastos.`} confirmLabel="Archivar" danger onconfirm={() => archive(archiveTarget)} onclose={() => { archiveTarget = null; }} />
{/if}

{#if form}
    <Modal title={form.id ? 'Editar proyecto' : 'Nuevo proyecto'} onclose={() => { form = null; }} {busy}><form class="form" onsubmit={saveProject}><label class="field">Nombre<input bind:value={form.name} required maxlength="100" placeholder="Viaje familiar, renovar la cocina…" /></label><label class="field">Descripción<textarea bind:value={form.description} rows="3" maxlength="800"></textarea></label><div class="fields"><label class="field">Meta ($)<input type="number" min="0.01" step="0.01" bind:value={form.target_amount} required /></label><label class="field">Reserva mensual ($)<input type="number" min="0" step="0.01" bind:value={form.monthly_commitment} placeholder="Automática según la fecha" /></label><label class="field">Fecha límite<input type="date" bind:value={form.deadline} /></label></div><div class="fields"><label class="field">Responsable<select bind:value={form.person_id}>{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label><label class="field">Prioridad<select bind:value={form.priority}><option value="low">Baja</option><option value="medium">Media</option><option value="high">Alta</option></select></label><label class="field">Estado<select bind:value={form.status}><option value="active">Activo</option><option value="paused">En pausa</option><option value="completed">Completado</option></select></label><label class="field">Color<input type="color" bind:value={form.color} /></label></div><div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => { form = null; }}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div></form></Modal>
{/if}
{#if contribution}
    <Modal title="Registrar aporte" onclose={() => { contribution = null; }} {busy}><form class="form" onsubmit={addContribution}><div class="fields"><label class="field">Monto ($)<input type="number" min="0.01" step="0.01" bind:value={contribution.amount} required /></label><label class="field">Fecha<input type="date" bind:value={contribution.date} max={today()} required /></label></div><label class="field">Nota<input bind:value={contribution.note} maxlength="300" placeholder="Ahorro de diciembre" /></label><div class="pie"><span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => { contribution = null; }}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Registrar'}</button></div></form></Modal>
{/if}
{#if task}
    <Modal title={task.id ? 'Editar tarea' : 'Nueva tarea'} onclose={() => { task = null; }} {busy}><form class="form" onsubmit={saveTask}><label class="row"><input type="checkbox" checked={task.isPrivate??!!task.private_for} onchange={e=>task.isPrivate=e.currentTarget.checked}/>Solo para mí</label><label class="field">Tarea<input bind:value={task.title} required maxlength="140" /></label><label class="field">Descripción<textarea bind:value={task.description} rows="2" maxlength="600"></textarea></label><div class="fields"><label class="field">Fecha límite<input type="date" bind:value={task.due_date} /></label><label class="field">Avisar antes<select bind:value={task.reminder_days}><option value={0}>El mismo día</option><option value={1}>1 día antes</option><option value={3}>3 días antes</option><option value={7}>7 días antes</option></select></label></div><div class="fields"><label class="field">Prioridad<select bind:value={task.priority}><option value="low">Baja</option><option value="medium">Media</option><option value="high">Alta</option></select></label><label class="field">Estado<select bind:value={task.status}><option value="pending">Pendiente</option><option value="doing">En curso</option><option value="done">Terminada</option></select></label><label class="field">Costo estimado ($)<input type="number" min="0" step="0.01" bind:value={task.estimated_cost} /></label></div><div class="pie">{#if task.id}<button type="button" class="btn ghost danger" disabled={busy} onclick={deleteTask}>Borrar</button>{/if}<span class="grow"></span><button type="button" class="btn ghost" disabled={busy} onclick={() => { task = null; }}>Cancelar</button><button class="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div></form></Modal>
{/if}

<style>
    .cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr)); gap:var(--gap); }
    .project { --project:var(--accent); }
    .project .bar i { background:var(--project); }
    .dot { width:12px; height:12px; border-radius:50%; background:var(--project); flex:none; }
    .project p { margin:0; color:var(--ink-2); }
    .numbers { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }
    .numbers div { display:flex; flex-direction:column; }
    .numbers b { font-size:17px; font-weight:550; }
    .tasks { border-top:1px solid var(--line); padding-top:12px; }
    .empty-state { align-items:flex-start; max-width:560px; }
    .form,.detail { display:flex; flex-direction:column; gap:15px; }
    .detail-grid { display:grid; grid-template-columns:1fr 1.35fr; gap:22px; }
    .detail-grid section { min-width:0; }
    .compact li .grow { display:flex; flex-direction:column; }
    .check { width:22px; height:22px; border-radius:7px; border:1px solid var(--line-3); background:var(--surface-2); color:var(--good-ink); cursor:pointer; flex:none; }
    .task-name { display:flex; flex-direction:column; align-items:flex-start; border:0; background:none; color:inherit; cursor:pointer; text-align:left; }
    li.done { opacity:.6; }
    li.done b { text-decoration:line-through; }
    @media(max-width:720px){.detail-grid{grid-template-columns:1fr}.numbers{grid-template-columns:1fr 1fr}.numbers div:last-child{grid-column:1/-1}}
</style>
