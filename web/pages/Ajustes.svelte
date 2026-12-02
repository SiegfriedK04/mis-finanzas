<script>
    import { api, post, del, toast, changed } from '../lib/api.svelte.js';
    import { ago } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';

    let s = $state(null), ai = $state(null), g = $state({ user: '', appPassword: '' }), pw = $state({ current: '', password: '', password2: '' }), busy = $state('');
    const load = () => api('/api/settings').then(v => { s = v; }).catch(e => toast(e.message, true));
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
</script>

<Head title="Ajustes" eyebrow={s ? `Usuario: ${s.user}` : ''} />

{#if s}
<div class="cols">
    <section class="panel">
        <header><h2 class="grow">Gmail</h2>{#if s.gmail?.connected}<span class="chip good">Conectado: {s.gmail.user}</span>{/if}</header>
        {#if s.gmail?.connected}
            <p class="muted">Cada 30 minutos busca recibos, facturas y comprobantes nuevos en tu Gmail (solo lee: no borra ni mueve nada). Los que entiende quedan en <a href="#gastos">Gastos › Por revisar</a>.</p>
            <div class="tile small">
                Última revisión: <b>{ago(s.lastSync)}</b>
                {#if s.lastResult}· {s.lastResult.read} correos leídos, {s.lastResult.added} nuevos{s.lastResult.unread ? `, ${s.lastResult.unread} sin poder leer` : ''}{/if}
                {#if s.lastResult?.error}<p class="errline">{s.lastResult.error}</p>{/if}
            </div>
            <div class="row">
                <button class="btn primary" disabled={!!busy} onclick={() => sync()}>{busy === 'sync' ? 'Revisando…' : 'Revisar ahora'}</button>
                <button class="btn" disabled={!!busy} onclick={() => sync(90)}>Buscar los últimos 90 días</button>
                <span class="grow"></span>
                <button class="btn ghost danger" onclick={disconnect}>Desconectar</button>
            </div>
            <label class="row check"><input type="checkbox" checked={s.autoConfirmExact} onchange={(e) => setting({ autoConfirmExact: e.currentTarget.checked })} />
                Confirmar solos los recibos exactos (facturas electrónicas de la DGI, Google Play, Stripe…). Los que lee la IA siempre esperan tu OK.</label>
        {:else}
            <ol class="steps">
                <li>Activa la <b>verificación en 2 pasos</b> de tu cuenta de Google, si no la tienes.</li>
                <li>Abre <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a>, ponle de nombre "Mis Finanzas" y dale a <b>Crear</b>.</li>
                <li>Google te muestra 16 letras en 4 grupos: cópialas aquí abajo. Es una clave solo para esta app; tu contraseña normal no se usa.</li>
            </ol>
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

    <div class="side">
        <section class="panel">
            <header><h2 class="grow">Lectura de recibos</h2>{#if ai}<span class="chip {ai.ok ? 'good' : 'warn'}">{ai.ok ? 'Lista' : 'No disponible'}</span>{/if}</header>
            <p class="muted small">Las facturas electrónicas y los formatos conocidos se leen sin IA. El resto lo lee <b>{s.ai}</b>{ai ? `: ${ai.detail}` : '…'}. Si no está disponible, el recibo llega igual como borrador para completarlo a mano o leerlo después.</p>
        </section>
        <form class="panel" onsubmit={changePw}>
            <header><h2>Cambiar contraseña</h2></header>
            <label class="field">Contraseña actual<input type="password" bind:value={pw.current} required autocomplete="current-password" /></label>
            <label class="field">Nueva (8+ caracteres)<input type="password" bind:value={pw.password} required minlength="8" autocomplete="new-password" /></label>
            <label class="field">Repite la nueva<input type="password" bind:value={pw.password2} required autocomplete="new-password" /></label>
            <div class="row"><span class="grow"></span><button class="btn">Cambiar</button></div>
        </form>
    </div>
</div>
{/if}

<style>
    .cols { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--gap); align-items: start; }
    .side { display: flex; flex-direction: column; gap: var(--gap); }
    @media (max-width: 1000px) { .cols { grid-template-columns: 1fr; } }
    .steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; color: var(--ink-2); }
    .check { align-items: flex-start; color: var(--ink-2); font-size: 14px; flex-wrap: nowrap; }
    .end { justify-content: flex-end; }
    .narrow { max-width: 320px; }
</style>
