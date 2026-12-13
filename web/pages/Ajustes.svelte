<script>
    import Perfiles from "../components/Perfiles.svelte";
    import AjustesIA from "../components/AjustesIA.svelte";
    import AtajosIphone from "../components/AtajosIphone.svelte";
    import AjustesAvisos from "../components/AjustesAvisos.svelte";
    import { session, api, post, del, toast, changed } from '../lib/api.svelte.js';
    import { ago } from '../lib/fmt.js';
    import { appearance, applyAppearance, resetAppearance, isHex } from '../lib/appearance.svelte.js';
    import { Sun, Moon, RotateCcw, UserRound, Palette, KeyRound, Smartphone, Mail, Bell } from '@lucide/svelte';
    import Head from '../components/Head.svelte';

    let s = $state(null), ai = $state(null), g = $state({ user: '', appPassword: '' }), pw = $state({ current: '', password: '', password2: '' }), busy = $state('');
    let primaryInput = $state(appearance.primary), secondaryInput = $state(appearance.secondary);
    const palettes = [
        { name: 'Apple', primary: '#007aff', secondary: '#34c759' },
        { name: 'Índigo', primary: '#5856d6', secondary: '#ff2d55' },
        { name: 'Violeta', primary: '#af52de', secondary: '#ff9500' },
        { name: 'Océano', primary: '#0077b6', secondary: '#00b4d8' },
    ];
    const load = () => api('/api/settings').then(v => { s = v; }).catch(e => toast(e.message, true));
    if(session.integrations)load();
    if(session.integrations)api('/api/ai/status').then(v => { ai = v; }).catch(e => { ai = { ok: false, detail: e.message }; });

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
    function palette(primary, secondary) {
        primaryInput = primary; secondaryInput = secondary; applyAppearance({ primary, secondary });
    }
    function typed(which, value) {
        if (which === 'primary') { primaryInput = value; } else { secondaryInput = value; }
        if (isHex(value)) { applyAppearance({ [which]: value }); }
    }
    // índice de la página: salta a cada grupo sin cambiar la dirección (la dirección elige la sección)
    const groups = $derived([
        { id: 'aj-perfil', label: 'Perfil y hogar', icon: UserRound },
        { id: 'aj-avisos', label: 'Avisos y resumen', icon: Bell },
        { id: 'aj-apariencia', label: 'Apariencia', icon: Palette },
        { id: 'aj-ia', label: 'Modelos de IA', icon: KeyRound },
        { id: 'aj-iphone', label: 'iPhone y Atajos', icon: Smartphone },
        ...(s && session.integrations ? [{ id: 'aj-correo', label: 'Correo y cuenta', icon: Mail }] : []),
    ]);
    let current = $state('aj-perfil');
    function go(id) { current = id; document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    function restore() { resetAppearance(); primaryInput = appearance.primary; secondaryInput = appearance.secondary; toast('Apariencia original restaurada'); }
</script>

<Head title="Ajustes" eyebrow={session.user} />
<div class="settings">
<nav class="index" aria-label="Partes de Ajustes">
    {#each groups as item (item.id)}<button class:on={current === item.id} onclick={() => go(item.id)}><item.icon size={16} />{item.label}</button>{/each}
</nav>
<div class="stack">
<div class="group" id="aj-perfil"><Perfiles/></div>
<div class="group" id="aj-avisos"><AjustesAvisos/></div>
<div class="group" id="aj-apariencia">
<section class="panel appearance">
    <header><div class="grow"><h2>Apariencia</h2><p class="muted small">Elige el tema y adapta los colores principales de toda la aplicación.</p></div><button class="btn ghost sm" onclick={restore}><RotateCcw size={15} />Restaurar</button></header>
    <div class="appearance-grid">
        <div class="choice">
            <span class="eyebrow">Tema</span>
            <div class="themes" role="group" aria-label="Tema visual">
                <button class:on={appearance.mode === 'light'} onclick={() => applyAppearance({ mode: 'light' })}><span class="theme-icon light"><Sun size={16} /></span><b>Claro</b><small>Fondo blanco</small></button>
                <button class:on={appearance.mode === 'dark'} onclick={() => applyAppearance({ mode: 'dark' })}><span class="theme-icon dark"><Moon size={16} /></span><b>Oscuro</b><small>Menos brillo</small></button>
            </div>
        </div>
        <div class="choice">
            <span class="eyebrow">Paletas rápidas</span>
            <div class="presets">
                {#each palettes as p (p.name)}
                    <button class:active={appearance.primary === p.primary && appearance.secondary === p.secondary} onclick={() => palette(p.primary, p.secondary)} title={`Usar paleta ${p.name}`}>
                        <span class="swatches"><i style={`background:${p.primary}`}></i><i style={`background:${p.secondary}`}></i></span>{p.name}
                    </button>
                {/each}
            </div>
        </div>
        <div class="choice custom">
            <span class="eyebrow">Colores personalizados</span>
            <div class="color-fields">
                <label class="field">Color principal<div class="color-row"><input type="color" value={appearance.primary} oninput={(e) => palette(e.currentTarget.value, appearance.secondary)} /><input value={primaryInput} onchange={(e) => typed('primary', e.currentTarget.value)} maxlength="7" class:invalid={!isHex(primaryInput)} aria-label="Código hexadecimal principal" /></div></label>
                <label class="field">Color complementario<div class="color-row"><input type="color" value={appearance.secondary} oninput={(e) => palette(appearance.primary, e.currentTarget.value)} /><input value={secondaryInput} onchange={(e) => typed('secondary', e.currentTarget.value)} maxlength="7" class:invalid={!isHex(secondaryInput)} aria-label="Código hexadecimal complementario" /></div></label>
            </div>
        </div>
        <div class="preview" style={`--p:${appearance.primary};--s:${appearance.secondary}`}>
            <span class="eyebrow">Vista previa</span><div class="preview-card"><span class="preview-logo">C</span><div class="grow"><b>Casita Hub</b><div class="preview-bar"><i></i></div></div><button>Acción</button></div>
        </div>
    </div>
</section>
</div>
<div class="group" id="aj-ia"><AjustesIA/></div>
<div class="group" id="aj-iphone"><AtajosIphone/></div>
{#if s && session.integrations}
<div class="cols group" id="aj-correo">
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
            <div class="row">
                <button class="btn primary" disabled={!!busy} onclick={() => sync()}>{busy === 'sync' ? 'Revisando…' : 'Revisar ahora'}</button>
                <button class="btn" disabled={!!busy} onclick={() => sync(90)}>Buscar los últimos 90 días</button>
                <button class="btn" disabled={!!busy} onclick={() => sync(365)}>Buscar el último año</button>
                <span class="grow"></span>
                <button class="btn ghost danger" onclick={disconnect}>Desconectar</button>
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

    <div class="side">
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
    </div>
</div>
{/if}
</div>
</div>


<style>
    .settings { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 26px; align-items: start; }
    .index { position: sticky; top: 24px; display: flex; flex-direction: column; gap: 2px; }
    .index button { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border: 0; border-radius: 10px; background: none; color: var(--ink-2); cursor: pointer; text-align: left; font-size: 14px; }
    .index button:hover { background: var(--surface-2); color: var(--ink); }
    .index button.on { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
    .stack { display: flex; flex-direction: column; gap: var(--gap); min-width: 0; }
    .group { display: flex; flex-direction: column; gap: var(--gap); scroll-margin-top: 20px; min-width: 0; }
    .group :global(> .panel), .group :global(> section), .group :global(> form) { margin: 0 !important; }
    @media (max-width: 900px) {
        .settings { grid-template-columns: minmax(0, 1fr); gap: 14px; }
        .index { position: static; flex-direction: row; flex-wrap: wrap; gap: 6px; padding: 4px 0 8px; }
        .index button { flex: none; padding: 7px 12px; border-radius: 999px; border: 1px solid var(--line-2); font-size: 13px; }
    }
    .appearance header p { margin: 3px 0 0; }
    .appearance-grid { display: grid; grid-template-columns: 1.1fr 1.2fr 1.4fr 1.2fr; gap: 18px; align-items: stretch; }
    .choice { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
    .themes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .themes button, .presets button { border: 1px solid var(--line-2); background: var(--surface-2); color: var(--ink); border-radius: 13px; cursor: pointer; }
    .themes button { padding: 10px; display: grid; grid-template-columns: 30px 1fr; text-align: left; align-items: center; }
    .themes button.on, .presets button.active { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); background: var(--accent-soft); }
    .themes b, .themes small { grid-column: 2; }
    .themes small { color: var(--ink-3); }
    .theme-icon { grid-row: 1 / 3; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; }
    .theme-icon.light { background: #fff; color: #f59e0b; border: 1px solid #ddd; }.theme-icon.dark { background: #15181d; color: #9fdcff; border: 1px solid #333; }
    .presets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .presets button { padding: 8px 10px; display: flex; align-items: center; gap: 8px; }
    .swatches { display: flex; }.swatches i { width: 17px; height: 17px; border: 2px solid var(--surface); border-radius: 50%; }.swatches i + i { margin-left: -5px; }
    .color-fields { display: grid; gap: 8px; }
    .color-row { display: grid; grid-template-columns: 44px 1fr; gap: 7px; }
    .color-row input[type=color] { width: 44px; height: 39px; border: 1px solid var(--line-2); border-radius: 10px; padding: 3px; background: var(--surface-2); cursor: pointer; }
    .color-row input.invalid { border-color: var(--crit); }
    .preview { border-radius: 15px; padding: 12px; background: linear-gradient(145deg, color-mix(in srgb, var(--p) 10%, var(--surface-2)), var(--surface)); border: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px; }
    .preview-card { display: flex; align-items: center; gap: 9px; }.preview-logo { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 9px; color: white; background: linear-gradient(135deg,var(--p),var(--s)); font-weight: 700; }
    .preview-card .grow { display: flex; flex-direction: column; gap: 5px; }.preview-bar { width: 100%; height: 5px; border-radius: 5px; background: var(--surface-4); overflow: hidden; }.preview-bar i { display: block; width: 72%; height: 100%; background: linear-gradient(90deg,var(--p),var(--s)); }
    .preview-card button { border: 0; border-radius: 999px; padding: 7px 11px; color: white; background: linear-gradient(135deg,var(--p),var(--s)); }
    .cols { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--gap); align-items: start; }
    .side { display: flex; flex-direction: column; gap: var(--gap); }
    @media (max-width: 1500px) { .appearance-grid { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 1000px) { .cols { grid-template-columns: 1fr; } }
    @media (max-width: 620px) { .appearance-grid { grid-template-columns: 1fr; } }
    .steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; color: var(--ink-2); }
    .check { align-items: flex-start; color: var(--ink-2); font-size: 14px; flex-wrap: nowrap; }
    .end { justify-content: flex-end; }
    .narrow { max-width: 320px; }
    /* teléfono: nada cortado y botones de al menos 40 px para el dedo (informe de npm run capturas) */
    @media(max-width:600px){ .index button { min-height:40px; } .presets button, .preview-card button { min-height:40px; } }
</style>
