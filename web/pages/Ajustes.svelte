<script>
    import { MediaQuery } from 'svelte/reactivity';
    import { Bell, Bot, ChevronLeft, ChevronRight, KeyRound, LayoutDashboard, Palette, Search,
        ShieldCheck, Smartphone, Sparkles, UserRound, WalletCards, X } from '@lucide/svelte';
    import { session, api } from '../lib/api.svelte.js';
    import { preferences } from '../lib/profile.svelte.js';
    import { appearance } from '../lib/appearance.svelte.js';
    import Perfiles from '../components/Perfiles.svelte';
    import AjustesIA from '../components/AjustesIA.svelte';
    import AtajosIphone from '../components/AtajosIphone.svelte';
    import AjustesAvisos from '../components/AjustesAvisos.svelte';
    import Apariencia, { palettes, themes, themeMode } from '../components/ajustes/Apariencia.svelte';
    import Equipos from '../components/ajustes/Equipos.svelte';
    import InicioMenu from '../components/ajustes/InicioMenu.svelte';
    import Conexiones from '../components/ajustes/Conexiones.svelte';
    import Privacidad from '../components/ajustes/Privacidad.svelte';
    import Finanzas from '../components/ajustes/Finanzas.svelte';

    import { DEFAULT_BOTTOM, WIDTHS } from '../lib/secciones.js';
    let { approvals = $bindable(0) } = $props();
    const desktop = new MediaQuery('(min-width: 820px)');
    const profile = $derived(preferences.values);
    const personalized = $derived.by(() => {
        const keys = Object.keys(WIDTHS);
        return profile.start!=='resumen' || profile.detailed || profile.compact || profile.menuHidden.length ||
            profile.tabsHidden.length || (profile.bottom || DEFAULT_BOTTOM).join()!==DEFAULT_BOTTOM.join() ||
            keys.some((key,i)=>profile.order[i]!==key || (profile.widths?.[key] ?? WIDTHS[key])!==WIDTHS[key] ||
                profile.hidden.includes(key)!==['meta','adguard','equipo'].includes(key));
    });
    const theme = $derived(themes.find(t => t.mode === themeMode()) || themes[0]);
    const palette = $derived(palettes.find(p => p.primary === appearance.primary.toLowerCase()
        && p.secondary === appearance.secondary.toLowerCase())?.name || 'Personalizada');
    const groups = $derived([
        { id:'perfil', label:'Mi perfil y foto', short:'Mi perfil', icon:UserRound, color:'blue', component:Perfiles,
            keywords:'perfil y hogar nombre navegador dispositivo ocultar importes resúmenes '+(session.admin?'':'mis equipos actividad reciente') },
        { id:'inicio', label:'Inicio y menú', icon:LayoutDashboard, color:'purple', component:InicioMenu,
            keywords:'personalizar menú barra inferior posiciones accesos bloques pestañas abrir al entrar vista rápida detallada' },
        { id:'avisos', label:desktop.current ? 'Avisos' : 'Avisos y resumen de la mañana', icon:Bell, color:'red', component:AjustesAvisos,
            keywords:'notificaciones agenda teléfono resumen de la mañana echo alexa silencio horario pagos recordatorios' },
        { id:'apariencia', label:'Apariencia', icon:Palette, color:'orange', component:Apariencia, subtitle:'Colores y tema de tu perfil',
            keywords:'tema oscuro claro automático paleta colores principal secundario personalizado apple índigo violeta océano restaurar' },
        { id:'finanzas', label:'Finanzas', icon:WalletCards, color:'green', component:Finanzas, subtitle:'Ingreso de referencia',
            keywords:'ingreso de referencia salario sueldo depósitos quincena bisemanal fuente ingreso adicional extra presupuesto finanzas' },
        { id:'equipos', section:'La casa', admin:true, label:'Equipos y permisos', icon:ShieldCheck, color:'green', component:Equipos,
            subtitle:'Quién entra a Casita Hub y qué puede hacer', keywords:'perfil y hogar equipos y sesiones aprobar solicitud rechazar código acceso bloquear revocar habilitar integrantes Stephany actividad seguridad personas financieras vincular' },
        { id:'iphone', section:'La casa', label:'iPhone, Siri y Wallet', short:'iPhone', icon:Smartphone, color:'blue', component:AtajosIphone,
            keywords:'atajos apple pay llave dictado revocar' },
        { id:'asistente', section:'La casa', label:'Casita y privacidad', short:'Casita', icon:Sparkles, color:'cyan', component:Privacidad,
            keywords:'nombre historial conversación gastos dictados confirmar' },
        { id:'conexiones', admin:true, label:'Conexiones', icon:KeyRound, color:'gray', component:Conexiones,
            keywords:'cuenta correo gmail revisar sincronizar recibos facturas lectura contraseña lg alexa spotify servicios red' },
        { id:'ia', admin:true, label:'Modelos y Equipo AI', short:'Modelos de IA', icon:Bot, color:'purple', component:AjustesIA,
            keywords:'modelos de ia claves rápidas groq openrouter apodos nombres privados uso' },
        { id:'administrador', admin:true, label:'Administrador', icon:ShieldCheck, color:'gray', href:'#administrador',
            keywords:'seguridad servicios respaldos copias descargas cuentas' }
    ].filter(g => session.admin || !g.admin));
    const sections = ['Para ti', 'La casa', 'Solo Gabriel'];
    const readGroup = () => new URLSearchParams(location.hash.split('?')[1]).get('grupo');
    let requested = $state(readGroup()), search = $state(''), buscando = $state(false), campo = $state(null);
    $effect(() => { if (buscando) campo?.focus(); });
    const selected = $derived(groups.find(g => g.component && g.id === requested)
        || (desktop.current ? groups.find(g => g.id === 'apariencia') : null));
    const normalize = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
    const terms = $derived(normalize(search).split(/\s+/));
    const results = $derived(groups.filter(g => (!desktop.current || !g.href || search.trim()) && terms.every(word =>
        normalize([g.label, g.keywords, g.section || (g.admin ? sections[2] : sections[0])].join(' ')).includes(word))));
    let info = $state(null), failed = $state(false);
    const pending = $derived(info?.devices.filter(d => !d.approved && !d.blocked) || []);
    $effect(()=>{ approvals=pending.length; });
    let request;
    async function refresh() {
        if (!session.admin) return;
        request?.abort();
        const {signal} = request = new AbortController();
        failed = false;
        try { info = await api('/api/security', {signal}); }
        catch { if (!signal.aborted) failed = true; }
    }
    $effect(() => {
        if (session.admin) refresh();
        return () => request?.abort();
    });
    function follow() {
        requested = readGroup();
        if (requested === 'equipos') refresh();
    }
