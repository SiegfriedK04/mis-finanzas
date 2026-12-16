<script>
    // Equipos en la red: siempre visibles, con renombrar en línea.
    import { onMount } from 'svelte';
    import { Network, RefreshCw, Smartphone } from '@lucide/svelte';
    import { api, post, toast } from '../../lib/api.svelte.js';
    import { ago } from '../../lib/fmt.js';

    let data = $state(null), busy = $state(false), error = $state(''), editando = $state(''), nombre = $state('');
    const ordenados = $derived([...(data?.equipos || [])].sort((a, b) => (b.presente - a.presente) || ((b.ultimaVez || 0) - (a.ultimaVez || 0))));
    async function cargar(fresco = false) {
        if (busy) return;
        busy = true;
        try { data = await api('/api/red/equipos' + (fresco ? '?fresco=1' : '')); error = ''; }
        catch (e) { error = e.message; } finally { busy = false; }
    }
    async function guardar(e, eq) {
        e.preventDefault();
        if (busy) return;
        busy = true;
        try {
            const r = await post('/api/red/equipos/nombre', { key: eq.key, name: nombre.trim() });
            if (r?.equipos) data = { ...data, equipos: r.equipos };
            editando = ''; toast(nombre.trim() ? 'Nombre guardado' : 'Nombre quitado');
        } catch (err) { toast(err.message, true); } finally { busy = false; }
    }
    onMount(() => cargar());
</script>

<section class="panel">
    <div class="cab">
        <h2><Network size={19} /> Equipos en la red{data ? ' · ' + data.equipos.filter(e => e.presente).length + ' conectados' : ''}</h2>
        <button class="btn ghost" disabled={busy} onclick={() => cargar(true)}><RefreshCw size={15} />{busy ? 'Buscando…' : 'Volver a buscar'}</button>
    </div>
    {#if error}<p class="muted" role="alert">{error}</p>{/if}
    {#if data && !data.lanAvailable}<p class="muted small">Windows no pudo consultar la red local. Se muestran los equipos vistos antes.</p>{/if}
    {#each ordenados as eq (eq.key)}
        <div class="eq">
            <div class="id">
                <b>{eq.name || 'Sin nombre'}</b>{#if eq.detectado}<small class="detectado" title="Nombre que dio el propio equipo. Puedes cambiarlo con Renombrar.">detectado</small>{/if}
                <small>{eq.ip} · <span class:on={eq.presente}>{eq.presente ? 'Conectado ahora' : 'Visto ' + ago(eq.ultimaVez)}</span></small>
                {#if eq.nuevo || eq.privada}
                    <span class="marcas">
                        {#if eq.nuevo}<span class="marca nuevo">Nuevo</span>{/if}
                        {#if eq.privada}<span class="marca"><Smartphone size={12} />Dirección privada (teléfono o tableta)</span>{/if}
                    </span>
                {/if}
            </div>
            {#if editando === eq.key}
                <form class="ren" onsubmit={e => guardar(e, eq)}>
                    <input bind:value={nombre} maxlength="48" placeholder="Nombre del equipo" aria-label="Nombre del equipo" />
                    <button class="btn primary" disabled={busy}>Guardar</button>
                    <button type="button" class="btn ghost" onclick={() => { editando = ''; }}>Cancelar</button>
                </form>
            {:else}
                <button class="btn ghost" onclick={() => { editando = eq.key; nombre = eq.name || ''; }}>Renombrar</button>
            {/if}
        </div>
    {:else}{#if data}<p class="muted">No se detectaron equipos.</p>{:else if !error}<p class="muted">Buscando equipos…</p>{/if}{/each}
    <p class="muted small">Los nombres son los mismos que usa AdGuard.</p>
</section>

<style>
    .detectado { margin-left:6px; font-size:11px; font-weight:500; color:var(--ink-3); background:var(--surface-3, var(--surface-2)); border-radius:6px; padding:1px 6px; }
    .cab { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 1rem; }
    .cab .btn, .eq .btn { min-height: 44px; }
    .eq { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 12px 0; border-top: 1px solid var(--line); }
    .id { flex: 1 1 220px; display: grid; gap: 3px; min-width: 0; overflow-wrap: anywhere; }
    .id small { color: var(--ink-3); } .on { color: var(--good-ink); }
    .marcas { display: flex; flex-wrap: wrap; gap: 6px; }
    .marca { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; padding: 2px 8px; border-radius: 99px; background: var(--surface-3); color: var(--ink-2); }
    .marca.nuevo { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
    .ren { display: flex; flex-wrap: wrap; gap: 8px; flex: 1 1 280px; } .ren input { flex: 1 1 160px; min-width: 0; min-height: 44px; }
</style>
