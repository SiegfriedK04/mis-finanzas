<script>
    import Head from '../components/Head.svelte';
    import { api, session, toast } from '../lib/api.svelte.js';
    import { Activity, CircleAlert, Cloud, Copy, Globe, Lock, RefreshCw } from '@lucide/svelte';

    const modules = {
        asistente: 'Asistente', resumen: 'Resumen', ingresos: 'Ingresos', gastos: 'Gastos',
        presupuesto: 'Presupuesto', compras: 'Compras', agenda: 'Agenda', proyectos: 'Proyectos'
    };
    const tasks = { chat: 'Chat', daily: 'Resumen diario', weekly: 'Resumen semanal', analyze: 'Analizar con IA' };
    const metrics = [
        { id: 'calls', label: 'Llamadas', icon: Activity },
        { id: 'private', label: 'Locales y de suscripción', icon: Activity },
        { id: 'external', label: 'Rápidas', icon: Globe },
        { id: 'failed', label: 'Fallidas', icon: CircleAlert }
    ];
    const labels = { local: 'Privado · local', cli: 'Nube (suscripción)', fast: 'Rápido · sin datos de la app' };
    const name = (names, value) => Object.hasOwn(names, value) ? names[value] : value;
    const seconds = ms => (ms / 1000).toFixed(1) + ' s';
    let days = $state(30), all = $state(true), refresh = $state(0);
    let report = $state(null), routes = $state(null), error = $state('');
    let household = $derived(session.admin && all);

    $effect(() => {
        refresh;
        const controller = new AbortController();
        const { signal } = controller;
        report = routes = null;
        error = '';
        Promise.all([
            api('/api/ai/usage?days=' + days + (household ? '' : '&all=0'), { signal }),
            api('/api/ai/routes', { signal })
        ]).then(([usage, active]) => {
            if (signal.aborted) return;
            report = usage;
            routes = { local: active.local.ready ? active.local.name : null, cli: active.cli, fast: active.fast };
        }).catch(e => { if (!signal.aborted) error = e.message; });
        return () => controller.abort();
    });

    async function copyReport() {
        const lines = [
            `Uso de IA · Últimos ${report.days} días · ${household ? 'Toda la casa' : 'Solo yo'}`,
            ...metrics.map(m => m.label + ': ' + report.totals[m.id]),
            '',
            'Módulo | Tarea | Proveedor | Ruta | Llamadas | Fallidas | Tiempo promedio',
            ...report.rows.map(r => [name(modules, r.module), name(tasks, r.task), r.provider,
                labels[r.route] || r.label, r.calls, r.failed, seconds(r.avg_ms)].join(' | '))
        ];
        try {
            await navigator.clipboard.writeText(lines.join('\n'));
            toast('Reporte copiado');
        } catch {
            toast('No se pudo copiar el reporte. Revisa el permiso del portapapeles.', true);
        }
    }
</script>

<Head title="Uso de IA" eyebrow="Actividad y privacidad">
    <button class="btn ghost" disabled={!report} onclick={copyReport}><Copy size={16}/> Copiar reporte</button>
