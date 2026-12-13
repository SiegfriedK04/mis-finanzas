<script>
    import { onMount } from 'svelte';
    import { CircleCheck, CircleAlert, RefreshCw } from '@lucide/svelte';
    import { api, post } from '../lib/api.svelte.js';

    let report = $state(null), busy = $state(false), error = $state('');
    const date = new Intl.DateTimeFormat('es-PA', { timeZone: 'America/Panama', dateStyle: 'medium', timeStyle: 'short' });
    const checks = [
        ['stopped', 'Agregar descargas detenidas'],
        ['programsDisabled', 'Ejecución de programas desactivada'],
        ['exclusions', 'Exclusiones activas'],
    ];
    async function refresh(sweep = false) {
        busy = true;
        error = '';
        if (sweep) {
            try { await post('/api/media/sweep'); }
            catch { error = 'No se pudo completar la revisión.'; }
        }
        try { report = await api('/api/media/security'); }
        catch { report = null; error = 'Sin información de seguridad.'; }
        finally { busy = false; }
    }
    onMount(() => { refresh(); });
</script>

{#snippet entries(items)}
    {#each items as item}
        <article>
            <strong>{item.title ?? item.name}</strong>
            <div class="small">
                <b class:danger={item.state === 'rechazado'}>{item.state ?? 'En cuarentena'}</b>
                {#if item.date} · <time datetime={item.date}>{date.format(new Date(item.date))}</time>{/if}
            </div>
            <div class="small muted">{item.reason}</div>
        </article>
    {:else}
        <p class="muted small">Sin registros.</p>
    {/each}
{/snippet}

<section class="panel" aria-busy={busy}>
    <header>
        <h2 class="grow">Seguridad de descargas</h2>
        <button class="btn" disabled={busy} onclick={() => refresh(true)}>
            <RefreshCw size={16} />{busy ? 'Revisando…' : 'Revisar ahora'}
        </button>
    </header>
    {#if error}<p class="errline" role="alert">{error}</p>{/if}
    {#if report}
        {#if report.alerts.length}
            <div role="alert" class="danger">
                {#each report.alerts as alert}<p><CircleAlert size={16} /> {alert}</p>{/each}
            </div>
        {:else if !error}
            <strong class="safe" role="status"><CircleCheck size={16} /> Todo protegido</strong>
        {/if}
        <h3>Protecciones de qBittorrent</h3>
        {#if typeof report.protections === 'string'}
            <p class="muted">{report.protections}</p>
        {:else}
            <ul>
                {#each checks as [key, label]}
                    <li>
                        <span>{label}{key === 'exclusions' ? ' (' + report.protections.count + ')' : ''}</span>
                        {#if report.protections[key]}<b class="safe"><CircleCheck size={16} /> Sí</b>
                        {:else}<b class="danger"><CircleAlert size={16} /> No</b>{/if}
                    </li>
                {/each}
            </ul>
        {/if}
        <h3>Últimas revisiones</h3>
        {#if report.gate.items}{@render entries(report.gate.items.slice(0, 20))}
        {:else}<p class="muted">Sin información</p>{/if}
        <h3>Cuarentena</h3>
        {#if Array.isArray(report.quarantine)}{@render entries(report.quarantine)}
        {:else}<p class="muted">Sin información</p>{/if}
    {/if}
</section>

<style>
    header { display: flex; flex-wrap: wrap; gap: 10px; }
    button { min-height: 44px; }
    h3 { margin: 18px 0 6px; font-size: 1rem; }
    ul { margin: 0; padding: 0; }
    li { display: flex; justify-content: space-between; gap: 12px; }
    li b { white-space: nowrap; }
    article, li { border-top: 1px solid var(--line); padding: 9px 0; }
    .safe { color: var(--good-ink); }
    .danger { color: var(--crit-ink); }
    section :global(svg) { vertical-align: middle; }
</style>
