<script module>
    export async function biblioteca(get) {
        const pendientes = await get('/api/media/jellyfin/resume');
        if (!Array.isArray(pendientes)) return [];
        const lista = pendientes.length ? pendientes : await get('/api/media/jellyfin/latest');
        return Array.isArray(lista) ? lista.slice(0, 4).map(item => ({
            ...item, progress: Math.max(0, Math.min(100, Math.round(Number(item.progress) || 0)))
        })) : [];
    }

    export async function sonido(get, pausa) {
        // Spotify y el estado de Alexa se piden a la vez; luego, todas las Echo en paralelo.
        const [pista, alexa] = await Promise.all([get('/api/spotify/now-playing'), get('/api/alexa/status')]);
        const spotify = pista?.title ? {
            title: pista.title, artist: pista.artists?.join(', '), image: pista.image,
            device: pista.device?.name, playing: pista.playing, serial: pista.serial ?? null, shared:pista.shared, owner:pista.owner,
            durationMs:pista.durationMs, progressMs:pista.progressMs, uri:pista.uri
        } : null;
        if (spotify?.playing) return spotify;

        // Solo mantenemos el botón de reanudar si la pausa se pidió desde Inicio.
        let detenida = spotify?.playing === false && pausa?.serial === null && pausa.title === spotify.title ? spotify : null;
        if (!alexa?.connected) return detenida;
        const aparatos = ((await get('/api/alexa/devices')) || []).filter(d => d.online && d.serial);
        const lecturas = await Promise.all(aparatos.map(async ({ serial, name }) => {
            const info = await get('/api/alexa/now-playing?serial=' + encodeURIComponent(serial));
            if (!info) return null;
            const actual = { ...info, serial, device: name, playing: info.state === 'PLAYING' };
            // Por Spotify Connect, Alexa a veces no trae la canción ni la carátula: se buscan en Spotify por el nombre de la Echo.
            if (!info.title || !info.image) {
                const sp = await get('/api/spotify/now-playing?device=' + encodeURIComponent(name));
                if (sp?.title) Object.assign(actual, { title: info.title || sp.title, artist: info.artist || sp.artists?.join(', '), image: info.image || sp.image,
                    durationMs: info.durationMs || sp.durationMs, progressMs: info.progressMs ?? sp.progressMs, playing: actual.playing || !!sp.playing });
            }
            return actual;
        }));
        for (const actual of lecturas) {
            if (!actual) continue;
            if (actual.playing) return actual;
            if (actual.state === 'PAUSED' && pausa?.serial === actual.serial && pausa.title === actual.title) detenida = actual;
        }
        return detenida;
    }
</script>

<script>
    let cancion = $state(false);
    function abrirPista() {
        if (actual.serial) {
            location.hash='#dispositivos?echo='+encodeURIComponent(actual.serial);
            return;
        }
        cancion=true;
    }
    import { api, ui } from '../lib/api.svelte.js';
    import { cargar } from '../lib/cargar.js';
    import { hace } from '../lib/spotify-destinos.js';
    import { musica, suscribirMusica, enviarMusica, refrescarMusica } from '../lib/musica.svelte.js';
    import PonerEn from './musica/PonerEn.svelte';
    import Esqueleto from './musica/Esqueleto.svelte';
    import { Speaker, ChevronRight, Music, Film, SkipBack, Pause, Play, SkipForward } from '@lucide/svelte';

    let { library=false, span=2, only=false } = $props();
    let progress=$state(0), poner=$state(null), titulos = $state([]);
    // Lo que suena sale del almacén compartido: un solo sondeo para Inicio, Resumen y Entretenimiento.
    const actual = $derived(musica.actual);
    const ultima = $derived(musica.ultima);
    const sinCuenta = $derived(!!musica.cuenta && musica.cuenta.connected === false);
    const repetible = $derived(!!ultima && !!(ultima.uri || ultima.serial));
    function time(ms) {
        const seconds=Math.floor(ms/1000);
        return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    }
    $effect(()=>{
        const track=actual;
        progress=track?.progressMs||0;
        if(!track?.durationMs || !track.playing) return;
        const start=Date.now();
        const timer=setInterval(()=>progress=Math.min(track.durationMs,(track.progressMs||0)+Date.now()-start),1000);
        return ()=>clearInterval(timer);
    });

    $effect(() => { if (!library) return suscribirMusica(); });
    $effect(() => {
        if (!library) return;
        ui.refresh;
        let control;
        function cargar() {
            control?.abort();
            if (document.hidden) return;
            control = new AbortController();
            const { signal } = control;
            const get = path => signal.aborted ? null : api(path, { signal }).catch(() => null);
            biblioteca(get).catch(() => []).then(lista => {
                if (!signal.aborted) titulos = lista;
            });
        }
        // App.svelte también incrementa ui.refresh al volver a primer plano.
        const ocultar = () => { if (document.hidden) control?.abort(); };
        document.addEventListener('visibilitychange', ocultar);
        const reloj = setInterval(cargar, 30000);
        cargar();
        return () => {
            clearInterval(reloj);
            control?.abort();
            document.removeEventListener('visibilitychange', ocultar);
        };
    });

    // «Ponerla otra vez»: el selector pone la canción directo en el último aparato si sigue disponible
    const ponerOtraVez = () => poner = { ...ultima, kind: ultima.uri?.startsWith('spotify:playlist') ? 'playlist' : 'track' };
    const donde = u => [u.device && 'en ' + u.device, u.at ? hace(u.at) : ''].filter(Boolean).join(' · ');
