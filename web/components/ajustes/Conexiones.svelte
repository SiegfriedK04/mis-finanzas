<script>
    import { session, api, post, del, toast, changed } from '../../lib/api.svelte.js';
    import { ago } from '../../lib/fmt.js';

    let s = $state(null), ai = $state(null), g = $state({ user: '', appPassword: '' }), pw = $state({ current: '', password: '', password2: '' }), busy = $state('');
    const load = () => api('/api/settings').then(v => { s = v; }).catch(e => { failed = true; toast(e.message, true); });
    load();
    api('/api/ai/status').then(v => { ai = v; }).catch(e => { ai = { ok: false, detail: e.message }; });

    async function connect(e) {
        e.preventDefault(); busy = 'gmail';
        try { await post('/api/gmail', g); g = { user: '', appPassword: '' }; toast('Gmail conectado: revisando tus recibos…'); await load(); changed(); }
        catch (err) { toast(err.message, true); }
        busy = '';
    }
    async function disconnect() {
        if (!window.confirm('¿Desconectar Gmail? Los gastos que ya llegaron se quedan.')) { return; }
        await del('/api/gmail').catch(e => toast(e.message, true)); await load();
    }
    async function setting(body) { try { await post('/api/settings', body); await load(); } catch (e) { toast(e.message, true); } }
    async function sync(days) {
        busy = 'sync';
        try { const r = await post('/api/gmail/sync', days ? { days } : {}); toast(`Gmail: ${r.read} revisados, ${r.added} nuevos`); await load(); changed(); } catch (e) { toast(e.message, true); }
        busy = '';
    }
    async function changePw(e) {
        e.preventDefault();
        if (pw.password !== pw.password2) { toast('Las dos contraseñas nuevas no coinciden', true); return; }
        try { await post('/api/auth/password', { current: pw.current, password: pw.password }); pw = { current: '', password: '', password2: '' }; toast('Contraseña cambiada'); }
        catch (err) { toast(err.message, true); }
    }

    let failed = $state(false);
</script>

<nav class="row" aria-label="Otras conexiones">
    <a class="btn" href="#dispositivos">LG y Alexa</a>
    <a class="btn" href="#entretenimiento">Spotify</a>
    <a class="btn" href="#redes">Red y privacidad</a>
    <a class="btn" href="#administrador">Cuentas y servicios</a>
