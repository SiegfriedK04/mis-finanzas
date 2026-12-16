<script>
    import { onMount, tick } from 'svelte';
    import { api, post, session, ui, changed, toast } from './lib/api.svelte.js';
    import { cargar } from './lib/cargar.js';
    import { chat } from './lib/chat.svelte.js';
    import { LayoutDashboard, ShoppingCart, CalendarDays, Settings, LogOut, ShieldCheck, HousePlug, WalletCards, Menu, X, ArrowLeft, Clapperboard, Sparkles, Bell, SlidersHorizontal } from '@lucide/svelte';
    import AlexaPanel from './components/AlexaPanel.svelte';
    import Resumen from './pages/Resumen.svelte';
    import Gastos from './pages/Gastos.svelte';
    import Compras from './pages/Compras.svelte';
    import { setupProfile,preferences } from './lib/profile.svelte.js';
    import { ADMIN_PAGES, LEGACY_PAGES, bottomOf, TAB_LABELS, sectionOf, pagesOf, sidebarOf } from './lib/secciones.js';
    import Proyectos from './pages/Proyectos.svelte';
    import Agenda from './pages/Agenda.svelte';
    import Administrador from './pages/Administrador.svelte';
    import Ajustes from './pages/Ajustes.svelte';
    import Asistente from './pages/Asistente.svelte';
    import Dispositivos from './pages/Dispositivos.svelte';
    import Redes from './pages/Redes.svelte';
    import { Activity } from '@lucide/svelte';
    import Servidor from './pages/Servidor.svelte';
    import Internet from './pages/Internet.svelte';
    import AsistenteFlotante from './components/AsistenteFlotante.svelte';
    import AvisoCuota from './components/AvisoCuota.svelte';
    import UsoIA from './pages/UsoIA.svelte';
    import EquipoAI from './pages/EquipoAI.svelte';
    const Entretenimiento = () => import('./pages/Entretenimiento.svelte');

    const COMPONENT = { servidor: Servidor, internet: Internet, resumen: Resumen, gastos: Gastos, compras: Compras, proyectos: Proyectos, agenda: Agenda, asistente: Asistente, 'uso-ia': UsoIA, 'equipo-ai': EquipoAI, dispositivos: Dispositivos, redes: Redes, ajustes: Ajustes, administrador: Administrador, entretenimiento: Entretenimiento };
    const SECTION_ICON = { estado: Activity, inicio: LayoutDashboard, agenda: CalendarDays, compras: ShoppingCart, hogar: HousePlug, finanzas: WalletCards, entretenimiento: Clapperboard, asistente: Sparkles, ajustes: Settings, administrador: ShieldCheck };
    const footer = ['ajustes','administrador'];
    const options = $derived({admin: !!session.admin, tabsHidden: preferences.values.tabsHidden || []});
    const all = $derived(sidebarOf(options));
    const menu = $derived(sidebarOf({...options, menuHidden:preferences.values.menuHidden || []}));
    const bottom = $derived(bottomOf(preferences.values.bottom, options));
    // Casita va al centro de la barra: dos accesos a cada lado (o los que haya).
    const bottomSplit = $derived(Math.min(2, bottom.length));
    let approvals = $state(0);
    $effect(() => {
        ui.refresh;
        if (!session.signedIn || !session.admin) { approvals=0; return; }
        if (ui.tab==='ajustes') return;
        const controller=new AbortController();
        api('/api/security',{signal:controller.signal}).then(info=>{
            if (!controller.signal.aborted) approvals=info.devices.filter(d=>!d.approved&&!d.blocked).length;
        }).catch(()=>{});
        return ()=>controller.abort();
    });
    const current = $derived(sectionOf(ui.tab));
    const tabs = $derived(pagesOf(current, options));
    let assistant = $state(), customizing = $state(false), echo = $state(null);
    const customize = () => customizing = true;
    const dateLabel = new Date().toLocaleDateString('es-PA',{weekday:'long',day:'numeric',month:'long'});
    const initialHash=location.hash;
    // #pagos y #presupuesto abren Finanzas (Pagos fijos y Mes); #ingresos abre Ajustes › Finanzas › Ingreso de referencia.
    const fromHash = () => { const h = location.hash.slice(1).split('?')[0]; return h==='ingresos'?'ajustes':LEGACY_PAGES[h]||(Object.hasOwn(COMPONENT,h) ? h : 'resumen'); };
    function readRoute(){
        if(location.hash.slice(1).split('?')[0]==='ingresos')history.replaceState(null,'','#ajustes?grupo=finanzas');
        ui.tab=fromHash();
        const query=new URLSearchParams(location.hash.split('?')[1]);
        echo=ui.tab==='dispositivos'?query.get('echo'):null;
        if(ui.tab==='ajustes' && query.get('grupo')==='apariencia'){
            tick().then(()=>document.getElementById('aj-apariencia')?.scrollIntoView());
        }
        ui.expenseTab=location.hash==='#pagos'?'fijos':new URLSearchParams(location.hash.split('?')[1]).get('vista')||'resumen';
    }
    readRoute();
    $effect(() => { if (session.signedIn && fromHash() !== ui.tab) { history.replaceState(null, '', `#${ui.tab}`); } });

    $effect(() => {
        if (session.signedIn && !session.admin && ADMIN_PAGES.includes(ui.tab)) ui.tab='resumen';
    });

    // En el teléfono, al bajar, el menú queda en un botón pequeño flotante arriba a la izquierda (ver .menu-flotante).
    let bajado = $state(0);
    let user = $state(''), password = $state(''), password2 = $state(''), busy = $state(false), err = $state(''), alertCount = $state(0), menuOpen = $state(false);
    async function loadSession() { try { Object.assign(session, { pending: null, blocked: false }, await api('/api/auth/state'));
        if(session.signedIn){setupProfile();if(!initialHash)ui.tab=LEGACY_PAGES[preferences.values.start]||preferences.values.start;else readRoute()} } catch (e) { err = e.message; session.signedIn = false; } }
    async function enter(e) {
        e.preventDefault(); err = '';
        if (session.setup && password !== password2) { err = 'Las dos contraseñas no coinciden'; return; }
        busy = true;
        try { await post(session.setup ? '/api/auth/setup' : '/api/auth/login', { user, password }); password = password2 = ''; await loadSession(); }
        catch (e2) { err = e2.message; }
        busy = false;
    }
    async function logout() { await post('/api/auth/logout').catch(() => {}); await loadSession(); }
    // El botón Casita (y Ctrl+K) abre el asistente completo en modo Enfoque, no el chat flotante de texto.
    function abrirCasita() {
        chat.open = false; menuOpen = false;
        if (location.hash !== '#asistente') location.hash = '#asistente'; else window.scrollTo(0, 0);
    }
    function choose(page) {
        if(page==='gastos')ui.expenseTab='resumen';
        menuOpen=false;
        if(location.hash==='#'+page) window.scrollTo(0,0);
    }
    onMount(() => {
        loadSession();
        const hash = () => { readRoute(); menuOpen = false; customizing = false; window.scrollTo(0,0); };
        const abrirMenu = () => { menuOpen = true; };   // Casita trae su propio ☰ dentro del recuadro azul
        const key = (event) => {
            if (event.key === 'Escape') menuOpen = false;
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k' && assistant && !document.querySelector('dialog[open]')) {
                event.preventDefault(); abrirCasita();
            }
        };
        addEventListener('hashchange', hash); addEventListener('keydown', key); addEventListener('casita:menu', abrirMenu);
        return () => { removeEventListener('hashchange', hash); removeEventListener('keydown', key); removeEventListener('casita:menu', abrirMenu); };
    });
    // Cambios en vivo: el servidor avisa cuando otro dispositivo (o Siri, Wallet) guarda algo, y al volver a la app
    // desde segundo plano se recarga lo visible, porque el teléfono corta la conexión mientras la app no está abierta.
    $effect(() => {
        if (!session.signedIn) return;
        let source, señal = Date.now();
        const open = () => {
            source?.close();
            señal = Date.now();
            source = new EventSource('/api/events');
            source.onopen = () => { señal = Date.now(); revisarVersion(); };
            source.onmessage = ({ data }) => {
                señal = Date.now();
                if (data === 'cambio') changed();
                else if (data === 'equipos' || data === 'musica') ui.topics[data]++;
            };
        };
        // El iPhone corta la conexión al bloquearse y a veces no avisa: si está cerrada o lleva rato callada, se reconecta
        // (y se pide la música de nuevo, porque los avisos de ese rato se perdieron).
        const back = () => {
            if (document.hidden) return;
            revisarVersion();
            changed();
            if (source.readyState === EventSource.CLOSED || Date.now() - señal > 30000) { open(); ui.topics.musica++; }
        };
        const mostrar = () => back();
        open();
        document.addEventListener('visibilitychange', back);
        addEventListener('pageshow', mostrar);
        return () => { document.removeEventListener('visibilitychange', back); removeEventListener('pageshow', mostrar); source?.close(); };
    });
    $effect(() => { if (session.signedIn) { ui.refresh; { const hoy = new Date(), fin = new Date(hoy.getTime() + 7 * 86400000), f = d => d.toLocaleDateString('en-CA', { timeZone: 'America/Panama' }); api(`/api/agenda?from=${f(hoy)}&to=${f(fin)}`).then(v => { alertCount = v?.alerts?.count ?? 0; }).catch(() => {}); } } });
    // Versión nueva de la app (después de compilar): el iPhone la mantenía abierta en memoria con el código anterior.
    // Se recarga sola al volver a primer plano, salvo que haya algo escrito sin guardar o una ventana abierta (sigue a la próxima).
    let versionCargada = null;
    async function revisarVersion() {
        if (!session.signedIn) return;
        try {
            const { version } = await api('/api/version');
            if (!version) return;
            if (versionCargada === null) { versionCargada = version; return; }
            if (version === versionCargada) return;
            const ocupado = ui.dirty || document.querySelector('dialog[open], [aria-modal="true"]')
                || (document.activeElement?.matches?.('input, textarea') && document.activeElement.value);
            if (!ocupado) location.reload();
        } catch { /* sin conexión: se intenta la próxima vez */ }
    }
    async function checkIdentity(){
        if(document.hidden||!session.signedIn)return;
        try{
            const current=await api('/api/auth/state');
            if(current.id!==session.id||current.session!==session.session||current.dns!==session.dns||current.integrations!==session.integrations){
                if(ui.dirty)toast('Tu sesión cambió. Guarda lo que escribes y recarga.',false,{action:{label:'Recargar',run:()=>location.reload()}});
                else location.reload();
            }
        }catch{}
    }
    // equipo esperando aprobación: pregunta cada 4 s hasta que Gabriel lo apruebe (o venza el código)
    $effect(()=>{
        if(!session.pending||session.signedIn)return;
        const t=setInterval(()=>{if(!document.hidden)loadSession()},4000);
        return ()=>clearInterval(t);
    });
    onMount(()=>{
        document.addEventListener('visibilitychange',checkIdentity);
        const interval=setInterval(checkIdentity,60000);
        return ()=>{clearInterval(interval);document.removeEventListener('visibilitychange',checkIdentity)};
    });
    const Page = $derived(!session.admin && ADMIN_PAGES.includes(ui.tab) ? Resumen : COMPONENT[ui.tab]);

    // El aviso va en la capa superior del navegador: así queda encima de la barra de abajo, del asistente
    // y de los modales abiertos con showModal(). Cada aviso nuevo se vuelve a mostrar, para quedar sobre lo último.
    function encima(node) { try { node.showPopover?.(); } catch { /* sin soporte: queda con z-index */ } }
