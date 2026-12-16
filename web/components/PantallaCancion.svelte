<script>
    // Pantalla completa de la canción de Spotify: carátula, fondo con sus colores, progreso, controles y letra
    // sincronizada (LRCLIB). Se abre al tocar la canción en Entretenimiento o en Inicio.
    // No tiene sondeo propio: lee el almacén compartido de música (`musica.spotify`) y le pide refrescar. La posición
    // se calcula con el reloj (progressMs + tiempo desde `timestamp`) y se corrige con cada dato nuevo.
    import { onDestroy, onMount, untrack } from 'svelte';
    import { api, post, toast } from '../lib/api.svelte.js';
    import { musica, suscribirMusica, ritmoPantalla, refrescarMusica, refrescarLuego, enviarMusica } from '../lib/musica.svelte.js';
    import { paleta, NEUTRO, NEUTRO2 } from '../lib/paleta-cancion.js';
    import { destinosSpotify, cuentaPista, pasarA, ponerEnEcho, ponerEnTv, miIphoneAparte, moverA, pasarAMiIphone, hayPasarPendiente, limpiarPasarPendiente, abrirSpotifyAqui, enlaceSpotify } from '../lib/spotify-destinos.js';
    import { Ellipsis, ChevronDown, Play, Pause, SkipBack, SkipForward, Volume2, Music, MonitorSpeaker, Check, Tv, Speaker, Smartphone, Monitor,
        Shuffle, Repeat, Repeat1, Maximize2, X, Sparkles } from '@lucide/svelte';

    let { onclose, abrirSpotify = '' } = $props();
    const track = $derived(musica.spotify?.title ? musica.spotify : null);
    let pos = $state(0), lyrics = $state(null), color = $state(NEUTRO), color2 = $state(NEUTRO2);
    let dragging = $state(false), cajaInline = $state(null), cajaGrande = $state(null), lastKey = '', userScrolled = 0;
    let sheet, targets = $state(null), pending = $state(''), errorMessage = $state('');
    let refresh, lyricsFor = '', ampliada = $state(false), sobre = $state({}), ajuste = $state(0), buscando = $state(false);
    let ancho = $state(window.innerWidth);
    const movil = $derived(ancho < 820);
    const claveTrack = t => t?.uri || t?.title || '';

    const salidas = $derived.by(() => {
        if (!targets) return [];
        return [
            ...targets.devices.map(d => ({ d, tipo:'spotify', icono:/tv/i.test(d.type) ? Tv : /phone/i.test(d.type) ? Smartphone : /computer/i.test(d.type) ? Monitor : Speaker })),
            ...(miIphoneAparte(targets) ? [{ d:{ id:'mi-iphone', name:'Mi iPhone' }, tipo:'iphone', icono:Smartphone }] : []),
            ...targets.echos.map(d => ({ d, tipo:'echo', icono:Speaker })),
            ...targets.tvs.map(d => ({ d, tipo:'tv', icono:Tv }))
        ];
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
            if (kind === 'iphone') {
                const r = await pasarAMiIphone(track, pos);
                if (r.via === 'sin-avisos') throw new Error(r.mensaje);
                toast(r.mensaje);
            } else if (kind === 'echo') {
                await ponerEnEcho(target, track);
                toast('Se pidió la canción a ' + target.name + ' con el Spotify de esa Alexa.');
            } else if (kind === 'tv') await ponerEnTv(target, track.uri);
            else { const r = await moverA(track, target, pos); if (r?.via === 'aviso') toast(r.mensaje); }
            sheet?.close();
            // Spotify puede tardar en reflejar el cambio. Una Alexa con otra cuenta
            // puede seguir sin aparecer en la reproducción de este perfil.
            clearTimeout(refresh);
            refresh = setTimeout(refrescarMusica, 600);
        } catch (error) {
            if (sheet?.open) errorMessage = error.message;
            else toast(error.message, true);
        } finally { pending = ''; }
    }

    // ── posición: reloj local corregido con cada dato nuevo ──
    let ancla = { ms: 0, t: 0 }, corr = { d: 0, t0: 0 }, salto = true, rafId = 0, ultimoPaso = 0, finPedido = '';
    function posicionServidor(t) {
        const dt = Date.now() - (t.timestamp || 0);
        // si el reloj de este aparato y el del servidor no coinciden, se usa el momento en que llegó la lectura
        const pasado = t.timestamp && dt >= 0 && dt <= 60000 ? dt : Math.max(0, Date.now() - (musica.leidoEn || Date.now()));
        return (t.progressMs || 0) + (t.playing ? pasado : 0);
    }
    function sincronizar(t, nueva) {
        if (!t || dragging) return;
        const ahora = performance.now(), srv = posicionServidor(t), dif = srv - pos;
        if (nueva || !t.playing || !ancla.t || Math.abs(dif) > 1500) {
            ancla = { ms: srv, t: ahora }; corr = { d: 0, t0: ahora }; salto = true;   // salto
        } else {
            ancla = { ms: pos, t: ahora }; corr = { d: dif, t0: ahora };                // corrección suave en ~1 s
        }
    }
    function cuadro(t) {
        rafId = requestAnimationFrame(cuadro);
        const c = track;
        if (!c || dragging || t - ultimoPaso < 90) return;
        ultimoPaso = t;
        let p = ancla.ms + (c.playing ? t - ancla.t : 0) + corr.d * Math.min(1, (t - corr.t0) / 1000);
        if (c.playing && !salto && p < pos) p = pos;   // sin saltos hacia atrás
        salto = false;
        const total = c.durationMs || Infinity;
        pos = Math.max(0, Math.min(p, total));
        if (c.playing && pos >= total && finPedido !== claveTrack(c)) { finPedido = claveTrack(c); refrescarLuego(900); }
    }
    $effect(() => {
        const t = track; musica.leidoEn;
        untrack(() => {
            const k = claveTrack(t);
            const nueva = k !== lyricsFor;
            if (t && nueva) {
                lyricsFor = k; lyrics = null; finPedido = '';
                ajuste = Number(localStorage.getItem('casita.letra.' + k)) || 0;
                loadLyrics(t); tint(t.image);
            }
            sobre = {};
            sincronizar(t, nueva);
        });
    });

    async function loadLyrics(t) {
        const params = new URLSearchParams({ title: t.title, artist: t.artists?.[0] || '', album: t.album || '', duration: String(t.durationMs || 0) });
        const found = await api('/api/spotify/lyrics?' + params).catch(() => ({ failed: true }));
        if (lyricsFor === claveTrack(t)) lyrics = found;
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

    // ── controles ──
    const alexa = $derived(!!track?.serial);   // el aleatorio y repetir son de Spotify
    async function mover(action) { await enviarMusica(action, track); }          // pausa, play, siguiente, anterior: cambio al instante
    async function control(action, body = {}) {
        if (track?.serial) {
            const serial = track.serial;
            try {
                if (action === 'volume') await post('/api/alexa/volume', { serial, level: body.pct });
                else await post('/api/alexa/command', { serial, action });
                setTimeout(refrescarMusica, 350);
            } catch (error) { toast(error.message, true); }
            return;
        }
        try { await post('/api/spotify/' + action, { ...cuentaPista(track), ...body }); setTimeout(refrescarMusica, 350); }
        catch (error) { toast(error.message, true); }
    }
    function seek(ms) {
        dragging = false; pos = ms; salto = true;
        ancla = { ms, t: performance.now() }; corr = { d: 0, t0: ancla.t };
        control('seek', { ms: Math.round(ms) });
    }
    const shuffle = $derived(sobre.shuffle ?? !!track?.shuffle);
    const repeat = $derived(sobre.repeat ?? track?.repeat ?? 'off');
    async function alternarShuffle() {
        const on = !shuffle; sobre = { ...sobre, shuffle: on };
        try { await post('/api/spotify/shuffle', { on, ...cuentaPista(track) }); refrescarLuego(900); }
        catch (error) { sobre = { ...sobre, shuffle: !on }; toast(error.message, true); }
    }
    async function ciclarRepeat() {
        const antes = repeat, state = antes === 'off' ? 'context' : antes === 'context' ? 'track' : 'off';
        sobre = { ...sobre, repeat: state };
        try { await post('/api/spotify/repeat', { state, ...cuentaPista(track) }); refrescarLuego(900); }
        catch (error) { sobre = { ...sobre, repeat: antes }; toast(error.message, true); }
    }
    // Al volver a Casita desde Spotify en este iPhone: ofrecer pasar la música aquí.
    let ofrecerPasar = $state(hayPasarPendiente());
    const alVolver = () => { if (!document.hidden && hayPasarPendiente()) { ofrecerPasar = true; destinosSpotify().then(r => targets = r).catch(() => {}); } };
    async function pasarAqui() {
        try { const r = await pasarAMiIphone(track, pos); if (r.via !== 'abrir') { toast(r.mensaje, r.via === 'sin-avisos'); ofrecerPasar = false; limpiarPasarPendiente(); refrescarLuego(900); } }
        catch (error) { toast(error.message, true); }
    }
    async function parecidas() {
        if (buscando || !track) return;
        buscando = true;
        try {
            const base = track.context?.type === 'playlist' && track.context.uri ? { uri: track.context.uri } : {};
            const r = await post('/api/spotify/recomendar', { ...base, ...cuentaPista(track) });
            const n = r?.queued ?? 0;
            toast(n ? 'Añadí ' + n + (n === 1 ? ' canción parecida' : ' canciones parecidas') + ' a la cola.' : r?.message || 'Ya añadí todas las que encontré de este artista.');
            refrescarLuego(900);
        } catch (error) { toast(error.message, true); }
        buscando = false;
    }
    function ajustar(delta) {
        ajuste = delta === 0 ? 0 : Math.max(-5000, Math.min(5000, ajuste + delta));
        const k = 'casita.letra.' + claveTrack(track);
        try { ajuste ? localStorage.setItem(k, String(ajuste)) : localStorage.removeItem(k); } catch {}
    }
    const textoAjuste = $derived((ajuste > 0 ? '+' : ajuste < 0 ? '−' : '') + (Math.abs(ajuste) / 1000).toFixed(1).replace('.', ',') + ' s');

    // LRC: "[01:23.45] texto"
    const lines = $derived.by(() => {
        if (!lyrics?.synced) return null;
        return lyrics.synced.split(/\r?\n/).flatMap(row => {
            const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
            const text = row.replace(/\[[^\]]*\]/g, '').trim();
            return stamps.map(s => ({ at: (Number(s[1]) * 60 + Number(s[2])) * 1000, text }));
        }).sort((a, b) => a.at - b.at);
    });
    const current = $derived(lines ? lines.findLastIndex(l => l.at <= pos + ajuste) : -1);
    const hayLetra = $derived(!!(lines?.length || lyrics?.plain));
    function centrar(caja, i, instant) {
        if (!caja || Date.now() - userScrolled < 4000) return;   // si estás leyendo más abajo, no te mueve
        const line = caja.querySelector(`[data-i="${i}"]`);
        if (line) caja.scrollTo({
            top: caja.scrollTop + line.getBoundingClientRect().top - caja.getBoundingClientRect().top - (caja.clientHeight - line.offsetHeight) / 2,
            behavior: instant ? 'instant' : 'smooth'
        });
    }
    $effect(() => {
        const key = current + '|' + !!cajaInline + '|' + !!cajaGrande;
        if (key === lastKey) return;
        const instant = current <= 2 || key.slice(key.indexOf('|')) !== lastKey.slice(lastKey.indexOf('|'));   // al abrir/cerrar la letra ampliada no se desliza
        lastKey = key;
        centrar(cajaInline, current, instant); centrar(cajaGrande, current, instant);
    });

    const time = ms => { const s = Math.max(0, Math.floor((ms || 0) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    function close() { if (history.state?.cancion) history.back(); else onclose?.(); }
    const back = () => onclose?.();
    const key = e => { if (e.key !== 'Escape' || sheet?.open) return; if (ampliada) ampliada = false; else close(); };

    $effect(() => suscribirMusica());
    $effect(() => ritmoPantalla());
    onMount(() => {
        history.pushState({ ...(history.state || {}), cancion: true }, '');
        addEventListener('popstate', back);
        addEventListener('keydown', key);
        document.addEventListener('visibilitychange', alVolver);
        window.scrollTo({top:0});
        document.body.style.overflow = 'hidden';
        destinosSpotify().then(r=>targets=r).catch(()=>{});
        rafId = requestAnimationFrame(cuadro);
    });
    onDestroy(() => {
        cancelAnimationFrame(rafId); clearTimeout(refresh);
        removeEventListener('popstate', back); removeEventListener('keydown', key); document.removeEventListener('visibilitychange', alVolver);
        document.body.style.overflow = '';
    });
</script>

<svelte:window bind:innerWidth={ancho}/>
{#snippet cola()}
    {#if ofrecerPasar}
        <button class="destination" onclick={pasarAqui}><b>Pasar la música a este iPhone</b><small>Si ya abriste Spotify aquí, toca para continuar</small></button>
    {/if}
    {#if !track?.queue?.length && repeat === 'track'}
        <h2>A continuación</h2>
        <p class="muted">Se repite esta canción.</p>
    {:else if track?.queue?.length}
        <h2>A continuación</h2>
        {#each track.queue as item, i (i)}
            <div class="siguiente">
                {#if item.image}<img src={item.image} alt=""/>{/if}
                <div class="grow"><b>{item.title}</b><small>{item.artists?.join(', ')}</small></div>
                {#if item.durationMs}<small>{time(item.durationMs)}</small>{/if}
            </div>
        {/each}
    {/if}
{/snippet}
{#snippet lineas()}
    {#if lyrics === null}<p class="note">Buscando la letra…</p>
    {:else if lines?.length}
        {#each lines as line, i (i)}
            <button class="line" class:past={i < current} class:now={i === current} data-i={i} onclick={() => seek(line.at - ajuste)}>{line.text || '♪'}</button>
        {/each}
    {:else if lyrics.plain}
        {#each lyrics.plain.split(/\r?\n/) as row, i (i)}<p class="line static">{row || ' '}</p>{/each}
        <p class="note">Esta letra no viene sincronizada.</p>
    {:else if lyrics.instrumental}<p class="note">Es una pieza instrumental.</p>
    {:else}<p class="note">{lyrics.failed ? 'No se pudo consultar la letra ahora.' : 'No se encontró la letra de esta canción.'}</p>{/if}
{/snippet}

<div class="screen" class:conletra={hayLetra} role="dialog" aria-modal="true" aria-label="Canción en reproducción" style:--tone={color} style:--tone2={color2}>
    {#if track?.image}<div class="blur" style:background-image="url({track.image})"></div>{/if}
    <div class="shade"></div>
    <header>
        <button class="icon" onclick={close} aria-label="Cerrar"><ChevronDown size={26} /></button>
        <div class="where"><small>SONANDO EN</small><b>{track?.device?.name || 'Spotify'}{track?.shared ? ' · otra cuenta' : ''}</b></div>
        <button class="icon" aria-label="Más opciones y elegir dónde suena" aria-haspopup="dialog" disabled={!!pending} onclick={pickTarget}><Ellipsis size={20} /></button>
    </header>
    {#if enlaceSpotify(abrirSpotify) && !ofrecerPasar}
        <button class="abrir-spotify" onclick={() => abrirSpotifyAqui(abrirSpotify)}><b>Abrir Spotify en este iPhone</b><small>Después vuelve a Casita y toca «Pasar la música a este iPhone»</small></button>
    {:else if ofrecerPasar && abrirSpotify}
        <button class="abrir-spotify" onclick={pasarAqui}><b>Pasar la música a este iPhone</b><small>Si ya abriste Spotify aquí, toca para continuar</small></button>
    {/if}

    {#if !track}
        <div class="empty"><Music size={40} /><p>No suena nada en Spotify ahora.</p><button class="pill" onclick={close}>Volver</button></div>
    {:else}
        <div class="body">
            <section class="player">
                {#if track.image}<img class="cover" src={track.image} alt="Carátula de {track.album || track.title}" />{:else}<div class="cover none"><Music size={64} /></div>{/if}
                <div class="meta"><h1>{track.title}</h1><p>{track.artists.join(', ')}</p></div>
                <div class="progreso">
                    <input type="range" min="0" max={track.durationMs || 1} step="1000" value={pos}
                        style:--done={(pos / (track.durationMs || 1) * 100) + '%'}
                        oninput={e => { dragging = true; pos = Number(e.currentTarget.value); }}
                        onchange={e => seek(Number(e.currentTarget.value))} aria-label="Posición de la canción" />
                    <div class="times"><span>{time(pos)}</span><span>-{time((track.durationMs || 0) - pos)}</span></div>
                </div>
                <div class="controls">
                    {#if !alexa}<button class="icon lado" class:on={shuffle} aria-pressed={shuffle} onclick={alternarShuffle} aria-label="Aleatorio"><Shuffle size={22} /></button>{/if}
                    <button class="icon" onclick={() => mover('previous')} aria-label="Anterior"><SkipBack size={30} fill="currentColor" /></button>
                    <button class="play" onclick={() => mover(track.playing ? 'pause' : 'play')} aria-label={track.playing ? 'Pausar' : 'Reproducir'}>{#if track.playing}<Pause size={30} fill="currentColor" />{:else}<Play size={30} fill="currentColor" />{/if}</button>
                    <button class="icon" onclick={() => mover('next')} aria-label="Siguiente"><SkipForward size={30} fill="currentColor" /></button>
                    {#if !alexa}<button class="icon lado" class:on={repeat !== 'off'} aria-pressed={repeat !== 'off'} onclick={ciclarRepeat}
                        aria-label={repeat === 'off' ? 'Repetir: apagado' : repeat === 'context' ? 'Repetir la lista' : 'Repetir esta canción'}>
                        {#if repeat === 'track'}<Repeat1 size={22} />{:else}<Repeat size={22} />{/if}</button>{/if}
                </div>
                {#if !movil}
                    <div class="volume">
                        {#if track.device?.volume != null}
                            <Volume2 size={18} /><input type="range" min="0" max="100" value={track.device.volume} style:--done={track.device.volume + '%'} onchange={e => control('volume', { pct: Number(e.currentTarget.value) })} aria-label="Volumen" />
                        {/if}
                    </div>
                {/if}
            </section>

            <aside>
                {#if movil}
                    <button class="chip-aparato" onclick={pickTarget} aria-label="Cambiar dónde suena"><MonitorSpeaker size={16} /><span>{track.device?.name || 'Elegir aparato'}{track.shared ? ' · otra cuenta' : ''}</span></button>
                {:else}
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
                    {@render cola()}
                {/if}
            </aside>
            <section class="lyrics" aria-label="Letra de la canción" bind:this={cajaInline} onwheel={() => userScrolled = Date.now()} onpointercancel={() => userScrolled = Date.now()}>
                <div class="lyrics-cab"><h2>Letra {lines?.length?' · Sincronizada':''}</h2>
                    {#if hayLetra}<button class="ampliar" onclick={() => ampliada = true} aria-label="Ampliar letra"><Maximize2 size={15} />Ampliar letra</button>{/if}
                </div>
                {@render lineas()}
                <p class="source">Letra de LRCLIB</p>
            </section>
        </div>

        {#if ampliada}
            <div class="grande" role="dialog" aria-modal="true" aria-label="Letra ampliada">
                <button class="icon cerrar-grande" onclick={() => ampliada = false} aria-label="Cerrar la letra ampliada"><X size={24} /></button>
                <div class="grande-letra" role="region" aria-label="Letra" bind:this={cajaGrande} onwheel={() => userScrolled = Date.now()} onpointercancel={() => userScrolled = Date.now()}>
                    {@render lineas()}
                </div>
                <div class="mini">
                    {#if track.image}<img src={track.image} alt="" />{:else}<span class="mini-none"><Music size={20} /></span>{/if}
                    <div class="grow"><b>{track.title}</b><small>{track.artists.join(', ')}</small></div>
                    <button class="icon" onclick={() => mover(track.playing ? 'pause' : 'play')} aria-label={track.playing ? 'Pausar' : 'Reproducir'}>{#if track.playing}<Pause size={24} fill="currentColor" />{:else}<Play size={24} fill="currentColor" />{/if}</button>
                    <button class="icon" onclick={() => mover('next')} aria-label="Siguiente"><SkipForward size={24} fill="currentColor" /></button>
                </div>
            </div>
        {/if}
    {/if}
    <dialog bind:this={sheet} aria-label="Elegir dónde suena">
        <header><strong>Opciones</strong><button class="icon" aria-label="Cerrar opciones" onclick={() => sheet.close()}><ChevronDown /></button></header>
        {#if errorMessage}<p role="alert">{errorMessage}</p>{/if}
        {#if pending}<p role="status">Conectando con {pending}…</p>{/if}
        {#if !track}<p>No suena nada en Spotify ahora.</p>
        {:else}
            {#if movil && track.device?.volume != null}
                <div class="volume hoja-volumen"><Volume2 size={18} /><input type="range" min="0" max="100" value={track.device.volume} style:--done={track.device.volume + '%'} onchange={e => control('volume', { pct: Number(e.currentTarget.value) })} aria-label="Volumen" /></div>
            {/if}
            {#if !alexa}
                <button class="destination" disabled={buscando} onclick={parecidas}><b><Sparkles size={14} /> Añadir parecidas</b><small>{buscando ? 'Buscando…' : 'Agrega a la cola canciones de los mismos artistas'}</small></button>
            {/if}
            {#if lines?.length}
                <div class="ajuste" role="group" aria-label="Ajuste de la letra">
                    <span>Letra {textoAjuste}</span>
                    <button class="pill chico" onclick={() => ajustar(-500)}>−0,5 s</button>
                    <button class="pill chico" onclick={() => ajustar(500)}>+0,5 s</button>
                    {#if ajuste}<button class="pill chico plano" onclick={() => ajustar(0)}>Quitar</button>{/if}
                </div>
            {/if}
            <h2>Sonando en</h2>
            {#if targets}
                {#each targets.devices as d}
                    {@const active = (track.device?.id ? track.device.id === d.id : d.active) && !!track.shared === !!d.shared}
                    <button class="destination" aria-current={active} disabled={!!pending} onclick={() => playOn(d, 'spotify')}>
                        <b>{d.name}</b><small>{d.shared ? 'Otra cuenta' : 'Spotify'}{active ? (track.playing ? ' · Sonando aquí' : ' · En pausa aquí') : ''}</small>
                    </button>
                {/each}
                {#if miIphoneAparte(targets)}
                    <button class="destination" disabled={!!pending} onclick={() => playOn({ name:'Mi iPhone' }, 'iphone')}>
                        <b>Mi iPhone</b><small>{targets.telefono.esteEquipo ? 'Abre Spotify en este iPhone' : 'Te aviso en tu teléfono'}</small>
                    </button>
                {/if}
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
            {#if movil}{@render cola()}{/if}
        {/if}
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
    /* flex:none: en Safari una línea de dos renglones se encogía dentro de la columna con scroll y se encimaba con la siguiente */
    .abrir-spotify { position:relative; z-index:3; display:grid; gap:2px; margin:0 max(16px,5vw) 8px; padding:12px 16px; min-height:56px; border-radius:16px; border:0; text-align:left;
        background:#1ed760; color:#06240f; font:inherit; cursor:pointer; box-shadow:0 8px 24px rgb(0 0 0 / .3); }
    .abrir-spotify b { font-size:16px; } .abrir-spotify small { font-size:12.5px; opacity:.85; }
    .line { display:block; flex:none; width:100%; min-height:44px; height:auto; margin:0; border:0; background:none; text-align:left; white-space:normal;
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
        /* sin letra la carátula es grande; con letra se queda en ~32 % del alto para que la letra tenga sitio */
        .cover { width:min(94%,max(180px,calc(100dvh - 470px))); align-self:center; margin-bottom:8px; }
        .screen.conletra .cover { width:min(94%,32dvh); }
        .progreso { margin-block:-8px 4px; }
        .play { width:74px; height:74px; }
        .controls { gap:20px; }
        .meta h1 { font-size:clamp(21px,6.15vw,24px); }
        .lyrics { min-height:180px; height:100%; font-size:18px; padding:14px 18px; }
        .chip-aparato { display:flex; align-items:center; gap:8px; max-width:100%; margin:0 auto; min-height:40px; padding:6px 14px; border:1px solid var(--line-2);
            border-radius:999px; background:rgb(255 255 255 / .07); backdrop-filter:blur(12px); color:inherit; font:inherit; font-size:13px; cursor:pointer; }
        .chip-aparato span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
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

    .controls .lado { width:44px; height:44px; opacity:.6; } .controls .lado.on { opacity:1; color:var(--good-ink); }
    .lyrics-cab { display:flex; align-items:center; justify-content:space-between; gap:10px; }
    .lyrics-cab h2 { margin:0 0 10px; }
    .ampliar { display:inline-flex; align-items:center; gap:6px; min-height:36px; margin-bottom:6px; padding:4px 12px; border:1px solid var(--line-2); border-radius:999px; background:rgb(255 255 255 / .08); color:var(--ink); font:inherit; font-size:12.5px; cursor:pointer; }
    .grande { position:absolute; inset:0; z-index:5; display:flex; flex-direction:column; padding:max(10px, env(safe-area-inset-top)) max(16px,5vw) max(12px, env(safe-area-inset-bottom));
        background:linear-gradient(180deg, color-mix(in srgb,var(--tone) 75%,#0b0b0e), color-mix(in srgb,var(--tone2) 65%,#0b0b0e) 70%, #0b0b0e); }
    .cerrar-grande { align-self:flex-end; background:rgb(255 255 255 / .1); backdrop-filter:blur(12px); }
    .grande-letra { flex:1; min-height:0; overflow-y:auto; scrollbar-width:none; overscroll-behavior:contain; display:flex; flex-direction:column; gap:6px; padding:12px 0 90px; max-width:900px; width:100%; margin:0 auto; }
    .grande-letra .line { font-size:clamp(26px,7.2vw,44px); font-weight:800; line-height:1.2; padding:8px 0; letter-spacing:-.02em; }
    .grande-letra .line.now { font-size:clamp(26px,7.2vw,44px); }
    .grande-letra .line.static { font-size:clamp(20px,5vw,30px); }
    .mini { display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:18px; background:rgb(0 0 0 / .45); backdrop-filter:blur(18px); border:1px solid var(--line-2); max-width:900px; width:100%; margin:0 auto; }
    .mini img, .mini-none { width:44px; height:44px; border-radius:10px; flex:none; object-fit:cover; display:grid; place-items:center; background:var(--line-3); }
    .mini .grow { min-width:0; display:grid; } .mini .grow b, .mini .grow small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .mini .grow small { color:var(--ink-2); font-size:12.5px; }
    dialog { overflow-y:auto; }
    dialog h2 { margin:14px 0 4px; }
    .hoja-volumen { padding:6px 4px; } .hoja-volumen input { flex:1; width:100%; height:40px; -webkit-appearance:none; appearance:none; border:0; padding:0; margin:0; background:linear-gradient(90deg, var(--ink) var(--done), var(--line-3) var(--done)) center / 100% 4px no-repeat; }
    .ajuste { display:flex; align-items:center; gap:8px; margin-top:8px; flex-wrap:wrap; } .ajuste span { flex:1; min-width:110px; font-size:14px; }
    .pill.chico { padding:8px 14px; font-size:13px; min-height:40px; } .pill.plano { background:var(--line-2); color:var(--ink); }
    .destination b { display:flex; align-items:center; gap:6px; }
</style>
