<script>
    import { onMount } from 'svelte';
    import { api, post, session, ui, toast } from './lib/api.svelte.js';
    import { appearance, applyAppearance } from './lib/appearance.svelte.js';
    import { LayoutDashboard, ReceiptText, ChartPie, ShoppingCart, CalendarClock, FolderKanban, CalendarDays, Settings, Sun, Moon, LogOut, UserRound, ShieldCheck, Bot, HousePlug, WalletCards, Menu, X, Network, ChevronDown } from '@lucide/svelte';
    import Resumen from './pages/Resumen.svelte';
    import Gastos from './pages/Gastos.svelte';
    import Presupuesto from './pages/Presupuesto.svelte';
    import Compras from './pages/Compras.svelte';
    import { setupProfile,preferences } from './lib/profile.svelte.js';
    import Proyectos from './pages/Proyectos.svelte';
    import Agenda from './pages/Agenda.svelte';
    import Ajustes from './pages/Ajustes.svelte';
    import Asistente from './pages/Asistente.svelte';
    import Dispositivos from './pages/Dispositivos.svelte';
    import Redes from './pages/Redes.svelte';
    import Ingresos from './pages/Ingresos.svelte';

    const PAGES = [
        { id: 'resumen', label: 'Inicio', icon: LayoutDashboard }, { id: 'ingresos', label: 'Ingresos', icon: WalletCards }, { id: 'gastos', label: 'Gastos', icon: ReceiptText },
        { id: 'presupuesto', label: 'Presupuesto', icon: ChartPie }, { id: 'compras', label: 'Listas de compra', icon: ShoppingCart },
        { id: 'proyectos', label: 'Proyectos y metas', icon: FolderKanban },
        { id: 'agenda', label: 'Agenda', icon: CalendarDays },
        { id: 'dispositivos', label: 'Hogar y dispositivos', icon: HousePlug }, { id: 'redes', label: 'Red y privacidad', icon: Network }, { id: 'asistente', label: 'Asistente', icon: Bot }, { id: 'ajustes', label: 'Ajustes', icon: Settings },
    ];
    const COMPONENT = { resumen: Resumen, ingresos: Ingresos, gastos: Gastos, presupuesto: Presupuesto, compras: Compras, proyectos: Proyectos, agenda: Agenda, asistente: Asistente, dispositivos: Dispositivos, redes: Redes, ajustes: Ajustes };
    const groups = [
        { label: 'Finanzas', pages: ['ingresos', 'gastos', 'presupuesto'], icon: WalletCards },
        { label: 'Organización', pages: ['compras', 'proyectos', 'agenda'], icon: CalendarDays },
        { label: 'Hogar', pages: ['dispositivos', 'redes'], icon: HousePlug },
        { label: 'Sistema', pages: ['asistente', 'ajustes'], icon: Settings },
    ];
    const pagesById = Object.fromEntries(PAGES.map(page => [page.id, page]));
    const initialHash=location.hash;
    const fromHash = () => { const h = location.hash.slice(1).split('?')[0]; return h==='pagos'?'gastos':Object.hasOwn(COMPONENT,h) ? h : 'resumen'; };
    function readRoute(){
        ui.tab=fromHash();
        ui.expenseTab=location.hash==='#pagos'?'fijos':new URLSearchParams(location.hash.split('?')[1]).get('vista')||'resumen';
    }
    readRoute();
    $effect(() => { if (session.signedIn && fromHash() !== ui.tab) { history.replaceState(null, '', `#${ui.tab}`); } });

    function flip() { applyAppearance({ mode: appearance.mode === 'dark' ? 'light' : 'dark' }); }

    let user = $state(''), password = $state(''), password2 = $state(''), busy = $state(false), err = $state(''), alertCount = $state(0), menuOpen = $state(false);
    async function loadSession() { try { Object.assign(session, await api('/api/auth/state'));
        if(session.signedIn){setupProfile();if(!initialHash)ui.tab=preferences.values.start} } catch (e) { err = e.message; session.signedIn = false; } }
    async function enter(e) {
        e.preventDefault(); err = '';
        if (session.setup && password !== password2) { err = 'Las dos contraseñas no coinciden'; return; }
        busy = true;
        try { await post(session.setup ? '/api/auth/setup' : '/api/auth/login', { user, password }); password = password2 = ''; await loadSession(); }
        catch (e2) { err = e2.message; }
        busy = false;
    }
    async function logout() { await post('/api/auth/logout').catch(() => {}); await loadSession(); }
    function choose(page) { if(page==='gastos')ui.expenseTab='resumen'; ui.tab = page; menuOpen = false; }
    onMount(() => {
        loadSession();
        const hash = () => { readRoute(); menuOpen = false; };
        const key = (event) => { if (event.key === 'Escape') menuOpen = false; };
        addEventListener('hashchange', hash); addEventListener('keydown', key);
        return () => { removeEventListener('hashchange', hash); removeEventListener('keydown', key); };
    });
    $effect(() => { if (session.signedIn) { ui.refresh; api('/api/agenda').then(v => { alertCount = v.alerts.count; }).catch(() => {}); } });
    async function checkIdentity(){
        if(document.hidden||!session.signedIn)return;
        try{
            const current=await api('/api/auth/state');
            if(current.id!==session.id||current.session!==session.session||current.dns!==session.dns||current.integrations!==session.integrations)location.reload();
        }catch{}
    }
    onMount(()=>{
        document.addEventListener('visibilitychange',checkIdentity);
        const interval=setInterval(checkIdentity,60000);
        return ()=>{clearInterval(interval);document.removeEventListener('visibilitychange',checkIdentity)};
    });
    const Page = $derived(COMPONENT[ui.tab]);
    const pageLabel = $derived(PAGES.find(page => page.id === ui.tab)?.label || 'Dashboard');
