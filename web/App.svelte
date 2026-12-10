<script>
    import { onMount } from 'svelte';
    import { api, post, session, ui, toast } from './lib/api.svelte.js';
    import { appearance, applyAppearance } from './lib/appearance.svelte.js';
    import { LayoutDashboard, ReceiptText, ChartPie, ShoppingCart, CalendarClock, FolderKanban, CalendarDays, Settings, Sun, Moon, LogOut, UserRound, Bot, HousePlug, WalletCards } from '@lucide/svelte';
    import Resumen from './pages/Resumen.svelte';
    import Gastos from './pages/Gastos.svelte';
    import Presupuesto from './pages/Presupuesto.svelte';
    import Compras from './pages/Compras.svelte';
    import Pagos from './pages/Pagos.svelte';
    import Proyectos from './pages/Proyectos.svelte';
    import Agenda from './pages/Agenda.svelte';
    import Ajustes from './pages/Ajustes.svelte';
    import Asistente from './pages/Asistente.svelte';
    import Dispositivos from './pages/Dispositivos.svelte';
    import Ingresos from './pages/Ingresos.svelte';

    const PAGES = [
        { id: 'resumen', label: 'Resumen', icon: LayoutDashboard }, { id: 'ingresos', label: 'Ingresos', icon: WalletCards }, { id: 'gastos', label: 'Gastos', icon: ReceiptText },
        { id: 'presupuesto', label: 'Presupuesto', icon: ChartPie }, { id: 'compras', label: 'Listas de compra', icon: ShoppingCart },
        { id: 'pagos', label: 'Pagos fijos', icon: CalendarClock }, { id: 'proyectos', label: 'Proyectos y metas', icon: FolderKanban },
        { id: 'agenda', label: 'Agenda', icon: CalendarDays }, { id: 'asistente', label: 'Asistente', icon: Bot },
        { id: 'dispositivos', label: 'Hogar y dispositivos', icon: HousePlug }, { id: 'ajustes', label: 'Ajustes', icon: Settings },
    ];
    const COMPONENT = { resumen: Resumen, ingresos: Ingresos, gastos: Gastos, presupuesto: Presupuesto, compras: Compras, pagos: Pagos, proyectos: Proyectos, agenda: Agenda, asistente: Asistente, dispositivos: Dispositivos, ajustes: Ajustes };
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
            {#each PAGES as page (page.id)}
                {@const Icon = page.icon}
                <a href="#{page.id}" class:on={ui.tab === page.id} onclick={() => { ui.tab = page.id; }}>
                    <Icon size={19} strokeWidth={1.8} /><span class="grow">{page.label}</span>{#if page.id === 'agenda' && alertCount}<span class="badge">{alertCount > 99 ? '99+' : alertCount}</span>{/if}
                </a>
            {/each}
            <span class="grow"></span>
            <div class="foot">
                <span class="signed"><UserRound size={15} />{session.user}</span>
                <div class="foot-actions">
                    <button class="icon-btn" onclick={flip} title={appearance.mode === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'} aria-label={appearance.mode === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'}>{#if appearance.mode === 'dark'}<Sun size={18} />{:else}<Moon size={18} />{/if}</button>
                    <button class="icon-btn" onclick={logout} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={18} /></button>
                </div>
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
    .rail a :global(svg) { width: 19px; height: 19px; flex: none; }
    .rail a:hover { background: var(--surface-3); color: var(--ink); }
    .rail a.on { background: var(--surface-3); color: var(--ink); box-shadow: inset 3px 0 0 var(--accent); }
    .rail a.on :global(svg) { color: var(--accent); }
    .badge { min-width:20px; height:20px; padding:0 5px; border-radius:999px; display:grid; place-items:center; background:var(--crit); color:white; font-size:11px; font-weight:650; }
    .foot { display: flex; align-items: center; gap: 8px; padding: 10px 6px 0; border-top: 1px solid var(--line); }
    .signed { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; color: var(--ink-3); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
    .foot-actions { display: flex; gap: 4px; }
    .icon-btn { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; border: 1px solid transparent; background: transparent; color: var(--ink-2); cursor: pointer; }
    .icon-btn:hover { background: var(--surface-3); border-color: var(--line-2); color: var(--ink); }
    main { padding: 28px 32px 60px; max-width: 1280px; width: 100%; }
    @media (max-width: 820px) {
        .shell { grid-template-columns: 1fr; }
        .rail { position: static; height: auto; flex-direction: row; flex-wrap: wrap; padding: 10px; }
        .rail .brand { padding: 4px 8px; width: 100%; }
        .rail .grow, .foot { display: none; }
        main { padding: 18px 14px 40px; }
    }
</style>
