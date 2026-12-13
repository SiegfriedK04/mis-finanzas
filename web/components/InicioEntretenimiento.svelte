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
        const pista = await get('/api/spotify/now-playing');
        const spotify = pista?.title ? {
            title: pista.title, artist: pista.artists?.join(', '), image: pista.image,
            device: pista.device?.name, playing: pista.playing, serial: null
        } : null;
        if (spotify?.playing) return spotify;

        // Solo mantenemos el botón de reanudar si la pausa se pidió desde Inicio.
        let detenida = spotify?.playing === false && pausa?.serial === null && pausa.title === spotify.title ? spotify : null;
        if (!(await get('/api/alexa/status'))?.connected) return detenida;
        const aparatos = await get('/api/alexa/devices');
        for (const { serial, name, online } of aparatos || []) {
            if (!online || !serial) continue;
            const info = await get('/api/alexa/now-playing?serial=' + encodeURIComponent(serial));
            if (!info) continue;
            const actual = { ...info, serial, device: name, playing: info.state === 'PLAYING' };
            if (actual.playing) return actual;
            if (info.state === 'PAUSED' && pausa?.serial === serial && pausa.title === info.title) detenida = actual;
        }
        return detenida;
    }
</script>

<script>
    import PantallaCancion from './PantallaCancion.svelte';
    let cancion = $state(false);
    import { api, post, ui } from '../lib/api.svelte.js';
    import { Music, Film, SkipBack, Pause, Play, SkipForward } from '@lucide/svelte';

    let actual = $state(null), titulos = $state([]), ocupado = $state(false);
    let revision = $state(0), pausa = null;

    $effect(() => {
        ui.refresh;
        revision;
        let control;
        function cargar() {
            control?.abort();
            if (document.hidden) return;
            control = new AbortController();
            const { signal } = control;
            const get = path => signal.aborted ? null : api(path, { signal }).catch(() => null);
            sonido(get, pausa).catch(() => null).then(valor => {
                if (signal.aborted) return;
                actual = valor;
                if (!valor || valor.serial !== pausa?.serial || valor.title !== pausa?.title) pausa = null;
            });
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

    async function enviar(action) {
        if (ocupado || !actual) return;
        const pista = actual;
        ocupado = true;
        try {
            if (pista.serial) await post('/api/alexa/command', { serial: pista.serial, action });
            else await post('/api/spotify/' + action);
            pausa = action === 'pause' ? pista : null;
            // El reproductor puede tardar en reflejar la orden aunque ya la aceptó.
            await new Promise(resolve => setTimeout(resolve, 700));
            revision++;
        } catch {
            // Inicio conserva los controles si el aparato no responde.
        } finally {
            ocupado = false;
        }
    }
</script>

{#snippet portada(src, Icon)}
    {#key src}
        <span class="arte">
            <Icon size={20} />
            {#if src}<img {src} alt="" referrerpolicy="no-referrer" onerror={e => e.currentTarget.hidden = true} />{/if}
        </span>
    {/key}
{/snippet}

{#if actual || titulos.length}
    <div class="entretenimiento">
        {#if actual}
            <section>
                <h2>Sonando ahora</h2>
                <div class="pista">
                    {#snippet datosPista()}
                        {@render portada(actual.image, Music)}
                        <span class="datos">
                            <b>{actual.title || actual.source || 'Alexa'}</b>
                            {#if actual.artist}<small>{actual.artist}</small>{/if}
                            <small>{actual.serial ? 'Alexa' : 'Spotify'}{actual.device ? ' · ' + actual.device : ''}</small>
                        </span>
                    {/snippet}
                    {#if !actual.serial}
                        <button class="fila" aria-label="Abrir la canción" onclick={() => cancion = true}>{@render datosPista()}</button>
                    {:else}
                        <div class="fila">{@render datosPista()}</div>
                    {/if}
                    <div class="controles">
                        <button disabled={ocupado} aria-label="Anterior" onclick={() => enviar('previous')}><SkipBack size={18}/></button>
                        <button disabled={ocupado} class="principal" aria-label={actual.playing ? 'Pausar' : 'Reproducir'} onclick={() => enviar(actual.playing ? 'pause' : 'play')}>
                            {#if actual.playing}<Pause size={20}/>{:else}<Play size={20}/>{/if}
                        </button>
                        <button disabled={ocupado} aria-label="Siguiente" onclick={() => enviar('next')}><SkipForward size={18}/></button>
                    </div>
                </div>
            </section>
        {/if}
        {#if titulos.length}
            <section>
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
                    {/each}
                </div>
            </section>
        {/if}
    </div>
{/if}

{#if cancion}<PantallaCancion onclose={() => cancion = false} />{/if}

<style>
    .entretenimiento { grid-column:1/-1; display:flex; flex-wrap:wrap; gap:14px; }
    section { flex:1 1 320px; min-width:0; border-radius:var(--radius); background:var(--surface); border:1px solid var(--line); padding:16px 18px; }
    section + section { flex:2 1 460px; }
    h2 { margin:0 0 10px; font-size:11.5px; letter-spacing:.1em; text-transform:uppercase; color:var(--ink-3); font-weight:600; }
    .pista,.fila,.controles { display:flex; align-items:center; gap:10px; }
    .pista { flex-wrap:wrap; justify-content:center; }
    .fila { flex:1 1 200px; color:var(--ink); text-decoration:none; font-size:14px; overflow-wrap:anywhere; }
    .fila div, .datos { flex:1; min-width:0; }
    small { display:block; color:var(--ink-3); font-size:12.5px; margin-top:3px; }
    .arte { position:relative; display:grid; place-items:center; flex:none; width:58px; height:58px; border-radius:10px; overflow:hidden; background:var(--surface-3); color:var(--ink-3); }
    img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
    button.fila { padding:0; border:0; background:none; text-align:left; cursor:pointer; }
    .controles button { width:44px; height:44px; display:grid; place-items:center; border-radius:50%; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink); cursor:pointer; }
    .principal { background:var(--brand-grad); color:var(--brand-ink); }
    button:disabled { opacity:.6; }
    .lista { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr)); gap:10px 16px; }
    a:hover b { color:var(--accent-ink); }
    a .arte { width:40px; height:60px; border-radius:6px; }
    progress { display:block; width:100%; height:7px; margin-top:6px; accent-color:var(--accent); }
    @media(max-width:600px) { section { padding:14px 16px; } }
</style>
