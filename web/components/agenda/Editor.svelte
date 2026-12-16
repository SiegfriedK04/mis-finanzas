<script>
    import { Trash2, X, Check } from '@lucide/svelte';
    import { post, patch, del, toast, changed } from '../../lib/api.svelte.js';
    import { day } from '../../lib/fmt.js';
    import { untrack } from 'svelte';
    import ConfirmDialog from '../ConfirmDialog.svelte';
    import { nombres, modal } from './calendario.js';

    let { entrada, cerrar, guardado, completar, ocupado } = $props();
    let form = $state(untrack(() => ({ ...entrada, isPrivate:!!entrada.private_for, time:entrada.time || '', description:entrada.description || '' })));
    let procesando = $state(false), error = $state('');
    const bloqueado = $derived(procesando || ocupado);
    const personal = $derived(form.type === 'event');

    async function guardar(e) {
        e.preventDefault();
        procesando = true;
        const body = { title:form.title, description:form.description, date:form.date };
        if (personal) Object.assign(body, { isPrivate:form.isPrivate, time:form.time, color:form.color });
        try {
            if (form.id) await patch(`/api/agenda/events/${form.type}/${form.id}`, body);
            else await post('/api/agenda/events', body);
            guardado(form);
            changed();
            toast('Cambios guardados');
        } catch (err) { error = err.message; }
        finally { procesando = false; }
    }

    let confirmando = $state(false);
    async function eliminar() {
        confirmando = false;
        procesando = true;
        try {
            await del('/api/agenda/events/event/' + form.id);
            cerrar();
            changed();
            toast('Evento eliminado');
        } catch (err) { error = err.message; }
        finally { procesando = false; }
    }
</script>

<dialog use:modal aria-labelledby="titulo-editor" oncancel={e => bloqueado ? e.preventDefault() : cerrar()}>
    <form onsubmit={guardar}>
        <header class="row">
            <h2 class="grow" id="titulo-editor">{form.id ? 'Editar ' + nombres[form.type].toLowerCase() : 'Nuevo evento · ' + day(form.date)}</h2>
            <button class="btn ghost cerrar" type="button" disabled={bloqueado} onclick={cerrar} aria-label="Cerrar"><X size={18}/></button>
        </header>
        {#if personal}<label class="row"><input type="checkbox" bind:checked={form.isPrivate}/>Solo para mí</label>{/if}
        <label class="field">Título<input bind:value={form.title} maxlength="140" required placeholder="Cita, llamada, recordatorio…"/></label>
        <div class="fields">
            <label class="field">Fecha<input type="date" bind:value={form.date} required/></label>
            {#if personal}
                <label class="field">Hora opcional<input type="time" bind:value={form.time}/></label>
                <label class="field">Color<input type="color" bind:value={form.color}/></label>
            {/if}
        </div>
        <label class="field">Descripción o nota<textarea bind:value={form.description} maxlength="600" rows="3" placeholder="Información útil para ese día"></textarea></label>
        {#if !personal}
            <p class="muted small">Los cambios de título, fecha y nota también se reflejarán en {form.type === 'payment' ? 'Pagos fijos' : 'Proyectos y metas'}.</p>
        {/if}
        {#if form.type === 'task'}
            <button type="button" class="btn" disabled={bloqueado || form.title !== entrada.title || form.date !== entrada.date || form.description !== (entrada.description || '')}
                onclick={async () => { try { await completar(entrada); cerrar(); } catch (err) { error = err.message; } }}>
                <Check size={16}/>Marcar como hecha
            </button>
        {/if}
        {#if error}<p role="alert" class="errline">{error}</p>{/if}
        <footer class="row">
            {#if personal && form.id}<button type="button" class="btn danger ghost" onclick={() => { confirmando = true; }} disabled={bloqueado}><Trash2 size={15}/>Eliminar</button>{/if}
            <span class="grow"></span>
            <button type="button" class="btn ghost" onclick={cerrar} disabled={bloqueado}>Cancelar</button>
            <button class="btn primary" disabled={bloqueado}>{procesando ? 'Guardando…' : 'Guardar'}</button>
        </footer>
    </form>
</dialog>
{#if confirmando}
    <ConfirmDialog danger title="Eliminar evento" text={`¿Eliminar «${form.title}»?`} confirmLabel="Eliminar" onclose={() => { confirmando = false; }} onconfirm={eliminar} />
{/if}

<style>
    dialog { max-height:92dvh; overflow:auto; }
    h2 { font-size:20px; }
    form { display:grid; gap:14px; }
    .cerrar { width:44px; height:44px; padding:0; }
    label.row { min-height:44px; }
    .fields { grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr)); }
    input[type=color] { height:44px; padding:5px; }
    p { margin:0; }
    @media(width < 420px) {
        footer { gap:6px; }
        footer .btn { padding-inline:9px; }
    }
</style>