</script>

{#snippet portada(src, Icon)}
    {#key src}
        <span class="arte">
            <Icon size={20} />
            {#if src}<img {src} alt="" referrerpolicy="no-referrer" onerror={e => e.currentTarget.hidden = true} />{/if}
        </span>
    {/key}
{/snippet}

{#if !library || titulos.length || only}
    <section style:--span={span} class:music={!library}>
        {#if !library}
            <header>
                <h2>Sonando ahora</h2>
                <a href={actual?.serial?'#dispositivos?echo='+encodeURIComponent(actual.serial):'#entretenimiento'}>{actual?.serial?'Alexa':'Spotify'} <ChevronRight size={14}/></a>
            </header>
            {#if actual}
                <div class="pista">
                    <button class="fila" aria-label={actual.serial?'Abrir controles de Alexa':'Abrir la canción'}
                        onclick={abrirPista}>
                        {@render portada(actual.image, Music)}
                        <span class="datos">
                            <b>{actual.title || actual.source || 'Alexa'}</b>
                            {#if actual.artist}<small>{actual.artist}</small>{/if}
                            {#if actual.device}<small class="device"><Speaker size={13}/>{actual.device}</small>{/if}
                        </span>
                        <ChevronRight size={17}/>
                    </button>
                    {#if actual.durationMs}
                        <div class="progress">
                            {time(progress)}<span><i style:width={progress*100/actual.durationMs+'%'}></i></span>{time(actual.durationMs)}
                        </div>
                    {/if}
                    <div class="controles">
                        <button disabled={musica.ocupado} aria-label="Anterior" onclick={() => enviarMusica('previous')}><SkipBack size={18}/></button>
                        <button disabled={musica.ocupado} class="principal" aria-label={actual.playing ? 'Pausar' : 'Reproducir'} onclick={() => enviarMusica(actual.playing ? 'pause' : 'play')}>
                            {#if actual.playing}<Pause size={20} fill="currentColor"/>{:else}<Play size={20} fill="currentColor"/>{/if}
                        </button>
                        <button disabled={musica.ocupado} aria-label="Siguiente" onclick={() => enviarMusica('next')}><SkipForward size={18}/></button>
                        {#if !actual.serial}<button class="letter-link" onclick={abrirPista}>Letra y cola <ChevronRight size={14}/></button>{/if}
                    </div>
                </div>
            {:else}
                {#if !musica.cargado}
                    <div class="pista vacia"><Esqueleto variante="tarjeta" etiqueta="Consultando la reproducción"/></div>
                {:else if sinCuenta}
                    <div class="quiet aviso">
                        <Music size={24}/>
                        <span>Spotify no está conectado.</span>
                        <a class="accion" href="#entretenimiento?vista=musica">Conectar Spotify <ChevronRight size={14}/></a>
                    </div>
                {:else if musica.error}
                    <div class="quiet aviso" role="alert">
                        <Music size={24}/>
                        <span>No se pudo consultar la música.</span>
                        <button class="accion" onclick={refrescarMusica}>Reintentar</button>
                    </div>
                {:else if ultima}
                    <div class="pista ultima">
                        <div class="fila">
                            {@render portada(ultima.image, Music)}
                            <span class="datos">
                                <small class="etiqueta">Lo último que sonó</small>
                                <b>{ultima.title}</b>
                                {#if ultima.artists?.length}<small>{ultima.artists.join(', ')}</small>{/if}
                                {#if donde(ultima)}<small class="device"><Speaker size={13}/>{donde(ultima)}</small>{/if}
                            </span>
                        </div>
                        {#if repetible}
                            <div class="controles">
                                <button class="repetir" disabled={!!poner} onclick={ponerOtraVez}><Play size={16} fill="currentColor"/>Ponerla otra vez</button>
                            </div>
                        {/if}
                    </div>
                {:else}
                    <a href="#entretenimiento" class="quiet"><Music size={24}/> Elige música en Entretenimiento</a>
                {/if}
            {/if}
        {:else}
            <h2>Para ver</h2>
            <div class="lista">
                {#each titulos as item (item.id)}
                    <a class="fila" href="#entretenimiento?vista=ahora">
                        {@render portada(item.poster, Film)}
                        <div>
                            <b>{item.series || item.title}</b>
                            {#if item.series}<small>{item.title}</small>{/if}
                            <progress aria-label="Progreso" max="100" value={item.progress}></progress>
                        </div>
                    </a>
                {:else}
                    <a href="#entretenimiento">Buscar películas y series</a>
                {/each}
            </div>
        {/if}
    </section>
{/if}

{#if poner}
    <PonerEn item={poner} preferido={ultima} ahora={musica.spotify} onclose={() => poner = null} />
{/if}

{#if cancion}
    {#await cargar(() => import('./PantallaCancion.svelte'), 'el reproductor', () => cancion = false)}
    {:then module}
        <module.default onclose={() => cancion = false}/>
    {:catch}
    {/await}
{/if}

<style>
    section { grid-column:span var(--span); min-width:0; border-radius:20px; background:var(--surface); border:1px solid var(--line-2); padding:18px; container-type:inline-size; display:flex; flex-direction:column; }
    .music { background:linear-gradient(140deg,color-mix(in srgb,var(--crit) 16%,transparent),transparent 65%),var(--surface); }
    header,.pista,.fila,.controles,.progress,a,.device { display:flex; align-items:center; gap:10px; }
    header { justify-content:space-between; margin-bottom:12px; }
    a { gap:2px; font-size:13.5px; text-decoration:none; }
    h2 { margin:0; font-size:11.5px; letter-spacing:.07em; text-transform:uppercase; color:var(--ink-3); font-weight:600; }
    .pista { position:relative; flex-direction:column; align-items:stretch; padding-left:142px; margin-block:auto; }
    .fila { color:var(--ink); text-decoration:none; font-size:19px; line-height:1.25; overflow-wrap:anywhere; }
    .fila div, .datos { flex:1; min-width:0; }
    small { display:block; color:var(--ink-2); font-size:14px; margin-top:2px; }
    .device { font-size:12.5px; color:var(--ink-3); gap:5px; }
    .arte { position:absolute; left:0; top:50%; transform:translateY(-50%); display:grid; place-items:center; flex:none; width:124px; height:124px; border-radius:16px; overflow:hidden; background:var(--surface-3); color:var(--ink-3); }
    img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
    button { padding:0; border:0; background:none; cursor:pointer; }
    button.fila { text-align:left; }
    button.fila > :global(svg) { display:none; }
    .controles button { width:44px; height:44px; display:grid; place-items:center; border-radius:50%; }
    .controles .principal { width:50px; height:50px; background:var(--brand-grad); color:var(--brand-ink); }
    .controles .letter-link { display:flex; margin-left:auto; width:auto; color:var(--accent-ink); font-size:13px; }
    button:disabled { opacity:.6; }
    .progress { font-size:11.5px; color:var(--ink-3); gap:8px; }
    .progress span { flex:1; height:4px; border-radius:2px; background:var(--surface-4); overflow:hidden; }
    i { display:block; height:100%; background:var(--brand-grad); }
    .quiet { flex:1; justify-content:center; gap:10px; min-height:78px; color:var(--ink-2); }
    .aviso { display:flex; align-items:center; flex-wrap:wrap; text-align:center; font-size:13.5px; }
    .accion { display:inline-flex; align-items:center; gap:2px; min-height:44px; padding:0 6px; color:var(--accent-ink); font-size:13.5px; font-weight:600; }
    .vacia { margin-block:auto; padding-left:0; }
    .vacia :global(.esq) { width:100%; }
    /* lo último que sonó: la carátula se queda, más apagada */
    .ultima .arte img { opacity:.65; filter:saturate(.75); }
    .etiqueta { margin:0 0 2px; font-size:11px; font-weight:700; letter-spacing:.07em; text-transform:uppercase; color:var(--ink-3); }
    .controles .repetir { width:auto; max-width:none; padding:0 20px; display:inline-flex; gap:8px; border-radius:999px; background:var(--brand-grad); color:var(--brand-ink); font-size:14px; font-weight:650; }
    .lista { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr)); gap:10px 16px; margin-top:10px; }
    .fila:hover b { color:var(--accent-ink); }
    a.fila { font-size:14px; }
    a .arte { position:relative; top:auto; transform:none; width:40px; height:60px; border-radius:6px; }
    progress { display:block; width:100%; height:7px; margin-top:6px; accent-color:var(--accent); }
    @container (width < 430px) {
        .pista { padding:0; }
        .arte { position:relative; top:auto; transform:none; width:60px; height:60px; border-radius:12px; }
        .fila { font-size:16px; }
        button.fila > :global(svg) { display:block; }
        .controles { justify-content:center; gap:min(4cqw,22px); }
        .controles .letter-link { display:none; }
    }
    @container (width < 210px) {
        .fila,header,.controles { flex-wrap:wrap; }
        .datos { flex-basis:100%; }
        .controles { gap:0; }
        .controles button { max-width:33%; }
    }
    @media(width < 820px) { section { grid-column:auto; padding:14px; }
        section.music { background:none; padding:0; border:0; }
        header { margin-bottom:10px; }
        header a { min-height:44px; margin-block:-12px; }
        .pista,.quiet { padding:14px; border-radius:20px; border:1px solid var(--line-2); background:linear-gradient(140deg,color-mix(in srgb,var(--crit) 16%,transparent),transparent 65%),var(--surface); }
        .controles .principal { width:54px; height:54px; }
        .controles { gap:22px; }
        .fila { gap:12px; } }
</style>
