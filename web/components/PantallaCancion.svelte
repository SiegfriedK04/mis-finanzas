<script>
    // Pantalla completa de la canción de Spotify: carátula, fondo con sus colores, progreso, controles y letra
    // sincronizada (LRCLIB). Se abre al tocar la canción en Entretenimiento o en Inicio.
    import { onDestroy, onMount } from 'svelte';
    import { api, post, toast } from '../lib/api.svelte.js';
    import { destinosSpotify, cuentaDestino, ponerEnEcho, ponerEnTv } from '../lib/spotify-destinos.js';
    import { ChevronDown, Play, Pause, SkipBack, SkipForward, Volume2, Music, MonitorSpeaker } from '@lucide/svelte';

    let { onclose } = $props();
    let track = $state(null), progress = $state(0), lyrics = $state(null), lyricsFor = '', color = $state('#2a2f3a');
    let dragging = $state(false), poll, tick, lyricsBox = $state(null), lastLine = -1, userScrolled = 0;
    let sheet, targets = $state(null), pending = $state(''), errorMessage = $state('');
    let refresh;

    async function pickTarget() {
        targets = null;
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
            else await post('/api/spotify/transfer', cuentaDestino(target));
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
        if (!src) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const c = document.createElement('canvas'); c.width = c.height = 24;
                const g = c.getContext('2d'); g.drawImage(img, 0, 0, 24, 24);
                const d = g.getImageData(0, 0, 24, 24).data; let r = 0, gr = 0, b = 0, n = 0;
                for (let i = 0; i < d.length; i += 4) { const s = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); const w = 1 + s; r += d[i] * w; gr += d[i + 1] * w; b += d[i + 2] * w; n += w; }
                const k = 0.62;   // más oscuro, para que el texto blanco se lea
                color = `rgb(${Math.round(r / n * k)}, ${Math.round(gr / n * k)}, ${Math.round(b / n * k)})`;
            } catch { /* sin permiso para leer la imagen */ }
        };
        img.src = src;
    }
    async function control(action, body = {}) {
        try { await post('/api/spotify/' + action, { ...body, ...(track?.shared ? { shared: true } : {}) }); setTimeout(load, 350); }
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
            behavior: 'smooth'
        });
    });

    const time = ms => { const s = Math.max(0, Math.floor((ms || 0) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    function close() { if (history.state?.cancion) history.back(); else onclose?.(); }
    const back = () => onclose?.();
    const key = e => { if (e.key === 'Escape' && !sheet?.open) close(); };

    onMount(() => {
        history.pushState({ ...(history.state || {}), cancion: true }, '');
        addEventListener('popstate', back);
        addEventListener('keydown', key);
        document.body.style.overflow = 'hidden';
        load();
        poll = setInterval(load, 4000);
        let previous = performance.now();
        tick = setInterval(() => { const t = performance.now(); if (track?.playing && !dragging) progress = Math.min(progress + (t - previous), track.durationMs || progress); previous = t; }, 250);
    });
    onDestroy(() => {
        clearInterval(poll); clearInterval(tick); clearTimeout(refresh);
        removeEventListener('popstate', back); removeEventListener('keydown', key);
        document.body.style.overflow = '';
    });
</script>

<div class="screen" role="dialog" aria-modal="true" aria-label="Canción en reproducción" style:--tone={color}>
    {#if track?.image}<div class="blur" style:background-image="url({track.image})"></div>{/if}
    <div class="shade"></div>
    <header>
        <button class="icon" onclick={close} aria-label="Cerrar"><ChevronDown size={26} /></button>
        <div class="where"><small>SONANDO EN</small><b>{track?.device?.name || 'Spotify'}{track?.shared ? ' · cuenta compartida' : ''}</b></div>
        <span class="icon-space"></span>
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
                    <button class="icon" aria-label="Elegir dónde suena" aria-haspopup="dialog" disabled={!!pending} onclick={pickTarget}><MonitorSpeaker size={22} /></button>
                </div>
            </section>

            <section class="lyrics" aria-label="Letra de la canción" bind:this={lyricsBox} onwheel={() => userScrolled = Date.now()} onpointercancel={() => userScrolled = Date.now()}>
                <h2>Letra</h2>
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
                    <b>{d.name}</b><small>{d.shared ? 'Cuenta compartida' : 'Spotify'}{active ? ' · Sonando aquí' : ''}</small>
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
    .screen { position:fixed; inset:0; z-index:200; color:#fff; background:var(--tone); overflow:hidden; display:flex; flex-direction:column;
        padding:max(10px, env(safe-area-inset-top)) 18px max(12px, env(safe-area-inset-bottom)); transition:background .8s; }
    .blur { position:absolute; inset:0; background-size:cover; background-position:center; filter:blur(60px) saturate(1.4); opacity:.55; }
    .shade { position:absolute; inset:0; background:linear-gradient(180deg, color-mix(in srgb, var(--tone) 55%, transparent) 0%, rgba(0,0,0,.35) 55%, rgba(0,0,0,.72) 100%); }
    header, .body, .empty { position:relative; z-index:1; }
    header { display:flex; align-items:center; gap:10px; padding:4px 0 10px; }
    .where { flex:1; text-align:center; display:flex; flex-direction:column; gap:1px; min-width:0; }
    .where small { font-size:10px; letter-spacing:.14em; opacity:.75; } .where b { font-size:13.5px; overflow-wrap:anywhere; }
    .icon, .icon-space { width:46px; height:46px; flex:none; }
    .icon { display:grid; place-items:center; border:0; background:transparent; color:#fff; border-radius:50%; cursor:pointer; }
    .icon:active { background:rgba(255,255,255,.12); }
    .body { flex:1; min-height:0; display:grid; grid-template-columns:minmax(0, 1fr); gap:22px; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:none; }
    .player { display:flex; flex-direction:column; gap:18px; width:100%; max-width:460px; margin:0 auto; }
    .cover { width:100%; aspect-ratio:1; object-fit:cover; border-radius:10px; box-shadow:0 24px 60px rgba(0,0,0,.5); }
    .cover.none { display:grid; place-items:center; background:rgba(255,255,255,.08); }
    .meta h1 { margin:0; font-size:24px; line-height:1.15; overflow-wrap:anywhere; } .meta p { margin:4px 0 0; opacity:.75; font-size:15px; }
    .screen .player input[type=range] { -webkit-appearance:none; appearance:none; width:100%; height:40px; min-height:40px; border:0; padding:0; margin:0; cursor:pointer;
        background:linear-gradient(90deg, #fff var(--done), rgba(255,255,255,.32) var(--done)) center / 100% 4px no-repeat; }
    input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:14px; height:14px; border-radius:50%; background:#fff; border:0; }
    input[type=range]::-moz-range-thumb { width:14px; height:14px; border-radius:50%; background:#fff; border:0; }
    .times { display:flex; justify-content:space-between; font-size:12px; opacity:.7; font-variant-numeric:tabular-nums; }
    .controls { display:flex; align-items:center; justify-content:center; gap:28px; }
    .play { width:68px; height:68px; border-radius:50%; border:0; background:#fff; color:#111; display:grid; place-items:center; cursor:pointer; box-shadow:0 8px 24px rgba(0,0,0,.3); }
    .volume { display:flex; align-items:center; gap:10px; opacity:.85; }
    .volume button { margin-left:auto; }
    .volume input { min-width:0; }
    dialog { margin:auto auto 0; width:min(100%, 520px); max-width:100%; max-height:80dvh; border-radius:22px 22px 0 0;
        background:#202128; color:white; padding:8px 18px max(18px, env(safe-area-inset-bottom)); overscroll-behavior:contain; }
    dialog header { justify-content:space-between; }
    .destination { display:grid; gap:3px; width:100%; min-height:48px; margin-top:6px; padding:10px 14px; text-align:left;
        overflow-wrap:anywhere; border:1px solid transparent; border-radius:12px; background:#ffffff12; color:white; cursor:pointer; }
    .destination[aria-current=true] { border-color:#7ceabe; color:#7ceabe; }
    .destination:disabled { opacity:.6; }
    .lyrics { width:100%; max-width:560px; margin:0 auto; padding:18px 20px 40px; border-radius:16px; background:rgba(0,0,0,.18); display:flex; flex-direction:column; gap:4px; }
    .lyrics h2 { margin:0 0 10px; font-size:15px; opacity:.85; }
    .lyrics > * { flex:none; }
    .line { display:block; width:100%; min-height:40px; height:auto; margin:0; border:0; background:none; text-align:left; white-space:normal;
        cursor:pointer; font-size:22px; font-weight:750; line-height:1.35; padding:5px 0; color:rgba(255,255,255,.65); transition:color .3s; overflow-wrap:anywhere; }
    .line:focus-visible { outline:2px solid white; }
    .line.past { color:rgba(255,255,255,.7); } .line.now { color:#fff; }
    .line.static { cursor:default; color:rgba(255,255,255,.9); font-size:19px; margin:0; }
    .note { opacity:.75; font-size:14px; } .source { margin-top:18px; font-size:11px; opacity:.5; }
    .empty { margin:auto; display:grid; justify-items:center; gap:10px; text-align:center; }
    .pill { border:0; border-radius:999px; padding:12px 22px; background:#fff; color:#111; font:inherit; font-weight:700; cursor:pointer; }
    @media (max-width: 899px) {
        .body { grid-template-rows:auto minmax(240px, 1fr); gap:12px; }
        .player { gap:8px; }
        .cover { width:min(100%, 27dvh); align-self:center; }
        .lyrics { overflow-y:auto; padding:12px 18px; }
        .source { margin:6px 0 0; opacity:.7; }
    }
    @media (min-width: 900px) {
        .body { grid-template-columns:minmax(320px, 440px) minmax(0, 1fr); align-items:start; gap:48px; padding:10px 30px; overflow:hidden; }
        .player { position:sticky; top:0; }
        .lyrics { max-width:none; height:calc(100vh - 110px); overflow-y:auto; scrollbar-width:thin; }
        .line { font-size:30px; }
    }
</style>
