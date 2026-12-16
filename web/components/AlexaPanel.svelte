<script>
    import Equipos from './hogar/Equipos.svelte';
    import echoDot from '../assets/devices/echo-dot.png';
    // Alexa con la cuenta de Amazon: una tarjeta por Echo, como los aparatos LG, y al abrirla su control completo
    // (qué suena, volumen, música, mensajes hablados, no molestar, alarmas y rutinas).
    import { onDestroy, untrack } from 'svelte';
    import { session, api, post, toast, ui } from '../lib/api.svelte.js';
    import { equipos as almacen, cargarAlexa } from '../lib/equipos.svelte.js';
    import { cuentaPista } from '../lib/spotify-destinos.js';
    import { Speaker, Play, Pause, SkipBack, SkipForward, Volume2, Megaphone, MessageSquare, Sparkles, LogIn, Unplug, RefreshCw,
        ExternalLink, ArrowLeft, ChevronRight, Music, BellOff, AlarmClock, Search } from '@lucide/svelte';

    // musica: dentro de Entretenimiento solo se ven las Echo que están sonando, con controles de música y nada más.
    // filtro: el buscador de Hogar también filtra las Echo. sonando: cuántas Echo suenan ahora (para el diseño de Música).
    let { open = $bindable(null), children, ocultar = false, musica = false, filtro = () => true, sonando = $bindable(0), excluir = '', sinCabecera = false, equiposLg = null } = $props();
    // sinCabecera: en Hogar, la cabecera (volver, nombre, estado) y la tira de equipos las dibuja Dispositivos, igual para todos los equipos
    // se arranca con lo último que se supo de Alexa: al volver a Hogar o pasar de un equipo a otro no hay «Buscando…»
    let status = $state(almacen.alexa), devices = $state(almacen.alexa?.connected ? almacen.alexaDevices : []), playing = $state({}), routines = $state([]), info = $state(null);
    let message = $state(''), announce = $state(true), busy = $state(''), song = $state(''), timer;
    const device = $derived(devices.find(d => d.serial === open) || null);

    let lg = $state([]), consultando = $state(!almacen.alexa);
    const ecos = $derived(devices.map(d => ({
        ...d, playing: isPlaying(d.serial), track: playing[d.serial]?.title,
        state: !d.online ? 'Sin conexión' : isPlaying(d.serial) ? 'Reproduciendo' : 'En espera'
    })));
    function tocar(d) { mando(d.serial, d.playing ? 'pause' : 'play'); }
    // en Música, las Echo con lo que pide Alexa; lo que llega por Spotify ya sale en Sonando ahora (excluir: ese aparato)
    const mismo = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
    const enMusica = $derived(devices.filter(d => d.online && isPlaying(d.serial) && !playing[d.serial]?.spotify && !mismo(d.name, excluir)));
    $effect(() => { sonando = musica ? enMusica.length : ecos.filter(d => d.playing).length; });
    async function load() {
        if (open && !musica && !equiposLg) api('/api/home/devices').then(r=>lg=r.items || []).catch(()=>{});
        await cargarAlexa({ force: !!status });
        if (!almacen.alexa) { status = null; consultando=false; return; }
        status = almacen.alexa;
        if (!status.connected) { devices=[]; consultando=false; return; }
        try {
            devices = almacen.alexaDevices;
            consultando=false;
            routines = await api('/api/alexa/routines').catch(() => []);
            await Promise.all(devices.filter(d => d.online).map(d => loadPlaying(d.serial)));

        } catch (error) { consultando=false; toast(error.message, true); }
    }
    async function loadPlaying(serial) {
        let now = await api('/api/alexa/now-playing?serial=' + encodeURIComponent(serial)).catch(() => null);
        // Alexa no informa lo que llega por Spotify Connect: se pregunta a Spotify por el aparato con el mismo nombre,
        // en la cuenta propia o en la del perfil que comparte sus aparatos de la casa
        if (!now?.title) {
            const name = devices.find(d => d.serial === serial)?.name;
            const sp = name ? await api('/api/spotify/now-playing?device=' + encodeURIComponent(name)).catch(() => null) : null;
            if (sp?.title) now = { ...(now || {}), state: sp.playing ? 'PLAYING' : 'PAUSED', title: sp.title, artist: sp.artists?.join(', '),
                image: sp.image, source: 'Spotify', volume: sp.device?.volume ?? now?.volume, spotify: { shared: !!sp.shared, owner: sp.owner } };
        }
        playing = { ...playing, [serial]: now };
    }
    // reproducir, pausar y cambiar de canción: con Spotify si la música llegó por ahí, si no con Alexa
    async function mando(serial, action) {
        const now = playing[serial];
        if (!now?.spotify) return act('command', { action }, null, serial);
        if (busy) return;
        busy = 'command';
        try { await post('/api/spotify/' + action, cuentaPista(now.spotify)); setTimeout(() => loadPlaying(serial), 700); }
        catch (error) { toast(error.message, true); }
        busy = '';
    }
    async function volumen(serial, level) {
        const now = playing[serial];
        if (!now?.spotify) return act('volume', { level }, null, serial);
        try { await post('/api/spotify/volume', { ...cuentaPista(now.spotify), pct: level }); setTimeout(() => loadPlaying(serial), 500); }
        catch (error) { toast(error.message, true); }
    }
    async function loadInfo() {
        info = null;
        const serial = open;
        const result = await api('/api/alexa/info?serial=' + encodeURIComponent(serial)).catch(() => ({ dnd: null, alarms: [] }));
        if (open === serial) info = result;
    }
    function show(serial) { open = serial; scrollTo?.({ top: 0 }); }
    // devuelve true si la orden salió bien: así quien llama no borra lo que la persona escribió cuando falla
    async function act(path, body, done, serial = open) {
        if (busy) return false;
        busy = path;
        let ok = false;
        try {
            const r = await post('/api/alexa/' + path, { serial, ...body });
            if (r && r.ok === false) throw new Error(r.error || 'Alexa no respondió. Intenta de nuevo.');
            ok = true;
            if (done) toast(done);
            setTimeout(() => loadPlaying(serial), 700);
        }
        catch (error) { toast(error.message, true); }
        busy = '';
        return ok;
    }
    async function login() {
        busy = 'login';
        try { status = await post('/api/alexa/login', {}); } catch (error) { toast(error.message, true); }
        busy = '';
        // mientras se entra a Amazon, revisar cada pocos segundos si ya quedó conectada
        clearInterval(timer);
        timer = setInterval(async () => { await load(); if (status?.connected || status?.state === 'error') clearInterval(timer); }, 4000);
    }
    async function disconnect() {
        if (!confirm('¿Desconectar Alexa de Casita? Se borra la sesión guardada.')) return;
        try { status = await post('/api/alexa/disconnect', {}); devices = []; playing = {}; open = null; } catch (error) { toast(error.message, true); }
    }
    async function send(e) {
        e.preventDefault();
        if (!message.trim()) return;
        if (await act('say', { text: message.trim(), announce }, announce ? 'Anuncio enviado' : 'Mensaje enviado')) message = '';
    }
    async function playSong(e) {
        e.preventDefault();
        if (!song.trim()) return;
        if (await act('music', { phrase: song.trim() }, 'Pidiéndole a ' + (device?.name || 'la Echo') + ' que ponga ' + song.trim())) song = '';
    }
    async function toggleDnd() {
        if (busy) return;
        const on = !info?.dnd, serial = open;
        busy = 'dnd';
        try { await post('/api/alexa/dnd', { serial, on }); if (serial === open) info = { ...info, dnd: on }; toast(on ? 'No molestar activado' : 'No molestar desactivado'); }
        catch (error) { toast(error.message, true); }
        busy = '';
    }
    const isPlaying = serial => playing[serial]?.state === 'PLAYING';
    const left = ms => { const m = Math.round(ms / 60000); return m < 60 ? 'quedan ' + m + ' min' : 'quedan ' + Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
    const when = a => a.remainingMs ? left(a.remainingMs) : [a.date && new Date(a.date + 'T12:00').toLocaleDateString('es-PA', { weekday: 'short', day: 'numeric', month: 'short' }), a.time].filter(Boolean).join(' · ');
    const abierta = $derived(device?.serial ?? null);
    $effect(() => {
        if (abierta) untrack(() => { message = song = ''; loadInfo(); });
    });
    // avisos en vivo: los equipos de Alexa cambiaron, o cambió lo que suena en la casa
    $effect(() => { almacen.updatedAt; untrack(() => { if (almacen.alexa) { status = almacen.alexa; if (status.connected) devices = almacen.alexaDevices; } }); });
    $effect(() => { if (!ui.topics?.musica) return; untrack(() => devices.filter(d => d.online).forEach(d => loadPlaying(d.serial))); });
    load();
    onDestroy(() => clearInterval(timer));
</script>

{#snippet controls(serial)}
    {@const now = playing[serial]}
    <div class="controls">
        <button class="round" onclick={() => mando(serial, 'previous')} disabled={!!busy} aria-label="Anterior"><SkipBack size={18} /></button>
        <button class="round principal" onclick={() => mando(serial, isPlaying(serial) ? 'pause' : 'play')} disabled={!!busy} aria-label={isPlaying(serial) ? 'Pausar' : 'Reproducir'}>{#if isPlaying(serial)}<Pause size={22} />{:else}<Play size={22} />{/if}</button>
        <button class="round" onclick={() => mando(serial, 'next')} disabled={!!busy} aria-label="Siguiente"><SkipForward size={18} /></button>
    </div>
    <label class="volume"><Volume2 size={16} /><input type="range" min="0" max="100" step="5" value={now?.volume ?? 30} onchange={e => volumen(serial, Number(e.currentTarget.value))} aria-label="Volumen" /><span class="muted small">{now?.volume ?? '–'}</span></label>
{/snippet}

{#snippet track(serial)}
    {@const now = playing[serial]}
    <div class="now">
        {#if now?.image}<img src={now.image} alt="" />{:else}<span class="art"><Music size={20} /></span>{/if}
        <div class="grow">
            {#if now?.title}<b>{now.title}</b><small class="muted">{[now.artist, now.source, now.spotify?.shared ? 'otra cuenta' : ''].filter(Boolean).join(' · ')}</small>
            {:else}<b>No suena nada</b><small class="muted">Pídele música aquí o usa Poner en Entretenimiento.</small>{/if}
        </div>
    </div>
{/snippet}

{#if children}{@render children(ecos, tocar, { conectada: !!status?.connected, cuantas: devices.length, recargar: load, desconectar: disconnect, admin: !!session.admin })}{/if}
{#if !ocultar}
{#if open && !device && !musica}
    {#if !sinCabecera}<button class="btn ghost" onclick={() => open = null}><ArrowLeft size={16}/>Volver a equipos</button>{/if}
    <p class="muted">{consultando ? 'Buscando la Echo…' : status?.connected ? 'Esta Echo no está disponible.' : 'Alexa no está conectada.'}</p>
{:else if musica}
<!-- Música: solo las Echo que suenan ahora, en filas dentro de «Sonando en la casa» de Entretenimiento -->
{#if status?.connected && enMusica.length}
    {#each enMusica as d (d.serial)}
        {@const now = playing[d.serial]}
        <div class="fila-casa">
            <span class="art-casa">{#if now?.image}<img src={now.image} alt="" />{:else}<Speaker size={18} />{/if}</span>
            <span class="grow datos-casa"><b>{d.name}</b><small>{[now?.title, now?.artist].filter(Boolean).join(' · ') || 'Sonando'}</small><small class="muted">Alexa</small></span>
            <span class="chip-casa">Sonando</span>
            <button class="round" onclick={() => mando(d.serial, 'pause')} aria-label="Pausar {d.name}" disabled={!!busy}><Pause size={16} /></button>
        </div>
    {/each}
{/if}
{:else if status && !status.connected}
<section class="panel alexa">
    <header><Speaker size={18} /><h2 class="grow">Alexa</h2></header>
    {#if status.state === 'login' && status.loginUrl}
        <p>Abre esta página <b>en el navegador de la PC</b> y entra con tu cuenta de Amazon (la de Alexa). Cuando termines, esta tarjeta se actualiza sola.</p>
        <a class="btn primary" href={status.loginUrl} target="_blank" rel="noopener"><ExternalLink size={16} />Entrar a Amazon</a>
        <p class="muted small">Solo funciona desde la PC donde corre Casita: la página de entrada no sale de esa computadora. Casita guarda la sesión cifrada, nunca tu contraseña.</p>
    {:else}
        {#if status.problem}<p class="error small">{status.problem}</p>{/if}
        {#if status.state === 'connecting'}<p class="muted">Conectando con Amazon…</p>
        {:else if session.admin}
            <p class="muted">Conecta tu cuenta de Amazon para controlar las Echo: volumen, qué suena, mensajes hablados y rutinas.</p>
            <button class="btn primary" onclick={login} disabled={!!busy}><LogIn size={16} />Conectar Alexa</button>
        {:else}<p class="muted">Gabriel todavía no conecta Alexa.</p>{/if}
    {/if}
</section>

{:else if status?.connected && device}
<!-- detalle de una Echo -->
<section class="detail">
    {#if !sinCabecera}
        <div class="topbar"><button class="btn ghost" onclick={() => open = null}><ArrowLeft size={16} />Volver a equipos</button><span class="grow"></span><button class="btn ghost" onclick={load} aria-label="Actualizar"><RefreshCw size={16} /></button></div>
        {#if !musica}
            <h1>{device.name}</h1>
            <Equipos equipos={[...(equiposLg ?? lg),...ecos]} actual={device.serial}/>
        {/if}
    {/if}
    <div class="shell" class:active={isPlaying(device.serial)}>
        <div class="hero"><span class="source">Amazon Alexa</span><div class="orb"></div><img class="big" src={echoDot} alt="Echo Dot" /></div>
        <div class="main">
            <div class="heading"><div><span class="kind">{device.model}</span><h2>{device.name}</h2>{#if device.software}<p class="muted small">Software {device.software}</p>{/if}</div>
                <span class="state"><i class:on={device.online}></i>{!device.online ? 'Sin conexión' : isPlaying(device.serial) ? 'Sonando' : 'En espera'}</span></div>

            <div class="block">
                <h3><Music size={16} />Sonando ahora</h3>
                {@render track(device.serial)}
                {@render controls(device.serial)}
                <form class="inline" onsubmit={playSong}><Search size={16} /><input bind:value={song} maxlength="120" placeholder="Pon una canción, artista o lista…" aria-label="Qué poner en Alexa" /><button class="btn primary sm" disabled={!song.trim() || busy === 'music'}>Poner</button></form>
                <p class="muted small">Usa el Spotify que esta Alexa tiene vinculado.</p>
            </div>

            <div class="block">
                <h3><Megaphone size={16} />Hacer que hable</h3>
                <form class="say" onsubmit={send}>
                    <textarea bind:value={message} rows="2" maxlength="250" placeholder="Escribe o dicta lo que Alexa dirá en voz alta…"></textarea>
                    <div class="say-row">
                        <label class="toggle"><input type="checkbox" bind:checked={announce} />Con tono de anuncio</label>
                        <button class="btn primary sm" disabled={!message.trim() || !!busy}>{#if announce}<Megaphone size={15} />{:else}<MessageSquare size={15} />{/if}Decir</button>
                    </div>
                </form>
            </div>

            <div class="block">
                <h3><BellOff size={16} />No molestar</h3>
                {#if info === null}<p class="muted small">Consultando…</p>
                {:else if info.dnd === null}<p class="muted small">Amazon no informó el estado.</p>
                {:else}<div class="row-line"><span class="grow">{info.dnd ? 'Activado: no suenan avisos ni llamadas' : 'Desactivado'}</span><button class="btn {info.dnd ? 'primary' : 'ghost'} sm" role="switch" aria-checked={info.dnd} disabled={!!busy} onclick={toggleDnd}>{info.dnd ? 'Apagar' : 'Activar'}</button></div>{/if}
            </div>

            <div class="block">
                <h3><AlarmClock size={16} />Alarmas y temporizadores</h3>
                {#if info === null}<p class="muted small">Consultando…</p>
                {:else if !info.alarms.length}<p class="muted small">No tiene alarmas, temporizadores ni recordatorios activos.</p>
                {:else}<ul class="list">{#each info.alarms as a, i (i)}<li><b>{a.kind}</b><span class="grow">{a.label || ''}</span><span class="muted small">{when(a)}</span></li>{/each}</ul>{/if}
            </div>

            {#if routines.length}
                <div class="block">
                    <h3><Sparkles size={16} />Rutinas</h3>
                    <div class="chips">{#each routines as r (r.id)}<button class="chip-btn" disabled={!!busy} onclick={() => act('routine', { id: r.id }, 'Rutina "' + r.name + '" en marcha')}>{r.name}</button>{/each}</div>
                </div>
            {/if}
        </div>
    </div>
</section>

{:else if status?.connected && !children}
<!-- una tarjeta por Echo (sin children; en Hogar las dibuja Dispositivos en su cuadrícula) -->
<section class="list-head">
    <h2 class="grow"><Speaker size={17} />Alexa</h2>
    <button class="btn ghost sm" onclick={load} aria-label="Actualizar"><RefreshCw size={15} /></button>
    {#if session.admin}<button class="btn ghost sm" onclick={disconnect}><Unplug size={15} />Desconectar</button>{/if}
</section>
{#if !devices.length}<p class="muted">Tu cuenta no tiene bocinas Echo.</p>{/if}
<div class="cards">
    {#each devices as d (d.serial)}
        <article class="card" class:active={isPlaying(d.serial)}>
            <button class="visual" onclick={() => show(d.serial)} aria-label="Abrir {d.name}"><div class="orb"></div><img class="big" src={echoDot} alt="Echo Dot" /></button>
            <div class="identity">
                <div class="heading"><div><span class="kind">{d.model}</span><h3>{d.name}</h3></div><span class="state"><i class:on={d.online}></i>{!d.online ? 'Sin conexión' : isPlaying(d.serial) ? 'Sonando' : 'En espera'}</span></div>
                {#if d.online}
                    {@render track(d.serial)}
                    <div class="quick">
                        <button class="round sm" onclick={() => mando(d.serial, isPlaying(d.serial) ? 'pause' : 'play')} disabled={!!busy} aria-label={isPlaying(d.serial) ? 'Pausar' : 'Reproducir'}>{#if isPlaying(d.serial)}<Pause size={17} />{:else}<Play size={17} />{/if}</button>
                        <span class="grow"></span>
                        <button class="btn sm" onclick={() => show(d.serial)}>Controles<ChevronRight size={15} /></button>
                    </div>
                {/if}
            </div>
        </article>
    {/each}
</div>
{/if}

{/if}
<style>
    .alexa { display:grid; gap:12px; margin-bottom:16px; }
    .fila-casa { display:flex; align-items:center; gap:12px; padding:12px 0; border-top:1px solid var(--line); min-width:0; }
    .art-casa { width:44px; height:44px; border-radius:10px; overflow:hidden; flex:none; display:grid; place-items:center; background:var(--surface-2); color:var(--ink-3); }
    .art-casa img { width:100%; height:100%; object-fit:cover; }
    .datos-casa { display:grid; gap:1px; min-width:0; } .datos-casa b { font-size:14px; } .datos-casa small { font-size:12.5px; color:var(--ink-2); overflow-wrap:anywhere; } .datos-casa small.muted { color:var(--ink-3); }
    .chip-casa { flex:none; font-size:12px; font-weight:600; padding:3px 9px; border-radius:99px; background:color-mix(in srgb,var(--good) 15%,transparent); color:var(--good-ink); }
    .alexa header, .list-head { display:flex; align-items:center; gap:8px; }
    .alexa h2, .list-head h2 { margin:0; font-size:16px; display:flex; align-items:center; gap:7px; }
    .list-head { margin:0 0 12px; }
    .cards { display:grid; grid-template-columns:repeat(auto-fill, minmax(min(100%, 350px), 1fr)); gap:18px; margin-bottom:22px; }
    .card { overflow:hidden; border:1px solid var(--line); border-radius:23px; background:var(--surface); box-shadow:0 12px 35px var(--line); }
    .visual, .hero { position:relative; display:grid; place-items:center; overflow:hidden; border:0; width:100%;
        background:linear-gradient(145deg, color-mix(in srgb, var(--accent) 12%, var(--surface-2)), color-mix(in srgb, var(--accent) 14%, var(--surface-2))); color:var(--accent-ink); }
    .visual { height:150px; cursor:pointer; }
    .orb { position:absolute; width:180px; height:160px; border-radius:50%; background:color-mix(in srgb, var(--accent) 20%, transparent); filter:blur(24px); }
    .active .orb { background:color-mix(in srgb, var(--accent) 42%, transparent); }
    .big { position:relative; width:min(80%, 168px); filter:drop-shadow(0 12px 10px var(--line-3)); }
    .hero .big { width:min(80%, 240px); }
    .identity { padding:16px 18px; display:grid; gap:12px; }
    .heading { display:flex; gap:12px; justify-content:space-between; align-items:flex-start; }
    .heading h2, .heading h3 { margin:3px 0 0; overflow-wrap:anywhere; } .heading h3 { font-size:18px; }
    .kind { font-size:11px; letter-spacing:.12em; color:var(--accent-ink); font-weight:750; text-transform:uppercase; }
    .state { display:flex; align-items:center; gap:6px; font-size:11px; padding:6px 9px; border-radius:999px; background:var(--surface-3); white-space:nowrap; }
    .state i { width:7px; height:7px; border-radius:50%; background:var(--ink-3); } .state i.on { background:var(--good); }
    .active .state { color:var(--accent-ink); background:var(--accent-soft); } .active .state i { background:var(--accent); box-shadow:0 0 0 4px var(--accent-soft); }
    .quick { display:flex; align-items:center; gap:8px; }
    .detail { display:grid; gap:14px; }
    .topbar { display:flex; align-items:center; gap:8px; }
    .shell { display:grid; grid-template-columns:minmax(0, 34%) minmax(0, 1fr); border:1px solid var(--line); border-radius:24px; overflow:hidden; background:var(--surface); }
    .hero { min-height:260px; } .hero .big { width:min(95%,360px); }
    .source { position:absolute; top:14px; left:14px; z-index:3; font-size:11px; padding:5px 10px; border-radius:999px; background:var(--surface); color:var(--ink-2); }
    .main { padding:20px 22px; display:grid; gap:18px; min-width:0; }
    .block { display:grid; gap:10px; padding-top:16px; border-top:1px solid var(--line); }
    .block h3 { margin:0; font-size:14px; display:flex; align-items:center; gap:7px; }
    .now { display:flex; align-items:center; gap:12px; }
    .now img, .now .art { width:52px; height:52px; border-radius:12px; object-fit:cover; flex:none; display:grid; place-items:center; background:var(--surface-3); color:var(--ink-3); }
    .now .grow { display:flex; flex-direction:column; gap:2px; min-width:0; } .now b { overflow-wrap:anywhere; }
    .controls { display:flex; justify-content:center; gap:14px; }
    .round { width:44px; height:44px; border-radius:50%; border:1px solid var(--line); background:var(--surface-2); color:var(--ink); display:grid; place-items:center; cursor:pointer; flex:none; }
    /* el botón grande de reproducir: igual que en la pantalla de la canción; «principal» y no «main», que es la columna del panel */
    .round.principal { width:56px; height:56px; padding:0; background:var(--ink); border-color:transparent; color:var(--bg); box-shadow:0 8px 22px rgb(0 0 0 / .3); }
    .round.principal:disabled { opacity:.55; }
    .volume { display:flex; align-items:center; gap:10px; } .volume input { flex:1; accent-color:var(--accent); }
    .inline { display:flex; align-items:center; gap:8px; } .inline input { flex:1; min-width:0; font-size:16px; }
    .say { display:grid; gap:8px; }
    .say textarea { width:100%; box-sizing:border-box; resize:vertical; padding:10px 12px; border-radius:12px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink); font:inherit; font-size:16px; }
    .say-row, .row-line { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .toggle { display:flex; align-items:center; gap:6px; font-size:13.5px; min-height:44px; }
    .list { list-style:none; margin:0; padding:0; display:grid; gap:8px; } .list li { display:flex; gap:10px; align-items:baseline; flex-wrap:wrap; }
    .chips { display:flex; flex-wrap:wrap; gap:6px; }
    .chip-btn { min-height:44px; padding:6px 14px; border-radius:20px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink); font:inherit; font-size:13.5px; cursor:pointer; }
    .btn { min-height:44px; }
    @media (width < 820px) { .shell { grid-template-columns:1fr; } .hero { min-height:170px; } .main { padding:16px; } }
    .detail,.main,.block,.alexa,.cards { min-width:0; grid-template-columns:minmax(0,1fr); overflow-wrap:anywhere; }
    .cards { grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr)); }
    .quick .btn.sm { min-height:44px; }
    .list-head { flex-wrap:wrap; }
    .topbar { flex-wrap:wrap; }
    @container (width < 680px) {
        .shell,.shell .main { grid-template-columns:minmax(0,1fr); }
        .hero { min-height:180px; }
        .main { padding:14px; }
    }
    h1 { font-weight:700; }
    @media(width >= 1100px) {
        .main { grid-template-columns:repeat(2,minmax(0,1fr)); align-items:start; }
        .heading { grid-column:1/-1; }
    }
</style>