</script>

<svelte:window bind:scrollY={bajado} />

{#snippet secciones()}
    {#if tabs.length > 1 || !tabs.includes(ui.tab)}
        <nav class="segmento" aria-label={'Secciones de ' + current.label}>
            {#each tabs as id (id)}
                <a href="#{id}" aria-current={ui.tab===id?'page':undefined} onclick={()=>choose(id)}>{TAB_LABELS[id]}</a>
            {/each}
        </nav>
    {/if}
{/snippet}

{#snippet navLink(section)}
    {@const Icon = SECTION_ICON[section.id]}
    {@const on = current.id === section.id}
    <a href="#{section.visible[0]}" class:on aria-current={on ? 'page' : undefined} onclick={() => choose(section.visible[0])}>
        <Icon size={19} strokeWidth={1.8} />
        <span class="grow">{section.label}</span>
        {#if section.id==='ajustes' && session.admin && approvals}
            <span class="badge" aria-label={approvals+' por aprobar'}>{approvals}</span>
        {:else if section.id === 'agenda' && alertCount && preferences.values.notifications}
            <span class="badge">{alertCount > 99 ? '99+' : alertCount}</span>
        {/if}
    </a>
{/snippet}

{#if session.signedIn === null}
    <div class="center muted">Cargando…</div>
{:else if !session.signedIn}
    <div class="center">
        {#if session.pending}
        <section class="panel login"><div class="brand"><span class="logo"></span><h1>Casita Hub</h1></div>
        <h2>Esperando aprobación</h2>
        <p>Es la primera vez que este {session.pending.label === 'Equipo' ? 'equipo' : session.pending.label} entra. Gabriel debe aprobarlo en <b>Ajustes › Equipos y permisos</b> con este código:</p>
        <p class="pending-code" aria-label="Código de aprobación">{session.pending.code}</p>
        <p class="muted">La página se abre sola al aprobarlo. El código vence en 15 minutos.</p></section>
        {:else if session.blocked}
        <section class="panel login"><div class="brand"><span class="logo"></span><h1>Casita Hub</h1></div>
        <h2>Equipo bloqueado</h2><p>El acceso de este equipo fue revocado. Pide a Gabriel que lo habilite de nuevo.</p></section>
        {:else if session.local===false}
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
            {#if err}<p class="errline" role="alert">{err}</p>{/if}
            <button class="btn primary" disabled={busy}>{busy ? 'Un momento…' : session.setup ? 'Crear mi cuenta' : 'Entrar'}</button>
        </form>
        {/if}
    </div>
{:else}
    {#snippet logo()}
        <span class="mark"><HousePlug size={20}/></span><b>Casita Hub</b>
    {/snippet}
    {#snippet avatar()}
        <span class="avatar">
            {#if preferences.values.photo}<img alt="" src={preferences.values.photo}/>
            {:else}<span>{session.user?.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</span>{/if}
        </span>
    {/snippet}
    <div class="shell">
        {#if bajado > 80 && !menuOpen && ui.tab !== 'asistente'}<button class="round menu-flotante" onclick={() => menuOpen = true} aria-label="Abrir menú" aria-controls="menu-principal"><Menu size={19}/></button>{/if}
        {#snippet menuButton()}
            <button class="round menu-btn" onclick={() => menuOpen = true} aria-label="Abrir menú" aria-expanded={menuOpen} aria-controls="menu-principal"><Menu size={20}/></button>
        {/snippet}
        {#if ui.tab==='resumen'}
        <header class="mobile-bar">
            {@render menuButton()}
            <span class="identity">
                <span class="mark"><HousePlug size={20}/></span>
                <span><b>Casita Hub</b><small>{dateLabel}</small></span>
            </span>
            <button class="round" onclick={customize} aria-label="Personalizar Inicio"><SlidersHorizontal size={18}/></button>
            <a class="profile" href="#ajustes" aria-label="Mi perfil">{@render avatar()}</a>
        </header>
        {:else if ui.tab !== 'asistente'}
        <!-- subpáginas del teléfono: solo el menú y, si la página lo pide con ui.back = {href,label}, el regreso a su lado -->
        <header class="mobile-bar sub">
            {@render menuButton()}
            {#if ui.back?.href}<a class="round" href={ui.back.href} aria-label={ui.back.label || 'Volver'} title={ui.back.label || 'Volver'}><ArrowLeft size={20}/></a>{/if}
        </header>
        {/if}
        {#if menuOpen}<button class="scrim" onclick={() => menuOpen = false} aria-label="Cerrar menú"></button>{/if}
        <nav class="rail" id="menu-principal" class:open={menuOpen} aria-label="Secciones principales">
            <div class="drawer-head">{@render logo()}<button class="round" onclick={() => menuOpen = false} aria-label="Cerrar menú"><X size={21}/></button></div>
            {#each (menuOpen ? all : menu).filter(s=>!footer.includes(s.id)) as section (section.id)}
                {@render navLink(section)}
            {/each}
            <div class="foot">
                {#each menu.filter(s=>footer.includes(s.id)) as section (section.id)}{@render navLink(section)}{/each}
                <div class="account">
                    <a class="identity" href="#ajustes" onclick={()=>choose('ajustes')}>
                        {@render avatar()}
                        <span><b>{session.user}</b><small>{session.admin?'Administrador':'Miembro del hogar'}</small></span>
                    </a>
                    {#if session.provider !== 'tailscale'}<button class="round" onclick={logout} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={17}/></button>{/if}
                </div>
            </div>
        </nav>
        <div class="content">
            <header class="top">
                <button class="search" onclick={abrirCasita} aria-keyshortcuts="Control+k Meta+k">
                    <Sparkles size={17}/><span>Pregúntale a Casita, anota un gasto o busca…</span><kbd>Ctrl K</kbd>
                </button>
                <a class="round" href="#agenda" aria-label="Avisos" title="Avisos de Agenda"><Bell size={18}/>
                    {#if alertCount && preferences.values.notifications}<i></i>{/if}
                </a>
                <button class="round" onclick={abrirCasita} aria-label="Abrir Casita" title="Casita"><Sparkles size={18}/></button>
            </header>
            <main class:home={ui.tab==='resumen'}>
                {#if session.admin && !['equipo-ai','resumen'].includes(ui.tab)}<AvisoCuota />{/if}
                {#key session.id+ui.tab}
                    {#if Page === Resumen}
                        <Resumen {customize} ask={(draft,mic)=>assistant.open('chat',draft,mic)}/>
                    {:else if Page === Entretenimiento}
                        {#await Entretenimiento()}
                            <p class="muted">Cargando…</p>
                        {:then module}
                            <module.default/>
                        {:catch}
                            <p class="errline">No se pudo cargar Entretenimiento. Vuelve a abrir la página.</p>
                        {/await}
                    {:else if current.id==='agenda' || current.id==='hogar' || current.id==='estado' || ui.tab==='gastos'}
                        <Page {secciones}/>
                    {:else if ui.tab==='ajustes'}
                        <Ajustes bind:approvals/>
                    {:else}
                        <Page/>
                    {/if}
                {/key}
            </main>
        </div>
        {#snippet bottomLink(section)}
            {@const Icon = SECTION_ICON[section.id]}
            <a href="#{section.visible[0]}" class:on={current.id === section.id} aria-current={current.id === section.id ? 'page' : undefined} onclick={() => choose(section.visible[0])} aria-label={section.label}>
                <Icon size={22} strokeWidth={1.9}/><span>{section.id==='entretenimiento'?'Ocio':section.id==='administrador'?'Admin':section.label}</span>
            </a>
        {/snippet}
        <nav class="bottom-bar" aria-label="Secciones" style:--slots={bottom.length + 1}>
            {#each bottom.slice(0, bottomSplit) as section (section.id)}{@render bottomLink(section)}{/each}
            <button class="assistant" onclick={abrirCasita} aria-label="Abrir Casita" aria-current={current.id==='asistente' ? 'page' : undefined}>
                <i><Sparkles size={22}/></i><span>Casita</span>
            </button>
            {#each bottom.slice(bottomSplit) as section (section.id)}{@render bottomLink(section)}{/each}
        </nav>
    </div>
    {#key session.id}
        <AsistenteFlotante bind:this={assistant}/>
        {#if customizing}
            {#await cargar(() => import('./components/inicio/Personalizar.svelte'), 'Personalizar', () => customizing = false)}
            {:then module}
                <module.default icons={SECTION_ICON} onclose={()=>customizing=false}/>
            {:catch}
            {/await}
        {/if}
    {/key}
{/if}
{#key ui.toast}{#if ui.toast}<div class="toast" class:err={ui.toast.err} role={ui.toast.err ? 'alert' : 'status'} popover="manual" use:encima><span>{ui.toast.text}</span>{#if ui.toast.action}<button type="button" class="toast-accion" onclick={() => { const a = ui.toast.action; ui.toast = null; a.run(); }}>{ui.toast.action.label}</button>{/if}</div>{/if}{/key}

<style>
    .center { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
    .login { width: min(420px, 100%); gap: 14px; }
    .pending-code { font-size: 44px; font-weight: 700; letter-spacing: .18em; text-align: center; font-variant-numeric: tabular-nums; margin: 4px 0; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand h1 { background: var(--brand-title); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .brand h1 { font-size: 26px; }
    .logo { width: 30px; height: 30px; border-radius: 9px; background: url('/icon.svg') center/cover; flex: none; }
    .shell { display:grid; grid-template-columns:248px minmax(0,1fr); min-height:100dvh; }
    .content { min-width:0; }
    .rail,.foot { display:flex; flex-direction:column; gap:4px; }
    .rail { position:sticky; top:0; height:100dvh; overflow-y:auto; padding:18px 14px; background:var(--surface); border-right:1px solid var(--line-2); }
    .drawer-head,.identity,.account,.top,.search,.rail a { display:flex; align-items:center; gap:10px; }
    .drawer-head { padding:0 6px 18px; font-size:16px; }
    .drawer-head .round,.mobile-bar,.bottom-bar,.scrim { display:none; }
    .mark,.avatar { background:var(--brand-grad); flex:none; display:grid; place-items:center; width:36px; height:36px; border-radius:11px; color:var(--brand-ink); }
    .avatar { padding:2px; border-radius:50%; }
    .avatar span,.avatar img { width:100%; height:100%; object-fit:cover; border-radius:50%; background:var(--surface-2); display:grid; place-items:center; font-size:12px; font-weight:600; color:var(--ink); }
    .rail a { padding:0 12px; min-height:42px; gap:12px; border-radius:12px; font-size:14.5px; font-weight:500; color:var(--ink-2); text-decoration:none; }
    .rail a:hover,.round:hover,.search:hover { background:var(--surface-3); color:var(--ink); }
    .rail a.on { background:var(--accent-soft); color:var(--accent-ink); box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 30%,transparent); font-weight:600; }
    .badge { background:color-mix(in srgb,var(--warn) 18%,transparent); color:var(--warn-ink); font-size:12px; padding:2px 8px; border-radius:12px; }
    .foot { margin-top:auto; padding-top:12px; border-top:1px solid var(--line); }
    .account { margin-top:5px; }
    .rail .identity,.identity { flex:1; text-align:left; font-size:13.5px; color:var(--ink); min-width:0; overflow-wrap:anywhere; }
    .identity small { display:block; color:var(--ink-3); font-size:12px; font-weight:400; }
    .identity small::first-letter { text-transform:uppercase; }
    .top { height:69px; padding:0 32px; border-bottom:1px solid var(--line); gap:8px; }
    .round,.search { background:var(--surface-2); border:1px solid var(--line-2); border-radius:99px; cursor:pointer; text-decoration:none; }
    .round { position:relative; display:grid; place-items:center; width:40px; height:40px; flex:none; color:var(--ink); }
    .round i { position:absolute; right:5px; top:4px; width:7px; height:7px; border-radius:50%; background:var(--warn); }
    .search { flex:1; margin-right:auto; max-width:582px; min-width:0; height:44px; padding:0 6px 0 14px; color:var(--ink-3); font-size:14.5px; }
    .search :global(svg) { color:var(--accent-ink); flex:none; }
    .search span { white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
    kbd { margin-left:auto; font:inherit; font-size:12px; border:1px solid var(--line-2); border-radius:7px; padding:3px 8px; white-space:nowrap; }
    /* sin ancho máximo: el contenido arranca junto al menú, sin franjas vacías a los lados */
    main { padding:26px 32px 60px; width:100%; }
    :global(:root) { --bottom-bar:0px; }
    .menu-btn,.menu-flotante { display:none; }
    .segmento { display:flex; flex-wrap:wrap; padding:3px; border-radius:24px; background:var(--surface-2); border:1px solid var(--line); max-width:100%; }
    .segmento a { display:grid; place-items:center; font-size:14px; line-height:1.2; text-decoration:none; padding:8px 14px; border-radius:22px; color:var(--ink-2); text-align:center; }
    .segmento a:hover { color:var(--ink); }
    .segmento a[aria-current] { background:var(--surface-4); box-shadow:inset 0 0 0 1px var(--line-2); color:var(--ink); font-weight:600; }
    @media (width < 820px) {
        :global(:root) { --bottom-bar:68px; }
        .shell { display:block; }
        .segmento { flex:1 0 100%; order:1; width:100%; }
        .segmento a { flex:1; min-height:44px; padding:4px; font-size:clamp(12px,3.5vw,14px); }
        main:not(.home) { padding-top:10px; }
        .top,.rail { display:none; }
        .mobile-bar { display:flex; align-items:center; gap:6px; padding:calc(12px + env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) 0 max(18px,env(safe-area-inset-left)); }
        .mobile-bar .identity { padding:0; background:none; border:0; min-height:44px; font-size:14px; }
        .mobile-bar .menu-btn { display:grid; }
        /* pequeño, translúcido y en la esquina: siempre a mano sin tapar el contenido */
        .menu-flotante { display:grid; position:fixed; z-index:40; top:calc(8px + env(safe-area-inset-top)); left:max(10px,env(safe-area-inset-left));
            width:44px; height:44px; background:color-mix(in srgb,var(--surface) 78%,transparent); backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px);
            box-shadow:0 2px 10px rgb(0 0 0 / .12); border:1px solid var(--line-2); animation:aparece .15s ease-out; }
        @keyframes aparece { from { opacity:0; transform:translateY(-4px); } }
        .mobile-bar .identity { margin-left:4px; }
        .mobile-bar.sub { gap:8px; padding-left:max(13px,env(safe-area-inset-left)); }
        .identity b { font-weight:700; }
        .round,.profile { display:grid; place-items:center; width:44px; height:44px; text-decoration:none; }
        .profile .avatar { width:40px; height:40px; }
        .scrim { position:fixed; inset:0; z-index:70; display:block; width:100%; height:100%; border:0; background:color-mix(in srgb,var(--bg) 70%,transparent); }
        .rail.open { display:flex; position:fixed; inset:0 auto 0 0; z-index:80; width:min(88vw,340px); padding-block:calc(14px + env(safe-area-inset-top)) calc(14px + env(safe-area-inset-bottom)); overscroll-behavior:contain; }
        .drawer-head .round { display:grid; margin-left:auto; }
        .rail a { min-height:46px; }
        main { padding:16px max(13px,env(safe-area-inset-right)) calc(44px + var(--bottom-bar) + env(safe-area-inset-bottom)) max(13px,env(safe-area-inset-left)); }
        main.home { padding-inline:max(18px,env(safe-area-inset-left)) max(18px,env(safe-area-inset-right)); }
        .bottom-bar { position:fixed; inset:auto 0 0; z-index:58; display:grid; grid-template-columns:repeat(var(--slots,5),minmax(0,1fr)); padding:6px max(6px,env(safe-area-inset-right)) calc(6px + env(safe-area-inset-bottom)) max(6px,env(safe-area-inset-left)); border-top:1px solid var(--line-2); background:var(--surface); }
        .bottom-bar a,.bottom-bar button { min-height:55px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; padding:0; border:0; background:none; color:var(--ink-3); font-size:clamp(10px,2.85vw,12px); text-decoration:none; cursor:pointer; }
        .bottom-bar .on,.bottom-bar .assistant { color:var(--accent-ink); font-weight:600; }
        .assistant i { display:grid; place-items:center; flex:none; width:54px; height:54px; margin-top:-22px; background:var(--brand-grad); color:var(--brand-ink); border-radius:50%; box-shadow:0 0 0 5px var(--bg),0 8px 20px color-mix(in srgb,var(--accent) 35%,transparent); }
    }
</style>