</script>

{#snippet navLink(page)}
    {@const Icon = page.icon}
    <a href="#{page.id}" class:on={ui.tab === page.id} aria-current={ui.tab === page.id ? 'page' : undefined} onclick={() => choose(page.id)}>
        <Icon size={19} strokeWidth={1.8} />
        <span class="grow">{page.label}</span>
        {#if page.id === 'agenda' && alertCount && preferences.values.notifications}
            <span class="badge">{alertCount > 99 ? '99+' : alertCount}</span>
        {/if}
    </a>
{/snippet}

{#if session.signedIn === null}
    <div class="center muted">Cargando…</div>
{:else if !session.signedIn}
    <div class="center">
        {#if session.local===false}
        <section class="panel login"><div class="brand"><span class="logo"></span><h1>Casita Hub</h1></div>
        <h2>Acceso privado</h2><p>Conéctate a Tailscale con tu cuenta de Google autorizada. Si cambiaste de equipo, pide al administrador que revise tu acceso.</p>
        <button class="btn primary" onclick={loadSession}>Comprobar acceso</button></section>
        {:else}
        <form class="panel login"  onsubmit={enter}>
            <div class="brand"><span class="logo"></span><h1>Casita Hub</h1></div>
            <p class="muted">{session.setup ? 'Primera vez: crea tu usuario y contraseña. Solo tú vas a poder entrar.' : 'Acceso local del administrador. Para entrar con tu perfil, utiliza la dirección privada de Tailscale.'}</p>
            <label class="field">Usuario<input bind:value={user} autocomplete="username" required /></label>
            <label class="field">Contraseña<input type="password" bind:value={password} autocomplete={session.setup ? 'new-password' : 'current-password'} required minlength={session.setup ? 8 : 1} /></label>
            {#if session.setup}<label class="field">Repite la contraseña<input type="password" bind:value={password2} autocomplete="new-password" required /></label>{/if}
            {#if err}<p class="errline">{err}</p>{/if}
            <button class="btn primary" disabled={busy}>{busy ? 'Un momento…' : session.setup ? 'Crear mi cuenta' : 'Entrar'}</button>
        </form>
        {/if}
    </div>
{:else}
    <div class="shell">
        <header class="mobile-bar">
            <button class="mobile-action" onclick={() => menuOpen = true} aria-label="Abrir menú" aria-expanded={menuOpen}><Menu size={22} /></button>
            <div class="mobile-title"><span class="logo"></span><div><small>Casita Hub</small><b>{pageLabel}</b></div></div>
            <button class="mobile-action" onclick={flip} title={appearance.mode === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'} aria-label={appearance.mode === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'}>{#if appearance.mode === 'dark'}<Sun size={20} />{:else}<Moon size={20} />{/if}</button>
        </header>
        {#if menuOpen}<button class="scrim" onclick={() => menuOpen = false} aria-label="Cerrar menú"></button>{/if}
        <nav class="rail" class:open={menuOpen} aria-label="Secciones principales">
            <div class="drawer-head"><div class="brand"><span class="logo"></span><b>Casita Hub</b></div><button class="mobile-action drawer-close" onclick={() => menuOpen = false} aria-label="Cerrar menú"><X size={21} /></button></div>
            {@render navLink(pagesById.resumen)}
            {#each groups as group (group.label)}
                {@const Icon = group.icon}
                <details class="nav-group">
                    <summary class:active-group={group.pages.includes(ui.tab)}>
                        <Icon size={19} strokeWidth={1.8} />
                        <span class="grow">{group.label}</span>
                        {#if group.pages.includes('agenda') && alertCount && preferences.values.notifications}
                            <span class="badge group-badge" aria-label={alertCount + ' avisos de Agenda'}>{alertCount > 99 ? '99+' : alertCount}</span>
                        {/if}
                        <ChevronDown size={15} class="group-chevron" />
                    </summary>
                    <div class="nav-children">
                        {#each group.pages as id (id)}
                            {@render navLink(pagesById[id])}
                        {/each}
                    </div>
                </details>
            {/each}
            <span class="grow"></span>
            <div class="foot">
                <span class="signed" title={session.provider === 'tailscale' ? 'Acceso privado verificado por Tailscale' : 'Sesión con contraseña'}>{#if preferences.values.photo}<img alt="" src={preferences.values.photo} width="28" height="28" style="border-radius:50%"/>{:else if session.provider === 'tailscale'}<ShieldCheck size={15} />{:else}<UserRound size={15} />{/if}{session.user}</span>
                <div class="foot-actions">
                    <button class="icon-btn" onclick={flip} title={appearance.mode === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'} aria-label={appearance.mode === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'}>{#if appearance.mode === 'dark'}<Sun size={18} />{:else}<Moon size={18} />{/if}</button>
                    {#if session.provider !== 'tailscale'}<button class="icon-btn" onclick={logout} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={18} /></button>{/if}
                </div>
            </div>
        </nav>
        <main>
            {#key session.id+ui.tab}<Page />{/key}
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
    .mobile-bar, .drawer-close, .scrim { display: none; }
    .shell { display: grid; grid-template-columns: 230px minmax(0, 1fr); min-height: 100vh; }
    .rail { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 2px; padding: 18px 14px; background: color-mix(in srgb, var(--surface) 70%, var(--bg)); border-right: 1px solid var(--line); }
    .rail{overflow-y:auto}
    .nav-group { flex: none; }
    .nav-group summary { list-style: none; cursor: pointer; font-weight: 600; }
    .nav-group summary::-webkit-details-marker { display: none; }
    .nav-group summary.active-group { color: var(--accent-ink); }
    .nav-group .nav-children { margin: 2px 0 5px 12px; padding-left: 7px; border-left: 1px solid var(--line); }
    .nav-group .nav-children a { font-size: 13.5px; }
    .nav-group summary :global(.group-chevron) { width: 15px; height: 15px; }
    .nav-group[open] summary :global(.group-chevron) { transform: rotate(180deg); }
    .nav-group[open] .group-badge { display: none; }
    .rail .brand { padding: 4px 8px 18px; }
    .drawer-head { display: contents; }
    .rail a, .nav-group summary { display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-radius: 12px; color: var(--ink-2); text-decoration: none; font-size: 14.5px; }
    .rail a :global(svg), .nav-group summary :global(svg) { width: 19px; height: 19px; flex: none; }
    .rail a:hover, .nav-group summary:hover { background: var(--surface-3); color: var(--ink); }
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
        .shell { display:block; min-height:100dvh; }
        .mobile-bar { position:sticky; top:0; z-index:60; display:flex; align-items:center; justify-content:space-between; min-height:calc(58px + env(safe-area-inset-top)); padding:calc(8px + env(safe-area-inset-top)) max(13px,env(safe-area-inset-right)) 8px max(13px,env(safe-area-inset-left)); border-bottom:1px solid var(--line); background:color-mix(in srgb,var(--surface) 88%,transparent); backdrop-filter:blur(22px) saturate(1.35); -webkit-backdrop-filter:blur(22px) saturate(1.35); }
        .mobile-title { display:flex; align-items:center; gap:10px; min-width:0; }
        .mobile-title .logo { width:34px; height:34px; border-radius:11px; }
        .mobile-title div { display:flex; flex-direction:column; min-width:0; line-height:1.16; }
        .mobile-title small { color:var(--ink-3); font-size:10px; letter-spacing:.06em; }
        .mobile-title b { max-width:230px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:15px; }
        .mobile-action { width:42px; height:42px; flex:none; display:grid; place-items:center; border:1px solid var(--line); border-radius:13px; background:var(--surface-2); color:var(--ink); }
        .scrim { position:fixed; inset:0; z-index:70; display:block; width:100%; height:100%; border:0; background:rgba(3,6,12,.46); backdrop-filter:blur(3px); -webkit-backdrop-filter:blur(3px); }
        .rail { position:fixed; inset:0 auto 0 0; z-index:80; width:min(84vw,340px); height:100dvh; padding:calc(14px + env(safe-area-inset-top)) 13px calc(14px + env(safe-area-inset-bottom)) max(13px,env(safe-area-inset-left)); gap:5px; overflow-y:auto; overscroll-behavior:contain; transform:translateX(-105%); transition:transform .24s cubic-bezier(.2,.75,.2,1); box-shadow:18px 0 55px rgba(0,0,0,.24); background:color-mix(in srgb,var(--surface) 94%,var(--bg)); }
        .rail.open { transform:translateX(0); }
        .drawer-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; }
        .drawer-head .brand { padding:3px 7px; }
        .drawer-close { display:grid; }
        .rail a, .nav-group summary { min-height:46px; padding:11px 13px; border-radius:14px; font-size:15px; }
        .rail a.on { box-shadow:none; background:var(--accent-soft); color:var(--accent-ink); }
        .rail .grow { display:block; }
        .rail > .grow { flex:1; }
        .foot { display:flex; padding:12px 6px 0; margin-top:10px; padding-bottom:max(0px,env(safe-area-inset-bottom)); }
        main { padding:18px max(13px,env(safe-area-inset-right)) calc(38px + env(safe-area-inset-bottom)) max(13px,env(safe-area-inset-left)); max-width:none; overflow:hidden; }
        main :global(h1) { font-size:clamp(28px,8vw,38px); line-height:1.06; }
    }
</style>
