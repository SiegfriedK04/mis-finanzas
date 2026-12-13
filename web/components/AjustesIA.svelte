<script>
    import { api, post, session, toast } from '../lib/api.svelte.js';
    import { ExternalLink, KeyRound } from '@lucide/svelte';

    const providers = [
        { id: 'cerebras', name: 'Cerebras', url: 'https://cloud.cerebras.ai' },
        { id: 'groq', name: 'Groq', url: 'https://console.groq.com/keys' },
        { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/keys' }
    ];
    const endpoint = '/api/ai/keys';
    let status = $state(null), busy = $state(''), failed = $state(false), retry = $state(0);
    let controller;

    $effect(() => {
        retry;
        status = null;
        failed = false;
        busy = '';
        if (!session.admin) return;
        controller = new AbortController();
        const { signal } = controller;
        api(endpoint, { signal }).then(result => {
            if (!signal.aborted) status = result;
        }).catch(() => { if (!signal.aborted) failed = true; });
        return () => controller.abort();
    });

    async function update({ id, name }, input) {
        if (!session.admin || busy) return;
        if (input && !input.value.trim()) {
            toast('Escribe una clave para ' + name, true);
            return;
        }
        if (!input && !confirm(`¿Quitar la clave de ${name} guardada en la app?`)) return;
        const { signal } = controller;
        busy = id;
        try {
            const request = input
                ? post(endpoint, { id, key: input.value.trim() }, { signal })
                : api(endpoint, { method: 'DELETE', body: { id }, signal });
            if (input) input.value = '';
            const result = await request;
            if (signal.aborted) return;
            status = result;
            toast(`Clave de ${name} ${input ? 'guardada' : 'eliminada'}`);
        } catch {
            if (!signal.aborted) toast(`No se pudo ${input ? 'guardar' : 'quitar'} la clave de ${name}.`, true);
        } finally {
            if (!signal.aborted) busy = '';
        }
    }
</script>

{#if session.admin}
    <section class="panel keys">
        <header><KeyRound size={18}/><h2>Claves de modelos rápidos</h2></header>
        <p class="muted small">Estos modelos solo reciben preguntas generales. La app bloquea montos, nombres, agenda, tareas, equipos y red antes de enviarlas.</p>
        {#if failed}
            <p role="alert">No se pudo consultar el estado de las claves.</p>
            <button type="button" class="btn ghost" onclick={() => retry++}>Reintentar</button>
        {:else if !status}
            <p class="muted small" role="status">Consultando proveedores…</p>
        {:else}
            {#each providers as provider (provider.id)}
                {@const source = status[provider.id].source}
                <div class="provider">
                    <div class="info">
                        <b>{provider.name}</b>
                        <span class="small muted" class:configured={status[provider.id].configured}>
                            {source === 'secrets' ? 'Configurada en .secrets' : source === 'app' ? 'Configurada en la app' : 'Sin configurar'}
                        </span>
                        <a class="small" href={provider.url} target="_blank" rel="noreferrer" aria-label={'Crear clave de ' + provider.name}>
                            Crear clave <ExternalLink size={13}/>
                        </a>
                    </div>
                    {#if provider.id === 'cerebras'}
                        <p class="muted small">Prueba de 30 días, sin plan gratuito permanente</p>
                    {/if}
                    {#if source === 'secrets'}
                        <p class="small">Para cambiar esta clave, ejecuta <code>npm run secreto</code> en PowerShell.</p>
                    {:else}
                        <form onsubmit={event => {
                            event.preventDefault();
                            update(provider, event.currentTarget.elements.namedItem('key'));
                        }}>
                            <input name="key" type="password" autocomplete="off" required disabled={!!busy}
                                aria-label={'Clave de ' + provider.name} placeholder={source === 'app' ? 'Nueva clave' : 'Pega la clave'}/>
                            <button class="btn primary sm" disabled={!!busy}>{busy === provider.id ? 'Procesando…' : 'Guardar'}</button>
                            {#if source === 'app'}
                                <button type="button" class="btn ghost danger sm" disabled={!!busy} onclick={() => update(provider)}>Quitar</button>
                            {/if}
                        </form>
                    {/if}
                </div>
            {/each}
        {/if}
    </section>
{/if}

<style>
    .keys { container-type:inline-size; overflow-wrap:anywhere }
    .provider { display:grid; gap:8px; border-top:1px solid var(--line-2); padding-top:14px }
    .info,form,a { display:flex; flex-wrap:wrap; align-items:center; gap:8px }
    a { color:var(--accent-ink); margin-left:auto; gap:4px }
    .configured { color:var(--good-ink) }
    input { min-width:0; flex:1 1 160px }
    code { background:var(--surface-2); padding:2px 5px; border-radius:5px }
    @container (max-width:390px) {
        .info span { order:1; width:100% }
        input { flex-basis:100% }
        .btn { flex:1 }
    }
</style>
