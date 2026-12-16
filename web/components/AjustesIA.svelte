<script>
    import { api, post, session, toast } from '../lib/api.svelte.js';
    import { ExternalLink, KeyRound, Cpu } from '@lucide/svelte';

    const providers = [
        { id: 'groq', name: 'Groq', url: 'https://console.groq.com/keys' },
        { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/keys' }
    ];
    const endpoint = '/api/ai/keys';
    let status = $state(null), busy = $state(''), failed = $state(false), retry = $state(0);
    let controller;
    // apodos y nombres de terceros que nunca salen por la ruta rápida (los nombres de los perfiles ya se ocultan solos)
    let names = $state(''), savingNames = $state(false), namesReady = $state(false), namesFailed = $state(false);
    async function loadNames() {
        namesFailed = false;
        try {
            const r = await api('/api/ai/private-names');
            names = r.names.join(', ');
            namesReady = true;
        } catch { namesFailed = true; }
    }
    if (session.admin) loadNames();
    // Modelo local (Ollama): apagado por defecto; si la ruta no existe (404), no se muestra
    let ollama = $state(null), guardandoOllama = $state(false);
    async function cargarOllama() {
        if (!session.admin) return;
        try { ollama = await api('/api/sistema/ollama'); } catch { ollama = null; }
    }
    async function cambiarOllama(activo) {
        guardandoOllama = true;
        try { ollama = { ...ollama, ...(await api('/api/sistema/ollama', { method: 'PUT', body: { activo } })) }; }
        catch (e) { toast(e.message || 'No se pudo cambiar el modelo local.', true); await cargarOllama(); }
        guardandoOllama = false;
    }
    cargarOllama();
    async function saveNames(event) {
        event.preventDefault();
        if (savingNames || !namesReady) return;
        savingNames = true;
        try {
            const r = await post('/api/ai/private-names', { names: names.split(/[,\n]/).map(x => x.trim()).filter(Boolean) });
            names = r.names.join(', ');
            toast(r.names.length ? 'Nombres guardados' : 'Lista vacía guardada');
        } catch (e) { toast(e.message, true); } finally { savingNames = false; }
    }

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
    <nav class="row" aria-label="Actividad de IA">
        <a class="btn" href="#equipo-ai">Equipo AI</a>
        <a class="btn" href="#uso-ia">Uso de IA</a>
    </nav>
    {#if ollama}
        <section class="panel keys">
            <header><Cpu size={18}/><h2>Modelo local (Ollama)</h2></header>
            <p class="muted small">{ollama.activo ? 'Encendido: responde las preguntas abiertas y usa la tarjeta gráfica.' : 'Apagado: libera la tarjeta gráfica. Las preguntas abiertas van primero a Claude Haiku y, si no responde, a Codex Luna.'}</p>
            <label class="ollama"><input type="checkbox" role="switch" checked={!!ollama.activo} disabled={guardandoOllama} onchange={(e) => cambiarOllama(e.currentTarget.checked)} />{ollama.activo ? 'Encendido' : 'Apagado'}</label>
        </section>
    {/if}
    <section class="panel keys">
        <header><KeyRound size={18}/><h2>Claves de modelos rápidos</h2></header>
        <p class="muted small">Estos modelos solo reciben preguntas generales: las que necesitan datos de la casa se responden en esta PC. Antes de enviar, la app quita nombres, correos, enlaces y números largos. Las cifras y la moneda que escribas se mantienen.</p>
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
<section class="panel keys">
    <header><KeyRound size={18}/><h2>Nombres que nunca salen</h2></header>
    <p class="muted small">Tu nombre, el de Stephany y cómo les llama el asistente ya se ocultan antes de usar un modelo rápido. Agrega apodos o personas que también deban ocultarse, separados por comas (al menos 3 letras).</p>
    {#if namesFailed}
        <p role="alert">No se pudieron consultar los nombres privados.</p>
        <button class="btn" onclick={loadNames}>Reintentar</button>
    {:else if !namesReady}
        <p role="status">Cargando nombres…</p>
    {:else}
    <form onsubmit={saveNames}>
        <input bind:value={names} aria-label="Apodos y nombres privados" placeholder="Steph, Gabo, Mamá Rosa" maxlength="1200" disabled={savingNames}/>
        <button class="btn primary sm" disabled={savingNames}>{savingNames ? 'Guardando…' : 'Guardar'}</button>
    </form>
    {/if}
</section>
{/if}

<style>
    .keys { container-type:inline-size; overflow-wrap:anywhere }
    .ollama { display:flex; align-items:center; gap:10px; cursor:pointer; min-height:44px; font-size:14px }
    .ollama input { width:18px; height:18px; accent-color:var(--accent); flex:none; margin:0 }
    .provider { display:grid; gap:8px; border-top:1px solid var(--line-2); padding-top:14px }
    .info,form,a { display:flex; flex-wrap:wrap; align-items:center; gap:8px }
    .info a { color:var(--accent-ink); margin-left:auto; gap:4px; min-height:44px }
    .configured { color:var(--good-ink) }
    input { min-width:0; flex:1 1 160px }
    code { background:var(--surface-2); padding:2px 5px; border-radius:5px }
    @container (max-width:390px) {
        .info span { order:1; width:100% }
        input { flex-basis:100% }
        .btn { flex:1 }
    }
</style>