</Head>
<div class="usage">
    <div class="filters">
        <div class="seg" role="group" aria-label="Período">
            {#each [7, 30, 90] as n}
                <button class:on={days === n} aria-pressed={days === n} onclick={() => days = n}>{n} días</button>
            {/each}
        </div>
        {#if session.admin}
            <div class="seg" role="group" aria-label="Perfiles incluidos">
                {#each [true, false] as option}
                    <button class:on={all === option} aria-pressed={all === option} onclick={() => all = option}>
                        {option ? 'Toda la casa' : 'Solo yo'}
                    </button>
                {/each}
            </div>
        {/if}
    </div>
    {#if error}
        <div class="panel" role="alert">
            <p>No se pudo cargar el reporte. {error}</p>
            <button class="btn" onclick={() => refresh++}><RefreshCw size={16}/> Reintentar</button>
        </div>
    {:else if !report}
        <p class="muted" role="status">Cargando actividad…</p>
    {:else}
        <section aria-label="Totales">
            <div class="metrics">
                {#each metrics as m}
                    <div class="panel metric" class:external={m.id === 'external'}>
                        <span class="small"><m.icon size={16}/> {m.label}</span>
                        <strong>{report.totals[m.id].toLocaleString('es-PA')}</strong>
                    </div>
                {/each}
            </div>
            <p class="small note">Las llamadas rápidas no incluyen datos guardados en la app. Las de suscripción pueden enviar datos a Anthropic u OpenAI.</p>
        </section>
        <section class="panel">
            <h2>Rutas activas</h2>
            <div class="routes">
                {#each Object.entries(labels) as [id, label]}
                    <div class="tile">
                        <span class="small muted">{label}</span>
                        <div class="provider">
                            {#if routes[id]}<b>{routes[id]}</b><span class="small active">Activo</span>
                            {:else}<b>Sin configurar</b>{/if}
                        </div>
                    </div>
                {/each}
            </div>
        </section>
        <section class="panel">
            <h2>Actividad por módulo y tarea</h2>
            {#if report.rows.length}
                <table aria-label="Detalle de llamadas">
                    <thead><tr>
                        <th>Módulo</th><th>Tarea</th><th>Proveedor</th><th>Ruta</th>
                        <th>Llamadas</th><th>Fallidas</th><th>Promedio</th>
                    </tr></thead>
                    <tbody>
                        {#each report.rows as row}
                            <tr>
                                <td data-label="Módulo"><b>{name(modules, row.module)}</b></td>
                                <td data-label="Tarea">{name(tasks, row.task)}</td>
                                <td data-label="Proveedor">{row.provider}</td>
                                <td data-label="Ruta">
                                    <span class="badge" class:external={row.route === 'fast'}>
                                        {#if row.route === 'cli'}<Cloud size={13}/>{:else if row.route === 'fast'}<Globe size={13}/>{:else}<Lock size={13}/>{/if}
                                        {labels[row.route] || row.label}
                                    </span>
                                </td>
                                <td data-label="Llamadas">{row.calls}</td>
                                <td data-label="Fallidas">{row.failed}</td>
                                <td data-label="Promedio">{seconds(row.avg_ms)}</td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            {:else}
                <p class="muted">Todavía no hay llamadas en este período. Prueba con más días o vuelve después de usar el asistente.</p>
            {/if}
        </section>
    {/if}
</div>

<style>
    .usage { container-type:inline-size; display:grid; grid-template-columns:minmax(0,1fr); gap:var(--gap); overflow-wrap:anywhere; font-variant-numeric:tabular-nums }
    .filters,.provider { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px }
    .metrics,.routes { display:grid; gap:10px; grid-template-columns:repeat(4,minmax(0,1fr)) }
    .metric { gap:6px }
    .metric span,.badge { display:inline-flex; align-items:center; gap:6px }
    .metric:not(.external) span { color:var(--ink-2) }
    strong { font-size:28px; font-weight:550 }
    .note { margin-top:10px; color:var(--accent-ink) }
    .routes { grid-template-columns:repeat(3,minmax(0,1fr)) }
    .provider { margin-top:6px }
    .active,.badge { color:var(--good-ink) }
    .badge { border-radius:14px; font-size:12px; padding:5px 9px; background:color-mix(in srgb,var(--good) 10%,transparent) }
    .badge :global(svg) { flex:none }
    .external { color:var(--accent-ink); background:var(--accent-soft) }
    table { width:100%; border-collapse:collapse; font-size:13px }
    th,td { padding:11px 6px; text-align:left; border-bottom:1px solid var(--line-2) }
    th { color:var(--ink-2); font-weight:500 }
    th:nth-last-child(-n+3),td:nth-last-child(-n+3) { text-align:right }
    @container (max-width:820px) {
        table,tbody { display:grid; gap:10px; grid-template-columns:minmax(0,1fr) }
        thead { display:none }
        tr { display:block; padding:10px 12px; background:var(--surface-2); border-radius:14px }
        td { display:flex; align-items:center; justify-content:space-between; text-align:right; gap:10px; padding:6px 0; border:none }
        td::before { content:attr(data-label); color:var(--ink-2); flex:none }
    }
    @container (max-width:650px) {
        .metrics { grid-template-columns:repeat(2,minmax(0,1fr)) }
        .routes { grid-template-columns:minmax(0,1fr) }
        .seg { width:100% }
        .seg button { flex:1 }
    }
</style>
