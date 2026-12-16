<script>
    let { secciones } = $props();
    import { MediaQuery } from 'svelte/reactivity';
    import { ChevronLeft, ChevronRight, Plus, Search } from '@lucide/svelte';
    import { api, post, patch, ui, toast, changed, session } from '../lib/api.svelte.js';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { monthName, shortMonth, today, day, money } from '../lib/fmt.js';
    import RecordatoriosHogar from '../components/RecordatoriosHogar.svelte';
    import Calendario from '../components/agenda/Calendario.svelte';
    import Dia from '../components/agenda/Dia.svelte';
    import Modal from '../components/Modal.svelte';
    import Editor from '../components/agenda/Editor.svelte';
    import { agrupar, calendario, cambiarMes, grupo, numero, sumar, tipos, resumen, titulo as tituloDe, abreviado, fechaLarga, cuentaTexto } from '../components/agenda/calendario.js';

    const movil = new MediaQuery('(width < 820px)');
    const hoy = today();
    let seleccion = $state(hoy), entrada = $state(null), mostrarDia = $state(false);
    let datos = $state(null), hogar = $state(null), panelHogar = $state();
    let fallo = $state(''), falloHogar = $state(''), ocupado = $state(false);
    let filtros = $state({ event:true, task:true, payment:true, home:true });
    let buscando = $state(false), busqueda = $state('');

    // views solo admite booleanos. Sin excepción de Agenda, el perfil abre Semana.
    const vista = $derived(preferences.values.views?.agenda);
    const semana = $derived(vista === undefined);
    const mes = $derived(vista === true);
    function cambiarVista(valor) {
        const views = { ...preferences.values.views };
        if (valor === undefined) delete views.agenda;
        else views.agenda = valor;
        updatePrefs({ views });
    }

    const fechas = $derived(calendario(seleccion, semana));
    const periodo = $derived(seleccion.slice(0, 7));
    const inicio = $derived(fechas[0]);
    const fin = $derived(fechas.at(-1));
    const titulo = $derived.by(() => {
        if (!semana || movil.current) return monthName(periodo);
        const mismoMes = inicio.slice(0, 7) === fin.slice(0, 7);
        return mismoMes ? `${numero(inicio)} – ${numero(fin)} de ${monthName(periodo).split(' ')[0]}` :
            `${numero(inicio)} ${shortMonth(inicio)} – ${numero(fin)} ${shortMonth(fin)}`;
    });
    const hasta = $derived(semana && movil.current ? sumar(fin, 6) : fin);
    const oculto = $derived(!!preferences.values.remindersHidden);
    const porDia = $derived(agrupar(datos?.events || [], oculto ? [] : hogar?.items || [], filtros, busqueda));
    const lista = $derived(fechas.filter(f => f.startsWith(periodo) && porDia.has(f)));
    // teléfono, vista semana: los 6 días que siguen al elegido, en tarjetas de dos en dos (la carga ya trae 6 días más)
    // Lista de los próximos 14 días con actividades, para el teléfono (en el mes, el calendario solo muestra puntos).
    const base14 = $derived(fechas.includes(hoy) ? hoy : fechas[0]);
    const quince = $derived(Array.from({ length:14 }, (_, i) => sumar(base14, i)).filter(f => (porDia.get(f) || []).length));
    const proximos = $derived(Array.from({ length:6 }, (_, i) => sumar(seleccion, i + 1)));
    const esta = $derived(resumen(fechas, porDia, filtros, hoy, money));
    const vacio = $derived(fallo || (!datos ? 'Cargando…' : busqueda.trim() ? 'Sin coincidencias.' :
        !Object.values(filtros).some(Boolean) ? 'Activa un filtro para ver la agenda.' : 'Sin actividades para este día.'));

    $effect(() => {
        ui.refresh;
        const control = new AbortController();
        fallo = '';
        api(`/api/agenda?from=${inicio}&to=${hasta}`, { signal:control.signal })
            .then(r => { datos = r; })
            .catch(e => { if (!control.signal.aborted) { datos = null; fallo = e.message; } });
        return () => control.abort();
    });

    $effect(() => {
        ui.refresh;
        if (oculto) { hogar = null; return; }
        const control = new AbortController();
        falloHogar = '';
        api('/api/reminders', { signal:control.signal })
            .then(r => { hogar = r; })
            .catch(e => { if (!control.signal.aborted) { hogar = null; falloHogar = e.message; } });
        return () => control.abort();
    });

    function nuevo(fecha = seleccion) {
        mostrarDia = false;
        entrada = { type:'event', title:'', date:fecha, color:preferences.values.primary };
    }
    function elegir(fecha) {
        seleccion = fecha;
        mostrarDia = semana && !movil.current;
    }
    function abrir(e) {
        if (e.type === 'income') { elegir(e.date); return; }
        mostrarDia = false;
        if (e.type === 'home') panelHogar.edit(e);
        else entrada = e;
    }
    function guardado(e) {
        seleccion = e.date;
        entrada = null;
        filtros[grupo(e.type)] = true;
        busqueda = '';
    }
    function irAlerta(fecha) {
        seleccion = fecha;
        filtros.task = true;
        busqueda = '';
        cambiarVista(true);
        window.scrollTo(0, 0);
    }

    async function completar(e) {
        if (ocupado) return;
        ocupado = true;
        try {
            if (e.type === 'task') {
                // Agenda no incluye el costo estimado y la API guarda la tarea completa.
                const perfil = session.id;
                const proyecto = await api('/api/projects/' + e.project_id);
                if (perfil !== session.id || !session.signedIn) return;
                const tarea = proyecto.tasks.find(t => t.id === e.id);
                if (!tarea) throw Error('Esta tarea ya no está disponible.');
                await patch('/api/tasks/' + e.id, { ...tarea, status:'done' });
                toast('Tarea completada');
            } else {
                const proximo = await post(`/api/reminders/${e.id}/done`);
                hogar.items = hogar.items.map(r => r.id === e.id ? proximo : r);
                toast('Hecho. Próxima vez el ' + day(proximo.next_due));
            }
            changed();
        } finally { ocupado = false; }
    }
    function marcar(e) { completar(e).catch(err => toast(err.message, true)); }
