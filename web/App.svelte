<script>
    import { onMount } from 'svelte';
    import { api, post, session, ui, toast } from './lib/api.svelte.js';
    import { appearance, applyAppearance } from './lib/appearance.svelte.js';
    import Resumen from './pages/Resumen.svelte';
    import Gastos from './pages/Gastos.svelte';
    import Presupuesto from './pages/Presupuesto.svelte';
    import Compras from './pages/Compras.svelte';
    import Pagos from './pages/Pagos.svelte';
    import Proyectos from './pages/Proyectos.svelte';
    import Agenda from './pages/Agenda.svelte';
    import Ajustes from './pages/Ajustes.svelte';

    const PAGES = [['resumen', 'Resumen', 'M4 13h4v7H4zM10 4h4v16h-4zM16 9h4v11h-4z'], ['gastos', 'Gastos', 'M4 7h16M4 12h16M4 17h10'],
        ['presupuesto', 'Presupuesto', 'M12 3a9 9 0 1 0 9 9h-9z M14 3.5A8 8 0 0 1 20.5 10H14z'], ['compras', 'Listas de compra', 'M4 5h2l2 10h10l2-7H7 M9 20a1 1 0 1 0 0-.1 M17 20a1 1 0 1 0 0-.1'],
        ['pagos', 'Pagos fijos', 'M4 6h16v13H4z M4 10h16 M8 3v4 M16 3v4'], ['proyectos', 'Proyectos y metas', 'M4 19V7h6l2-2h8v14H4z M8 11h8 M8 15h5'],
        ['agenda', 'Agenda', 'M4 5h16v15H4z M4 9h16 M8 3v4 M16 3v4 M8 13h3 M13 13h3 M8 17h3'], ['ajustes', 'Ajustes', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M19 12l2-1-2-4-2 .5-1.5-1.5L16 4h-4l-.5 2L10 7 8 6.5 6 10l2 1v2l-2 1 2 4 2-.5 1.5 1.5.5 2h4l.5-2 1.5-1.5 2 .5 2-4-2-1z']];
    const COMPONENT = { resumen: Resumen, gastos: Gastos, presupuesto: Presupuesto, compras: Compras, pagos: Pagos, proyectos: Proyectos, agenda: Agenda, ajustes: Ajustes };
    const fromHash = () => { const h = location.hash.slice(1).split('?')[0]; return COMPONENT[h] ? h : 'resumen'; };
    ui.tab = fromHash();
    $effect(() => { if (location.hash.slice(1).split('?')[0] !== ui.tab) { history.replaceState(null, '', `#${ui.tab}`); } });

    function flip() { applyAppearance({ mode: appearance.mode === 'dark' ? 'light' : 'dark' }); }

    let user = $state(''), password = $state(''), password2 = $state(''), busy = $state(false), err = $state(''), alertCount = $state(0);
    async function loadSession() { try { Object.assign(session, await api('/api/auth/state')); } catch (e) { err = e.message; session.signedIn = false; } }
    async function enter(e) {
        e.preventDefault(); err = '';
        if (session.setup && password !== password2) { err = 'Las dos contraseñas no coinciden'; return; }
        busy = true;
        try { await post(session.setup ? '/api/auth/setup' : '/api/auth/login', { user, password }); password = password2 = ''; await loadSession(); }
        catch (e2) { err = e2.message; }
        busy = false;
    }
    async function logout() { await post('/api/auth/logout').catch(() => {}); await loadSession(); }
    onMount(() => { loadSession(); const f = () => { ui.tab = fromHash(); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); });
    $effect(() => { if (session.signedIn) { ui.refresh; api('/api/agenda').then(v => { alertCount = v.alerts.count; }).catch(() => {}); } });
    const Page = $derived(COMPONENT[ui.tab]);
</script>

{#if session.signedIn === null}
    <div class="center muted">Cargando…</div>
{:else if !session.signedIn}
    <div class="center">
        <form class="panel login" onsubmit={enter}>
            <div class="brand"><span class="logo"></span><h1>Mis Finanzas</h1></div>
            <p class="muted">{session.setup ? 'Primera vez: crea tu usuario y contraseña. Solo tú vas a poder entrar.' : 'Entra con tu usuario.'}</p>
            <label class="field">Usuario<input bind:value={user} autocomplete="username" required /></label>
            <label class="field">Contraseña<input type="password" bind:value={password} autocomplete={session.setup ? 'new-password' : 'current-password'} required minlength={session.setup ? 8 : 1} /></label>
            {#if session.setup}<label class="field">Repite la contraseña<input type="password" bind:value={password2} autocomplete="new-password" required /></label>{/if}
            {#if err}<p class="errline">{err}</p>{/if}
            <button class="btn primary" disabled={busy}>{busy ? 'Un momento…' : session.setup ? 'Crear mi cuenta' : 'Entrar'}</button>
        </form>
    </div>
{:else}
    <div class="shell">
        <nav class="rail">
            <div class="brand"><span class="logo"></span><b>Mis Finanzas</b></div>
            {#each PAGES as [id, label, d] (id)}
                <a href="#{id}" class:on={ui.tab === id} onclick={() => { ui.tab = id; }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path {d} /></svg><span class="grow">{label}</span>{#if id === 'agenda' && alertCount}<span class="badge">{alertCount > 99 ? '99+' : alertCount}</span>{/if}
                </a>
            {/each}
            <span class="grow"></span>
            <div class="foot">
                <button class="btn ghost sm theme" onclick={flip} title="Cambiar apariencia"><span>{appearance.mode === 'dark' ? '☀' : '☾'}</span>{appearance.mode === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'}</button>
                <button class="btn ghost sm" onclick={logout} title="Cerrar sesión">Salir ({session.user})</button>
            </div>
        </nav>
        <main>
            {#key ui.tab}<Page />{/key}
        </main>
    </div>
{/if}
{#if ui.toast}<div class="toast" class:err={ui.toast.err} role="status">{ui.toast.text}</div>{/if}

<style>
    .center { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
    .login { width: min(420px, 100%); gap: 14px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand h1, .brand b { background: var(--brand-title); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .brand h1 { font-size: 26px; }
    .brand b { font-size: 17px; font-weight: 600; }
    .logo { width: 30px; height: 30px; border-radius: 9px; background: url('/icon.svg') center/cover; flex: none; }
    .shell { display: grid; grid-template-columns: 230px minmax(0, 1fr); min-height: 100vh; }
    .rail { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 4px; padding: 20px 14px; background: color-mix(in srgb, var(--surface) 70%, var(--bg)); border-right: 1px solid var(--line); }
    .rail .brand { padding: 4px 8px 18px; }
    .rail a { display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-radius: 12px; color: var(--ink-2); text-decoration: none; font-size: 14.5px; }
    .rail a svg { width: 19px; height: 19px; flex: none; }
    .rail a:hover { background: var(--surface-3); color: var(--ink); }
    .rail a.on { background: var(--surface-3); color: var(--ink); box-shadow: inset 3px 0 0 var(--accent); }
    .rail a.on svg { color: var(--accent); }
    .badge { min-width:20px; height:20px; padding:0 5px; border-radius:999px; display:grid; place-items:center; background:var(--crit); color:white; font-size:11px; font-weight:650; }
    .foot { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
    main { padding: 28px 32px 60px; max-width: 1280px; width: 100%; }
    @media (max-width: 820px) {
        .shell { grid-template-columns: 1fr; }
        .rail { position: static; height: auto; flex-direction: row; flex-wrap: wrap; padding: 10px; }
        .rail .brand { padding: 4px 8px; width: 100%; }
        .rail .grow, .foot { display: none; }
        main { padding: 18px 14px 40px; }
    }
</style>