</script>

<svelte:window onhashchange={follow}/>
<div class="settings" class:pc={desktop.current}>
    {#if desktop.current}
        <header class="cab">
            <h1>Ajustes</h1>
            <p>{selected?.label}{selected?.subtitle ? ' · ' + selected.subtitle : ''}</p>
        </header>
        <nav class="pestanas" aria-label="Partes de Ajustes">
            <div class="tira">
                {#each results as item (item.id)}
                    <a href={item.href || '#ajustes?grupo='+item.id} aria-current={selected?.id===item.id?'page':undefined}>
                        <item.icon size={16}/><span>{item.short || item.label}</span>
                        {#if item.id==='equipos' && pending.length}<b class="badge" aria-label={pending.length+' por aprobar'}>{pending.length}</b>{/if}
                        {#if item.id==='inicio' && personalized}<i class="punto" title="Personalizado"></i>{/if}
                    </a>
                {/each}
                {#if !results.length}<p role="status" class="sin">No hay ajustes que coincidan.</p>{/if}
            </div>
            {#if buscando}
                <label class="search abierta"><Search size={16}/><input type="search" placeholder="Buscar en Ajustes" aria-label="Buscar en Ajustes" bind:value={search} bind:this={campo} onkeydown={e=>{ if(e.key==='Escape'){ search=''; buscando=false; } }}/>
                    <button class="cerrar" aria-label="Cerrar búsqueda" onclick={()=>{ search=''; buscando=false; }}><X size={15}/></button></label>
            {:else}
                <button class="lupa" aria-label="Buscar en Ajustes" title="Buscar en Ajustes" onclick={()=>buscando=true}><Search size={17}/></button>
            {/if}
        </nav>
        {#if selected}
            <section class="detail" aria-label={selected.label} class:framed={['apariencia','equipos'].includes(selected.id)}>
                {#if selected.id==='equipos' && session.admin}
                    <Equipos bind:info {pending} {refresh} {failed}/>
                {:else}
                    <selected.component/>
                {/if}
            </section>
        {/if}
    {:else}
    {#if !selected}
        <h1>Ajustes</h1>
        <nav aria-label="Partes de Ajustes">
            <a class="profile" href="#ajustes?grupo=perfil">
                <span class="avatar">
                    {#if profile.photo}<img alt="" src={profile.photo}/>
                    {:else}<b>{session.user.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()}</b>{/if}
                </span>
                <span class="grow"><strong>{session.user}</strong><small>{session.admin ? 'Administrador' : 'Miembro'} · {navigator.userAgent.includes('iPhone') ? 'este iPhone' : 'este equipo'}</small></span>
                <ChevronRight size={18}/>
            </a>
            <label class="search"><Search size={17}/><input type="search" placeholder="Buscar en Ajustes" aria-label="Buscar en Ajustes" bind:value={search}/></label>
            {#if !search}
                <div class="quick">
                    <a href="#ajustes?grupo=apariencia"><i class={theme.color}><theme.icon size={17}/></i><span>Tema<small>{theme.name}</small></span></a>
                    <a href="#ajustes?grupo=apariencia"><i class="blue"><Palette size={17}/></i><span>Paleta<small>{palette}</small></span></a>
                </div>
            {/if}
            {#each sections as title}
                {@const rows = results.filter(g=>(g.section || (g.admin ? sections[2] : sections[0]))===title)}
                {#if rows.length}
                    <section>
                        <h2 class="eyebrow">{title}</h2>
                        <div class="rows">
                            {#each rows as item (item.id)}
                                <a href={item.href || '#ajustes?grupo='+item.id}>
                                    <i class={item.color}><item.icon size={16}/></i>
                                    <span class="grow">{item.label}</span>
                                    {#if item.id==='equipos' && pending.length}
                                        <b class="badge" aria-label={pending.length+' por aprobar'}>{pending.length} por aprobar</b>
                                    {:else if item.id==='apariencia'}<small>{theme.name}</small>
                                    {:else if item.id==='inicio' && personalized}
                                        <small class="hint">Personalizado</small>
                                    {:else if item.id==='conexiones'}<small class="hint">Gmail, LG, Alexa, Spotify</small>{/if}
                                    <ChevronRight size={15}/>
                                </a>
                            {/each}
                        </div>
                    </section>
                {/if}
            {/each}
            {#if !results.length}<p role="status">No hay ajustes que coincidan.</p>{/if}
        </nav>
    {:else}
        <section class="detail" aria-labelledby="group-title" class:framed={['apariencia','equipos'].includes(selected.id)}>
            <header class="row"><a class="back" href="#ajustes" aria-label="Volver a Ajustes"><ChevronLeft size={18}/></a><h1 id="group-title" class="grow">{selected.label}</h1></header>
            {#if selected.id==='equipos' && session.admin}
                <Equipos bind:info {pending} {refresh} {failed}/>
            {:else}
                <selected.component/>
            {/if}
        </section>
    {/if}
    {/if}
</div>

<style>
    .settings { display:grid; grid-template-columns:minmax(0,1fr); align-items:start; gap:18px 20px; overflow-wrap:anywhere }
    .settings.pc { gap:16px }
    .cab h1 { margin:0; background:var(--brand-title); -webkit-background-clip:text; background-clip:text; color:transparent; width:max-content }
    .cab p { margin:2px 0 0; color:var(--ink-2); font-size:14px }
    .pestanas { display:flex; align-items:center; gap:8px; padding:6px; border:1px solid var(--line-2); border-radius:16px; background:var(--surface); min-width:0 }
    .tira { flex:1; display:flex; gap:4px; overflow-x:auto; scrollbar-width:none; min-width:0 }
    .tira a { flex:none; display:inline-flex; align-items:center; gap:8px; min-height:40px; padding:0 13px; border:1px solid transparent; border-radius:11px; background:none; color:var(--ink-2); font-size:14px; font-weight:500; white-space:nowrap }
    .tira a:hover { background:var(--surface-3); color:var(--ink) }
    .tira a[aria-current] { background:var(--accent-soft); border-color:color-mix(in srgb,var(--accent) 55%,transparent); color:var(--accent-ink); font-weight:650 }
    .tira .punto { width:7px; height:7px; border-radius:50%; background:var(--accent) }
    .sin { margin:0; padding:10px; color:var(--ink-3); font-size:14px }
    .lupa { flex:none; width:40px; height:40px; border-radius:50%; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink-2); display:grid; place-items:center; cursor:pointer }
    .lupa:hover { color:var(--ink) }
    .search.abierta { flex:0 1 280px; min-height:40px; border-radius:11px }
    .cerrar { border:0; background:none; color:var(--ink-3); display:grid; place-items:center; width:28px; height:28px; border-radius:50%; cursor:pointer; flex:none }
    h1 { grid-column:1/-1; font-size:34px; font-weight:700; line-height:1.16; letter-spacing:-.03em }
    nav,.detail { min-width:0; display:grid; grid-template-columns:minmax(0,1fr); gap:22px }
    nav { container-type:inline-size }
    a,.search { display:flex; align-items:center; gap:11px; border:1px solid var(--line-2); background:var(--surface); border-radius:var(--radius); color:var(--ink); text-decoration:none; font-weight:500; min-width:0 }
    @media (hover: hover) { a:hover { background:var(--accent-soft) } }
    .search { background:var(--surface-2); border-radius:13px; min-height:44px; padding:0 12px; gap:8px; color:var(--ink-3) }
    .search:focus-within { outline:2px solid var(--accent-ink) }
    .settings .search input[type=search] { padding:0; outline:0; background:none; border:0; color:var(--ink); font-size:14.5px; font-weight:400 }
    .search input::placeholder { color:var(--ink-3) }
    .eyebrow { margin:0 4px 8px; letter-spacing:.065em }
    .rows { background:var(--surface); border:1px solid var(--line-2); border-radius:var(--radius); overflow:hidden }
    .rows a { background:transparent; border:0; border-radius:0; padding:10px 12px; min-height:50px; font-size:14px }
    .rows a:hover { background:var(--surface-3) }
    .rows a + a { border-top:1px solid var(--line) }
    .rows a:focus-visible { outline-offset:-3px }
    i { width:30px; height:30px; flex:none; display:grid; place-items:center; border-radius:9px; color:var(--ink) }
    :global([data-mode=light]) i { color:var(--surface) }
    .blue { background:var(--accent) }
    .purple { background:color-mix(in oklch,var(--accent) 55%,var(--crit)) }
    .orange { background:var(--warn) }
    .green { background:var(--good) }
    .red { background:var(--crit) }
    .gray { background:var(--ink-3) }
    .cyan { background:color-mix(in srgb,var(--accent),var(--good)) }
    small { display:block; color:var(--ink-3); font-size:13px; font-weight:400 }
    .badge { border-radius:99px; padding:2px 7px; font-weight:600; font-size:12px; background:color-mix(in srgb,var(--warn) 17%,transparent); color:var(--warn-ink) }
    .detail { gap:var(--gap); container-type:inline-size }
    .framed { background:var(--surface); border:1px solid var(--line-2); border-radius:22px; padding:clamp(15px,2vw,28px); gap:22px }
    header p { margin:2px 0 0; color:var(--ink-2); font-size:14px }
    .detail :global(.btn) { white-space:normal; text-align:center }
    .hint { color:var(--ink-3); }
    @container (width < 320px) {
        .rows a:has(.hint,.badge) { display:grid; grid-template-columns:auto minmax(0,1fr) auto; row-gap:2px; }
        .rows a :is(.hint,.badge) { grid-row:2; grid-column:2; justify-self:start; }
    }
    @media (width < 1000px) and (width >= 820px) { .framed { padding:12px } }
    @media (width < 820px) {
        .settings { grid-template-columns:minmax(0,1fr); padding:0 5px }
        h1 { font-size:30px }
        nav { gap:18px }
        .rows a,.quick a { min-height:55px; padding:10px 14px; font-size:15px; gap:10px }
        .rows a { padding-block:10px; font-weight:400 }
        .rows { border-radius:20px }
        .hint { font-size:13px; max-width:50% }
        .rows a :global(> svg),.profile :global(> svg) { color:var(--ink-3); flex:none }
        .profile { padding:16px; gap:14px; border-radius:22px; background:linear-gradient(130deg,var(--accent-soft),color-mix(in srgb,var(--user-secondary) 9%,transparent)); border-color:color-mix(in srgb,var(--accent) 34%,transparent) }
        .profile strong { font-size:19px }
        .avatar { display:grid; flex:none; width:60px; height:60px; padding:3px; border-radius:50%; background:var(--brand-grad) }
        .avatar b,.avatar img { border-radius:50%; width:100%; height:100%; display:grid; place-items:center; background:var(--surface); object-fit:cover; font-size:19px }
        .quick { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px }
        .quick a { min-height:64px; font-size:14px }
        i { width:34px; height:34px; border-radius:10px }
        .settings .search input[type=search] { font-size:16px }
        section .eyebrow { margin-top:3px }
        .framed { padding:0; border:0; background:none; gap:14px }
        .back { width:44px; height:44px; justify-content:center; border-radius:50%; background:var(--surface-2) }
        header h1 { font-size:20px }
        .settings .detail :global(.panel .btn.sm),.detail :global(summary) { min-height:44px }
    }
    @media (width < 370px) { .quick a,.rows a { padding-inline:8px; gap:7px } }
</style>