</script>

{#snippet dia(fecha, elegido = false, agregar = false, fichas = false)}
    <Dia {fecha} {hoy} items={porDia.get(fecha) || []} {abrir} completar={marcar} {ocupado} {elegido} {vacio} {fichas}
        agregar={agregar ? nuevo : null}/>
{/snippet}

<div class="agenda">
    <div class="cabecera">
        <h1>Agenda</h1>
        {@render secciones()}
        <div class="seg" role="group" aria-label="Vista de Agenda">
            {#each [['Semana', undefined], ['Mes', true], ['Lista', false]] as [nombre, valor]}
                <button class:on={vista === valor} aria-pressed={vista === valor} onclick={() => cambiarVista(valor)}>{nombre}</button>
            {/each}
        </div>
        {#if movil.current || buscando}
            <button class="btn circular" aria-label="Buscar en Agenda" aria-expanded={buscando}
                onclick={() => { buscando = !buscando; busqueda = ''; }}><Search size={18}/></button>
        {/if}
        <button class="btn primary nuevo" aria-label="Nuevo evento" onclick={() => nuevo()}><Plus size={18}/>{#if !movil.current}Nuevo{/if}</button>
    </div>
    {#if buscando}
        <input type="search" placeholder="Buscar en este período" aria-label="Buscar en este período" bind:value={busqueda}/>
    {/if}
    <div class="controles">
        <div class="periodo">
            <button class="btn circular" aria-label={semana ? 'Semana anterior' : 'Mes anterior'}
                onclick={() => seleccion = semana ? sumar(seleccion,-7) : cambiarMes(seleccion,-1)}><ChevronLeft size={17}/></button>
            <b aria-live="polite">{titulo}</b>
            <button class="btn circular" aria-label={semana ? 'Semana siguiente' : 'Mes siguiente'}
                onclick={() => seleccion = semana ? sumar(seleccion,7) : cambiarMes(seleccion,1)}><ChevronRight size={17}/></button>
            {#if !movil.current || seleccion !== hoy}
                <button class="btn ghost volver" onclick={() => seleccion = hoy}>Hoy</button>
            {/if}
        </div>
        {#if semana && movil.current}
            <Calendario {fechas} {hoy} {seleccion} {semana} movil {porDia} {elegir} {abrir}/>
        {/if}
        <div class="filtros" role="group" aria-label="Tipos de actividad">
            {#each Object.entries(tipos) as [k, nombre]}
                <button data-grupo={k} aria-pressed={filtros[k]} onclick={() => filtros[k] = !filtros[k]}>
                    <span></span>{nombre}
                </button>
            {/each}
        </div>
    </div>
    {#if fallo}<p class="errline" role="alert">{fallo} <button class="btn ghost" onclick={changed}>Reintentar</button></p>{/if}

    <div class="contenido" class:mes class:lista={!mes && !semana} class:semana-pc={semana && !movil.current}>
        {#if mes || (semana && !movil.current)}
            <Calendario {fechas} {hoy} {seleccion} {semana} movil={movil.current} {porDia} {elegir} {abrir} agregar={semana ? nuevo : null}/>
            {#if mes && movil.current}
                <section class="panel quince" aria-label="Próximos 14 días">
                    <h2>{base14 === hoy ? 'Próximos 14 días' : 'Primeros 14 días del período'}</h2>
                    {#each quince as fecha (fecha)}
                        {@const items = porDia.get(fecha) || []}
                        <button class="q-dia" aria-label={fechaLarga(fecha) + ', ' + cuentaTexto(items.length)} onclick={() => elegir(fecha)}>
                            <span class="q-fecha"><small>{abreviado(fecha)}</small><b>{numero(fecha)}</b></span>
                            <span class="q-items">
                                {#each items.slice(0, 3) as e (e.type + e.id)}
                                    <span class="resto-item" data-grupo={grupo(e.type)}><i></i><span class="grow">{tituloDe(e, money)}</span></span>
                                {/each}
                                {#if items.length > 3}<span class="prox-nota">+{items.length - 3} más</span>{/if}
                            </span>
                        </button>
                    {:else}
                        <p class="muted small">Nada en los próximos 14 días.</p>
                    {/each}
                </section>
            {/if}
        {:else if semana}
            <div class="dias">
                {@render dia(seleccion, false, true, true)}
                <section class="panel resto">
                    <h2>Próximos días</h2>
                    <div class="proximos">
                        {#each proximos as fecha (fecha)}
                            {@const items = porDia.get(fecha) || []}
                            <button class="prox" class:libre={!items.length} data-hoy={fecha === hoy} onclick={() => elegir(fecha)}
                                aria-label="Ver el {fecha} · {items.length ? items.length + (items.length === 1 ? ' cosa' : ' cosas') : 'libre'}">
                                <span class="prox-fecha"><small>{abreviado(fecha)}</small><b>{numero(fecha)}</b></span>
                                {#each items.slice(0, 2) as e (e.type + e.id)}
                                    <span class="resto-item" data-grupo={grupo(e.type)}><i></i><span class="grow">{tituloDe(e, money)}</span></span>
                                {:else}
                                    <span class="prox-nota">Libre</span>
                                {/each}
                                {#if items.length > 2}<span class="prox-nota">+{items.length - 2} más</span>{/if}
                            </button>
                        {/each}
                    </div>
                </section>
            </div>
        {:else}
            <div class="dias">
                {#each lista as fecha (fecha)}
                    {@render dia(fecha)}
                {:else}
                    <p class="panel muted">{datos && !busqueda.trim() && Object.values(filtros).some(Boolean) ? 'Sin actividades este mes.' : vacio}</p>
                {/each}
            </div>
        {/if}
        <div class="lateral">
            {#if mes}{@render dia(seleccion, true, !movil.current)}{/if}
            {#if semana && !movil.current}
                <section class="panel esta">
                    <h2>Esta semana</h2>
                    {#each esta as fila (fila.grupo)}
                        <div class="esta-fila" data-grupo={fila.grupo}><i></i><span><b>{fila.cuenta}</b><small>{fila.texto}</small></span></div>
                    {:else}<p class="muted small">Activa un filtro para ver el resumen.</p>{/each}
                </section>
            {/if}
            <RecordatoriosHogar bind:this={panelHogar} data={hogar} completar={marcar} {ocupado} fallo={falloHogar}/>
        </div>
    </div>
    {#if datos?.alerts && filtros.task}
        <div class="alertas">
            {#each [['overdue','Vencidas','crit'],['today','Para hoy','warn'],['upcoming','Próximos 7 días','']] as [k,tituloAlerta,tono]}
                {@const tareas = datos.alerts[k]}
                <section class="panel">
                    <header><h2 class="grow">{tituloAlerta}</h2><span class="chip {tono}">{tareas.length}</span></header>
                    {#each tareas.slice(0,3) as tarea (tarea.id)}
                        <button onclick={() => irAlerta(tarea.due_date)}>
                            {tarea.title}<small>{tarea.project_name} · {day(tarea.due_date)}</small>
                        </button>
                    {:else}
                        <span class="muted small">Nada pendiente.</span>
                    {/each}
                </section>
            {/each}
        </div>
    {/if}

    {#if mostrarDia}
        <Modal title="Agenda del día" onclose={() => mostrarDia = false}>
            {@render dia(seleccion, false, true)}
            <div class="pie"><span class="grow"></span><button class="btn ghost" onclick={() => mostrarDia = false}>Cerrar</button></div>
        </Modal>
    {/if}
    {#if entrada}
        <Editor {entrada} cerrar={() => entrada = null} {guardado} {completar} {ocupado}/>
    {/if}
</div>

<style>
    .agenda :global([data-grupo="event"]) { --tono:var(--accent); }
    .agenda :global([data-grupo="task"]) { --tono:var(--crit); }
    .agenda :global([data-grupo="payment"]) { --tono:var(--warn); }
    .agenda :global([data-grupo="home"]) { --tono:var(--good); }
    .agenda, .contenido, .lateral, .dias { display:grid; grid-template-columns:minmax(0,1fr); align-items:start; gap:18px; }
    .lateral, .dias { gap:14px; }
    .cabecera, .controles, .periodo, .filtros { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
    h1 { font-size:34px; font-weight:700; margin-right:auto; letter-spacing:-.04em; line-height:1.2; }
    .seg { border-radius:999px; }
    .seg button { padding-block:6px; }
    .seg .on { font-weight:600; }
    .btn { font-weight:550; }
    .circular { width:36px; height:36px; padding:0; background:var(--surface-2); }
    .controles { justify-content:space-between; gap:16px; }
    .periodo { gap:12px; }
    .periodo b { text-align:center; font-size:18px; min-width:200px; letter-spacing:-.02em; }
    .periodo b::first-letter { text-transform:uppercase; }
    .volver { font-size:13px; padding-block:7px; }
    .filtros button { display:flex; align-items:center; justify-content:center; gap:6px; min-height:36px; padding:0 12px; font-weight:550; font-size:13px; border-radius:999px; background:color-mix(in srgb,var(--tono) 12%,transparent); border:1px solid color-mix(in srgb,var(--tono) 65%,transparent); cursor:pointer; }
    .filtros span { width:8px; height:8px; border-radius:50%; background:var(--tono); }
    .filtros button[aria-pressed="false"] { text-decoration:line-through; font-weight:400; color:var(--ink-3); border-color:var(--line-2); background:transparent; }
    .filtros button[aria-pressed="false"] span { background:var(--ink-3); }
    .alertas { display:grid; gap:var(--gap); grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr)); }
    .alertas .panel { gap:8px; }
    .alertas h2 { font-size:15px; }
    .alertas button { border:0; border-top:1px solid var(--line); text-align:left; background:none; min-height:44px; cursor:pointer; padding:6px 0; font-size:14px; overflow-wrap:anywhere; }
    .alertas button:hover { color:var(--accent-ink); }
    .alertas small { display:block; color:var(--ink-3); }
    @media(width >= 1024px) {
        .mes, .lista, .semana-pc { grid-template-columns:minmax(0,1fr) clamp(245px,29%,320px); }
    }
    .esta { gap:14px; } .esta h2, .resto h2 { margin:0; font-size:16px; }
    .esta-fila { display:flex; gap:12px; align-items:flex-start; }
    .esta-fila i, .resto-item i { width:8px; height:8px; border-radius:50%; background:var(--tono); flex:none; margin-top:6px; }
    .esta-fila span { display:grid; gap:2px; min-width:0; } .esta-fila b { font-size:14px; } .esta-fila small { font-size:12.5px; color:var(--ink-3); overflow-wrap:anywhere; }
    .resto { gap:12px; }
    .quince { display:grid; gap:8px; }
    .q-dia { display:grid; grid-template-columns:52px minmax(0,1fr); gap:10px; align-items:start; text-align:left; padding:8px 4px; border-top:1px solid var(--line); min-height:44px; }
    .q-fecha { display:grid; justify-items:center; } .q-fecha small { font-size:12px; color:var(--ink-3); } .q-fecha b { font-size:18px; }
    .q-items { display:grid; gap:3px; min-width:0; }
    .proximos { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    .prox { display:grid; align-content:start; gap:4px; min-width:0; min-height:86px; padding:10px 12px; border-radius:14px;
        border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink); font:inherit; text-align:left; cursor:pointer; }
    .prox:hover { border-color:var(--line-3); }
    .prox[data-hoy="true"] { border-color:color-mix(in srgb,var(--accent) 40%,transparent); }
    .prox-fecha { display:flex; align-items:baseline; gap:6px; }
    .prox-fecha small { font-size:12.5px; color:var(--ink-3); } .prox-fecha b { font-size:18px; }
    .prox[data-hoy="true"] .prox-fecha { color:var(--accent-ink); }
    .prox.libre .prox-fecha b { color:var(--ink-2); }
    .prox-nota { font-size:13px; color:var(--ink-3); }
    .resto-item { display:flex; align-items:flex-start; gap:8px; font-size:13px; line-height:1.3; min-width:0; }
    .resto-item i { margin-top:5px; }
    /* hasta dos líneas por actividad; el día completo se ve al tocar la tarjeta */
    .resto-item .grow { min-width:0; overflow:hidden; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; line-clamp:2; overflow-wrap:anywhere; }
    @media(820px <= width < 1024px) {
        .mes .lateral { grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr)); }
    }
    @media(width < 820px) {
        .agenda, .contenido { gap:14px; }
        .agenda { padding-inline:clamp(0px,calc((100vw - 344px) / 8),5px); }
        .cabecera { row-gap:12px; }
        h1 { font-size:30px; }
        .seg { order:2; }
        .circular, .nuevo { width:44px; height:44px; padding:0; }
        .periodo { width:100%; flex-wrap:nowrap; gap:6px; }
        .periodo b { flex:1; font-size:16px; min-width:0; }
        .volver { padding-inline:10px; }
        .controles { display:grid; grid-template-columns:minmax(0,1fr); gap:12px; }
        .filtros { gap:clamp(3px,2vw,8px); }
        .filtros button { min-height:44px; padding:0 clamp(6px,2.9vw,12px); }
    }
    @media(width < 385px) {
        .filtros { justify-content:space-between; gap:3px; }
        .filtros button { padding-inline:clamp(5px,calc((100vw - 280px) / 10),10px); font-size:12px; gap:4px; }
        .volver { padding-inline:6px; }
    }
</style>
