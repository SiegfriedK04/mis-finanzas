<script>
    // Pantalla completa de la canción de Spotify: carátula, fondo con sus colores, progreso, controles y letra
    // sincronizada (LRCLIB). Se abre al tocar la canción en Entretenimiento o en Inicio.
    import { onDestroy, onMount } from 'svelte';
    import { api, post, toast, ui } from '../lib/api.svelte.js';
    import { paleta, NEUTRO, NEUTRO2 } from '../lib/paleta-cancion.js';
    import { destinosSpotify, cuentaPista, pasarA, ponerEnEcho, ponerEnTv } from '../lib/spotify-destinos.js';
    import { Ellipsis, ChevronDown, Play, Pause, SkipBack, SkipForward, Volume2, Music, MonitorSpeaker, Check, Tv, Speaker, Smartphone, Monitor } from '@lucide/svelte';

    let { onclose } = $props();
    let track = $state(null), progress = $state(0), lyrics = $state(null), lyricsFor = '', color = $state(NEUTRO), color2 = $state(NEUTRO2);
    let dragging = $state(false), poll, tick, lyricsBox = $state(null), lastLine = -1, userScrolled = 0;
    let sheet, targets = $state(null), pending = $state(''), errorMessage = $state('');
    let refresh;
    let ancho = $state(window.innerWidth);

    const salidas = $derived.by(() => {
        if (!targets) return [];
        const lista = [
            ...targets.devices.map(d => ({ d, tipo:'spotify', icono:/tv/i.test(d.type) ? Tv : /phone/i.test(d.type) ? Smartphone : /computer/i.test(d.type) ? Monitor : Speaker })),
            ...targets.echos.map(d => ({ d, tipo:'echo', icono:Speaker })),
            ...targets.tvs.map(d => ({ d, tipo:'tv', icono:Tv }))
        ];
        return ancho < 820 ? lista.slice(0, 2) : lista;
    });
    async function pickTarget() {
        errorMessage = '';
        sheet.showModal();
        try { targets = await destinosSpotify(); }
        catch (error) { errorMessage = error.message; }
    }
    async function playOn(target, kind) {
        if (pending || !track) return;
        pending = target.name;
        errorMessage = '';
        try {
            if (kind === 'echo') {
                await ponerEnEcho(target, track);
                toast('Se pidió la canción a ' + target.name + ' con el Spotify de esa Alexa.');
            } else if (kind === 'tv') await ponerEnTv(target, track.uri);
            else { const [accion, cuerpo] = pasarA(track, target); await post('/api/spotify/' + accion, cuerpo); }
            sheet?.close();
            // Spotify puede tardar en reflejar el cambio. Una Alexa con otra cuenta
            // puede seguir sin aparecer en la reproducción de este perfil.
            clearTimeout(refresh);
            refresh = setTimeout(load, 600);
        } catch (error) {
            if (sheet?.open) errorMessage = error.message;
            else toast(error.message, true);
        } finally { pending = ''; }
    }

    async function load() {
        const now = await api('/api/spotify/now-playing').catch(() => null);
        if (!now?.title) { track = null; return; }
        track = now;
        if (!dragging) progress = now.progressMs || 0;
        const key = now.uri || now.title;
        if (key !== lyricsFor) { lyricsFor = key; lyrics = null; lastLine = -1; loadLyrics(now); tint(now.image); }
    }
    async function loadLyrics(t) {
        const params = new URLSearchParams({ title: t.title, artist: t.artists?.[0] || '', album: t.album || '', duration: String(t.durationMs || 0) });
        const found = await api('/api/spotify/lyrics?' + params).catch(() => ({ failed: true }));
        if (lyricsFor === (t.uri || t.title)) lyrics = found;
    }
    // color dominante de la carátula para el fondo; si la imagen no lo permite, queda el fondo difuminado
    function tint(src) {
        if (!src) { color = NEUTRO; color2 = NEUTRO2; return; }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            if (track?.image !== src) return;
            try {
                const c = document.createElement('canvas'); c.width = c.height = 32;
                const g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 32);
                [color, color2] = paleta(g.getImageData(0, 0, 32, 32).data);
            } catch { color = NEUTRO; color2 = NEUTRO2; }   // sin permiso para leer la imagen
        };
        img.src = src;
    }
    async function control(action, body = {}) {
        if (track?.serial) {
            const serial = track.serial;
            try {
                if (action === 'volume') await post('/api/alexa/volume', { serial, level: body.pct });
                else await post('/api/alexa/command', { serial, action });
                setTimeout(load, 350);
            } catch (error) { toast(error.message, true); }
            return;
        }
        try { await post('/api/spotify/' + action, { ...cuentaPista(track), ...body }); setTimeout(load, 350); }
        catch (error) { toast(error.message, true); }
    }
    function seek(ms) { dragging = false; progress = ms; control('seek', { ms: Math.round(ms) }); }

    // LRC: "[01:23.45] texto"
    const lines = $derived.by(() => {
        if (!lyrics?.synced) return null;
        return lyrics.synced.split(/\r?\n/).flatMap(row => {
            const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
            const text = row.replace(/\[[^\]]*\]/g, '').trim();
            return stamps.map(s => ({ at: (Number(s[1]) * 60 + Number(s[2])) * 1000, text }));
        }).sort((a, b) => a.at - b.at);
    });
    const current = $derived(lines ? lines.findLastIndex(l => l.at <= progress + 300) : -1);
    $effect(() => {
        if (current === lastLine || !lyricsBox) return;
        lastLine = current;
        if (Date.now() - userScrolled < 4000) return;   // si estás leyendo más abajo, no te mueve
        const line = lyricsBox.querySelector(`[data-i="${current}"]`);
        if (line) lyricsBox.scrollTo({
            top: lyricsBox.scrollTop + line.getBoundingClientRect().top - lyricsBox.getBoundingClientRect().top
                - (lyricsBox.clientHeight - line.offsetHeight) / 2,
            behavior: current<=2 ? 'instant' : 'smooth'
        });
    });

    const time = ms => { const s = Math.max(0, Math.floor((ms || 0) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    function close() { if (history.state?.cancion) history.back(); else onclose?.(); }
    const back = () => onclose?.();
    const key = e => { if (e.key === 'Escape' && !sheet?.open) close(); };

    $effect(() => { ui.topics.musica; load(); });
    onMount(() => {
        history.pushState({ ...(history.state || {}), cancion: true }, '');
        addEventListener('popstate', back);
        addEventListener('keydown', key);
        window.scrollTo({top:0});
        document.body.style.overflow = 'hidden';
        destinosSpotify().then(r=>targets=r).catch(()=>{});
        poll = setInterval(load, 60000);
        let previous = performance.now();
        tick = setInterval(() => { const t = performance.now(); if (track?.playing && !dragging) progress = Math.min(progress + (t - previous), track.durationMs || progress); previous = t; }, 250);
    });
    onDestroy(() => {
        clearInterval(poll); clearInterval(tick); clearTimeout(refresh);
        removeEventListener('popstate', back); removeEventListener('keydown', key);
        document.body.style.overflow = '';
    });
</script>

<svelte:window bind:innerWidth={ancho}/>
<div class="screen" role="dialog" aria-modal="true" aria-label="Canción en reproducción" style:--tone={color} style:--tone2={color2}>
    {#if track?.image}<div class="blur" style:background-image="url({track.image})"></div>{/if}
    <div class="shade"></div>
    <header>
        <button class="icon" onclick={close} aria-label="Cerrar"><ChevronDown size={26} /></button>
        <div class="where"><small>SONANDO EN</small><b>{track?.device?.name || 'Spotify'}{track?.shared ? ' · otra cuenta' : ''}</b></div>
        <button class="icon" aria-label="Elegir dónde suena" aria-haspopup="dialog" disabled={!!pending} onclick={pickTarget}><Ellipsis size={20} /></button>
    </header>

    {#if !track}
        <div class="empty"><Music size={40} /><p>No suena nada en Spotify ahora.</p><button class="pill" onclick={close}>Volver</button></div>
    {:else}
        <div class="body">
            <section class="player">
                {#if track.image}<img class="cover" src={track.image} alt="Carátula de {track.album || track.title}" />{:else}<div class="cover none"><Music size={64} /></div>{/if}
                <div class="meta"><h1>{track.title}</h1><p>{track.artists.join(', ')}</p></div>
                <div class="progreso">
                    <input type="range" min="0" max={track.durationMs || 1} step="1000" value={progress}
                        style:--done={(progress / (track.durationMs || 1) * 100) + '%'}
                        oninput={e => { dragging = true; progress = Number(e.currentTarget.value); }}
                        onchange={e => seek(Number(e.currentTarget.value))} aria-label="Posición de la canción" />
                    <div class="times"><span>{time(progress)}</span><span>-{time((track.durationMs || 0) - progress)}</span></div>
                </div>
                <div class="controls">
                    <button class="icon" onclick={() => control('previous')} aria-label="Anterior"><SkipBack size={30} fill="currentColor" /></button>
                    <button class="play" onclick={() => control(track.playing ? 'pause' : 'play')} aria-label={track.playing ? 'Pausar' : 'Reproducir'}>{#if track.playing}<Pause size={30} fill="currentColor" />{:else}<Play size={30} fill="currentColor" />{/if}</button>
                    <button class="icon" onclick={() => control('next')} aria-label="Siguiente"><SkipForward size={30} fill="currentColor" /></button>
                </div>
                <div class="volume">
                    {#if track.device?.volume != null}
                        <Volume2 size={18} /><input type="range" min="0" max="100" value={track.device.volume} style:--done={track.device.volume + '%'} onchange={e => control('volume', { pct: Number(e.currentTarget.value) })} aria-label="Volumen" />
                    {/if}

                </div>
            </section>

            <aside>
                <h2>Sonando en</h2>
                <div class="salidas">
                    {#each salidas as {d, tipo, icono:Icon}}
                        {@const activo=tipo==='spotify' && (track.device?.id ? track.device.id===d.id : d.active) && !!track.shared===!!d.shared}
                        <button class="salida" aria-pressed={activo} onclick={()=>playOn(d,tipo)} disabled={!!pending}>
                            <Icon size={16}/><span class="nombre"><b>{d.name}</b>{#if d.shared}<small>Otra cuenta</small>{/if}</span>{#if activo}<Check size={15}/>{/if}
                        </button>
                    {:else}
                        <button class="salida" onclick={pickTarget}><MonitorSpeaker size={16}/>Buscar aparatos</button>
                    {/each}
                </div>
                {#if pending}<small role="status">Conectando con {pending}…</small>{/if}
                {#if track.queue?.length}
                    <h2>A continuación</h2>
                    {#each track.queue as item}
                        <div class="siguiente">
                            {#if item.image}<img src={item.image} alt=""/>{/if}
                            <div class="grow"><b>{item.title}</b><small>{item.artists?.join(', ')}</small></div>
                            <small>{time(item.durationMs)}</small>
                        </div>
                    {/each}
                {/if}
            </aside>
            <section class="lyrics" aria-label="Letra de la canción" bind:this={lyricsBox} onwheel={() => userScrolled = Date.now()} onpointercancel={() => userScrolled = Date.now()}>
                <h2>Letra {lines?.length?' · Sincronizada':''}</h2>
                {#if lyrics === null}<p class="note">Buscando la letra…</p>
                {:else if lines?.length}
                    {#each lines as line, i (i)}
                        <button class="line" class:past={i < current} class:now={i === current} data-i={i} onclick={() => seek(line.at)}>{line.text || '♪'}</button>
                    {/each}
                {:else if lyrics.plain}
                    {#each lyrics.plain.split(/\r?\n/) as row, i (i)}<p class="line static">{row || ' '}</p>{/each}
                    <p class="note">Esta letra no viene sincronizada.</p>
                {:else if lyrics.instrumental}<p class="note">Es una pieza instrumental.</p>
                {:else}<p class="note">{lyrics.failed ? 'No se pudo consultar la letra ahora.' : 'No se encontró la letra de esta canción.'}</p>{/if}
                <p class="source">Letra de LRCLIB</p>
            </section>
        </div>
    {/if}
    <dialog bind:this={sheet} aria-label="Elegir dónde suena">
        <header><strong>Elegir dónde suena</strong><button class="icon" aria-label="Cerrar selector" onclick={() => sheet.close()}><ChevronDown /></button></header>
        {#if errorMessage}<p role="alert">{errorMessage}</p>{/if}
        {#if pending}<p role="status">Conectando con {pending}…</p>{/if}
        {#if !track}<p>No suena nada en Spotify ahora.</p>
        {:else if targets}
            {#each targets.devices as d}
                {@const active = (track.device?.id ? track.device.id === d.id : d.active) && !!track.shared === !!d.shared}
                <button class="destination" aria-current={active} disabled={!!pending} onclick={() => playOn(d, 'spotify')}>
                    <b>{d.name}</b><small>{d.shared ? 'Otra cuenta' : 'Spotify'}{active ? (track.playing ? ' · Sonando aquí' : ' · En pausa aquí') : ''}</small>
                </button>
            {/each}
            {#each targets.echos as echo}
                <button class="destination" disabled={!!pending} onclick={() => playOn(echo, 'echo')}>
                    <b>{echo.name}</b><small>Sonará con el Spotify de esa Alexa</small>
                </button>
            {/each}
            {#each targets.tvs as tv}
                <button class="destination" disabled={!!pending} onclick={() => playOn(tv, 'tv')}>
                    <b>{tv.name}</b><small>{tv.online ? 'Abrir Spotify en la TV' : 'Encender la TV y abrir Spotify'}</small>
                </button>
            {/each}
            {#if !targets.devices.length && !targets.echos.length && !targets.tvs.length}<p>No hay aparatos disponibles.</p>{/if}
        {:else if !errorMessage}<p role="status">Buscando aparatos…</p>{/if}
    </dialog>
</div>

<style>
    /* Siempre en oscuro, como un reproductor: el color sale de la carátula y el texto es blanco en los dos temas. */
    .screen { --ink:#fff; --ink-2:rgb(255 255 255 / .72); --ink-3:rgb(255 255 255 / .46); --line:rgb(255 255 255 / .07); --line-2:rgb(255 255 255 / .13);
        --line-3:rgb(255 255 255 / .2); --bg:#0b0b0e; --surface:#1b1b20; --good-ink:#6ee7a8;
        position:fixed; inset:0; z-index:200; color:var(--ink); overflow:hidden; display:flex; flex-direction:column;
        background:linear-gradient(180deg, color-mix(in srgb,var(--tone) 80%,#0b0b0e), color-mix(in srgb,var(--tone2) 70%,#0b0b0e) 60%, #0b0b0e);
        padding:max(10px, env(safe-area-inset-top)) 18px max(12px, env(safe-area-inset-bottom)); }
    .blur { position:absolute; inset:0; background-size:cover; background-position:center; filter:blur(70px) saturate(1.7); opacity:.42; }
    .shade { position:absolute; inset:0;
        background:radial-gradient(90% 55% at 15% 0%, color-mix(in srgb,var(--tone) 70%,transparent), transparent 75%),
            radial-gradient(80% 50% at 100% 55%, color-mix(in srgb,var(--tone2) 55%,transparent), transparent 75%),
            linear-gradient(180deg, rgb(0 0 0 / .05), rgb(0 0 0 / .2) 55%, rgb(11 11 14 / .82)); }
    header, .body, .empty { position:relative; z-index:1; }
    header { display:flex; align-items:center; gap:10px; padding:4px 0 10px; }
    .where { flex:1; text-align:center; display:flex; flex-direction:column; gap:1px; min-width:0; }
    .where small { font-size:11.5px; letter-spacing:.06em; opacity:.75; } .where b { font-size:13.5px; overflow-wrap:anywhere; }
    .icon { width:46px; height:46px; flex:none; }
    .icon { display:grid; place-items:center; border:0; background:transparent; color:var(--ink); border-radius:50%; cursor:pointer; }
    .icon:active { background:var(--line-3); }
    .body { flex:1; min-height:0; display:grid; grid-template-columns:minmax(0, 1fr); gap:22px; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:none; }
    .player { display:flex; flex-direction:column; gap:18px; width:100%; max-width:460px; margin:0 auto; }
    .cover { width:100%; aspect-ratio:1; object-fit:cover; border-radius:22px; box-shadow:0 28px 70px rgb(0 0 0 / .5), 0 0 0 1px rgb(255 255 255 / .06); }
    .cover.none { display:grid; place-items:center; background:var(--line-3); }
    .meta h1 { margin:0; font-weight:700; font-size:26px; line-height:1.15; overflow-wrap:anywhere; } .meta p { margin:4px 0 0; opacity:.75; font-size:15px; }
    .screen .player input[type=range] { -webkit-appearance:none; appearance:none; width:100%; height:40px; min-height:44px; border:0; padding:0; margin:0; cursor:pointer;
        background:linear-gradient(90deg, var(--ink) var(--done), var(--line-3) var(--done)) center / 100% 4px no-repeat; }
    input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:14px; height:14px; border-radius:50%; background:var(--ink); border:0; }
    input[type=range]::-moz-range-thumb { width:14px; height:14px; border-radius:50%; background:var(--ink); border:0; }
    .times { display:flex; justify-content:space-between; font-size:12px; opacity:.7; font-variant-numeric:tabular-nums; }
    .controls { display:flex; align-items:center; justify-content:center; gap:28px; }
    .play { width:68px; height:68px; border-radius:50%; border:0; background:var(--ink); color:var(--bg); display:grid; place-items:center; cursor:pointer; box-shadow:0 10px 30px rgb(0 0 0 / .35); }
    .volume { display:flex; align-items:center; gap:10px; opacity:.85; }

    .volume input { min-width:0; }
    dialog { margin:auto auto 0; width:min(100%, 520px); max-width:100%; max-height:80dvh; border-radius:22px 22px 0 0;
        background:var(--surface); color:var(--ink); padding:8px 18px max(18px, env(safe-area-inset-bottom)); overscroll-behavior:contain; }
    dialog header { justify-content:space-between; }
    .destination { display:grid; gap:3px; width:100%; min-height:48px; margin-top:6px; padding:10px 14px; text-align:left;
        overflow-wrap:anywhere; border:1px solid transparent; border-radius:12px; background:var(--line); color:var(--ink); cursor:pointer; }
    .destination[aria-current=true] { border-color:var(--good-ink); color:var(--good-ink); }
    .destination:disabled { opacity:.6; }
    .lyrics { width:100%; max-width:560px; margin:0 auto; padding:18px 20px 40px; border-radius:20px; background:color-mix(in srgb,var(--tone2) 35%,rgb(0 0 0 / .28)); backdrop-filter:blur(18px); display:flex; flex-direction:column; gap:4px; }
    .lyrics h2 { margin:0 0 10px; font-size:15px; opacity:.85; }
    .lyrics > * { flex:none; }
    .line { display:block; width:100%; min-height:44px; height:auto; margin:0; border:0; background:none; text-align:left; white-space:normal;
        cursor:pointer; font-size:22px; font-weight:750; line-height:1.35; padding:5px 0; color:var(--ink-3); transition:color .3s; overflow-wrap:anywhere; }
    .line:focus-visible { outline:2px solid var(--ink); }
    .line.past { color:var(--ink-2); } .line.now { color:var(--ink); font-size:1.2em; }
    .line.static { cursor:default; color:var(--ink-2); font-size:19px; margin:0; }
    .note { opacity:.75; font-size:14px; } .source { margin-top:18px; font-size:11px; opacity:.5; }
    .empty { margin:auto; display:grid; justify-items:center; gap:10px; text-align:center; }
    .pill { border:0; border-radius:999px; padding:12px 22px; background:var(--ink); color:var(--bg); font:inherit; font-weight:700; cursor:pointer; }
    h2 { font-size:12px; color:var(--ink-2); text-transform:uppercase; letter-spacing:.07em; font-weight:650; }
    .screen>header button { background:rgb(255 255 255 / .1); backdrop-filter:blur(12px); }
    .meta,.siguiente,.salida { overflow-wrap:anywhere; }
    .siguiente,.salida { display:flex; align-items:center; gap:10px; padding:8px 12px; font-size:14px; }
    .siguiente img { width:42px; height:42px; border-radius:10px; }
    .siguiente small { display:block; color:var(--ink-2); }
    .salida { min-height:46px; width:100%; border:1px solid transparent; border-radius:12px; background:none; color:inherit; font:inherit; text-align:left; cursor:pointer; }
    .salida .nombre { display:grid; min-width:0; } .salida .nombre b { font-weight:600; } .salida .nombre small { font-size:11.5px; color:var(--ink-2); }
    .salida :global(svg) { flex:none; }
    .salida span { flex:1; }
    .salida:hover { background:var(--line-2); }
    .salida[aria-pressed=true] { background:rgb(255 255 255 / .92); color:#111; } .salida[aria-pressed=true] .nombre small { color:#555; }
    .salidas { margin:8px 0 22px; }

    .lyrics { font-size:24px; overflow-y:auto; scrollbar-width:thin; }
    .lyrics h2 { font-size:12px; }
    .line { font-size:1em; }
    .player,.lyrics,aside { min-width:0; }
    .screen .player input[type=range] { height:44px; min-height:44px; display:block; }


    @media(width < 820px){
        .screen { padding-inline:max(16px,6.67vw); }
        .body { grid-template-rows:auto auto minmax(180px,1fr); align-items:start; gap:8px; }
        .player { gap:8px; }
        .screen>header { margin-inline:-8px; }
        .cover { width:min(94%,max(180px,calc(100dvh - 600px))); align-self:center; margin-bottom:8px; }
        .progreso { margin-block:-8px 4px; }
        .play { width:74px; height:74px; }
        .controls { gap:26px; }
        .meta h1 { font-size:clamp(21px,6.15vw,24px); }
        .volume { max-height:44px; }
        .lyrics { min-height:180px; height:100%; font-size:18px; padding:14px 18px; }
        aside h2 { display:none; }
        .salidas { display:flex; gap:8px; margin:0; }
        .salida { width:auto; min-width:0; flex:1 1 0; border-color:var(--line-2); background:rgb(255 255 255 / .07); backdrop-filter:blur(12px);
            border-radius:18px; font-size:13px; gap:8px; padding:6px 12px; }
        /* en el teléfono el nombre va en dos líneas como máximo; «otra cuenta» ya se lee arriba, en «Sonando en» */
        .salida .nombre small { display:none; }
        .salida .nombre b { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; line-clamp:2; overflow:hidden; line-height:1.25; }
        .source { margin:6px 0; }
        .line { line-height:1.3; }
    }
    @media(width >= 820px){
        .screen>header { position:absolute; top:6px; left:10px; right:10px; justify-content:space-between; z-index:2; pointer-events:none; }
        .screen>header button { pointer-events:auto; background:var(--surface-3); }
        .where { display:none; }
        .screen { inset:69px 0 0 248px; padding:30px clamp(16px,2.5vw,42px) 24px; }
        .body { grid-template-columns:minmax(0,34fr) minmax(0,40fr) minmax(0,26fr); gap:clamp(16px,2.5vw,42px); align-items:start; }
        .player { gap:16px; }
        .progreso { margin-block:-12px; }
        .line { letter-spacing:-.025em; line-height:1.25; padding:3px 0; }
        .line:not(.now) { opacity:.75; }
        .lyrics { grid-column:2; grid-row:1; max-height:100%; max-width:none; padding:10px 0 30px; background:none; gap:3px; }
        aside { grid-column:3; grid-row:1; }
        .controls { gap:18px; }
    }
    @media(820px <= width < 1140px){
        .body { grid-template-columns:minmax(0,1fr) minmax(0,1fr); }
        aside { grid-column:1; grid-row:2; }
        .lyrics { grid-row:1/3; max-height:calc(100dvh - 170px); font-size:20px; }
    }
</style>