</nav>
{#if !s}
    {#if failed}<button class="btn" onclick={load}>Volver a cargar Gmail</button>{:else}<p role="status">Cargando Gmail…</p>{/if}
{:else}
    <section class="panel">
        <header><h2 class="grow">Gmail</h2>{#if s.gmail?.connected}<span class="chip good">Conectado: {s.gmail.user}</span>{/if}</header>
        {#if s.gmail?.connected}
            <p class="muted">Cada 30 minutos busca recibos, facturas y comprobantes nuevos en tu Gmail (solo lee: no borra ni mueve nada). Los que entiende quedan en <a href="#gastos">Gastos › Por revisar</a>.</p>
            <div class="tile small">
                Última revisión: <b>{ago(s.lastSync)}</b>
                {#if s.lastResult}· {s.lastResult.read} correos leídos, {s.lastResult.added} nuevos{s.lastResult.unread ? `, ${s.lastResult.unread} sin poder leer` : ''}{/if}
                {#if s.lastResult?.error}<p class="errline">{s.lastResult.error}</p>{/if}
            </div>
            {#if s.lastResult && !s.lastResult.error && s.lastResult.read === 0}
                <p class="tile small muted">La conexión funciona, pero no se encontraron recibos en los últimos {s.lastResult.days || 30} días. Puedes ampliar la búsqueda; los correos dudosos siempre quedarán pendientes de revisión.</p>
            {/if}
            <!-- 2×2 simétrico: revisar y desconectar arriba; ampliar la búsqueda abajo -->
            <div class="gmail-botones">
                <button class="btn primary" disabled={!!busy} onclick={() => sync()}>{busy === 'sync' ? 'Revisando…' : 'Revisar ahora'}</button>
                <button class="btn ghost danger" onclick={disconnect}>Desconectar</button>
                <button class="btn" disabled={!!busy} onclick={() => sync(90)} title="Buscar recibos de los últimos 90 días">Últimos 90 días</button>
                <button class="btn" disabled={!!busy} onclick={() => sync(365)} title="Buscar recibos del último año">Último año</button>
            </div>
            <label class="row check"><input type="checkbox" checked={s.autoConfirmExact} onchange={(e) => setting({ autoConfirmExact: e.currentTarget.checked })} />
                Confirmar solos los recibos exactos (facturas electrónicas de la DGI, Google Play, Stripe…). Los que lee la IA siempre esperan tu OK.</label>
        {:else}
            <ol class="steps">
                <li>Activa la <a href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noopener"><b>verificación en 2 pasos</b></a> en la misma cuenta de Gmail que conectarás.</li>
                <li>Abre <a href="https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fmyaccount.google.com%2Fapppasswords" target="_blank" rel="noopener">Contraseñas de aplicaciones</a>, elige expresamente esa cuenta, ponle de nombre "Casita Hub" y pulsa <b>Crear</b>.</li>
                <li>Google te muestra 16 letras en 4 grupos: cópialas aquí abajo. Es una clave solo para esta app; tu contraseña normal no se usa.</li>
            </ol>
            <p class="tile small muted"><b>Si Google indica que la opción no está disponible:</b> confirma que elegiste la cuenta correcta y que la verificación en 2 pasos ya quedó activada. Google no ofrece esta clave en cuentas administradas de trabajo o estudio, con Protección Avanzada o configuradas únicamente con llaves de seguridad.</p>
            <form class="fields" onsubmit={connect}>
                <label class="field">Tu Gmail<input type="email" bind:value={g.user} placeholder="tu.nombre@gmail.com" required autocomplete="off" /></label>
                <label class="field">Contraseña de aplicación<input type="password" bind:value={g.appPassword} placeholder="abcd efgh ijkl mnop" required autocomplete="off" /></label>
                <div class="field end"><button class="btn primary" disabled={!!busy}>{busy === 'gmail' ? 'Probando…' : 'Conectar'}</button></div>
            </form>
            <label class="field narrow">La primera vez, buscar recibos de los últimos
                <select value={String(s.firstDays)} onchange={(e) => setting({ firstDays: Number(e.currentTarget.value) })}>
                    {#each [7, 30, 60, 90, 180] as d (d)}<option value={String(d)}>{d} días</option>{/each}
                </select>
            </label>
        {/if}
    </section>

    <section class="panel">
        <header><h2 class="grow">Lectura de recibos</h2>{#if ai}<span class="chip {ai.ok ? 'good' : 'warn'}">{ai.ok ? 'Lista' : 'No disponible'}</span>{/if}</header>
        <p class="muted small">Las facturas electrónicas y los formatos conocidos se leen sin IA. El resto lo lee <b>{s.ai}</b>{ai ? `: ${ai.detail}` : '…'}. Si no está disponible, el recibo llega igual como borrador para completarlo a mano o leerlo después.</p>
    </section>
    {#if session.local && session.admin}<form class="panel" onsubmit={changePw}>
        <header><h2>Cambiar contraseña</h2></header>
        <label class="field">Contraseña actual<input type="password" bind:value={pw.current} required autocomplete="current-password" /></label>
        <label class="field">Nueva (8+ caracteres)<input type="password" bind:value={pw.password} required minlength="8" autocomplete="new-password" /></label>
        <label class="field">Repite la nueva<input type="password" bind:value={pw.password2} required autocomplete="new-password" /></label>
        <div class="row"><span class="grow"></span><button class="btn">Cambiar</button></div>
    </form>{/if}
{/if}

<style>
    .gmail-botones { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; width:min(100%,380px); margin-inline:auto; }
    .steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; color: var(--ink-2); }
    .check { align-items: flex-start; color: var(--ink-2); font-size: 14px; flex-wrap: nowrap; }
    .end { justify-content: flex-end; }
    .narrow { max-width: 320px; }
    .chip { white-space:normal; overflow-wrap:anywhere }
</style>
