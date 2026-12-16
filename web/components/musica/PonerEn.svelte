<script>
    // «Poner en»: elegir dónde suena una canción o lista. Aparatos de Spotify, TV LG (abre Spotify sola) y Echo con su
    // propio Spotify. Con `preferido` (el último aparato) suena directo ahí si sigue disponible; si no, se abre la hoja.
    import { destinosSpotify, cuentaDestino, cuentaPista, buscarDestino, ponerEnEcho, ponerEnTv, miIphoneAparte, pasarAMiIphone } from '../../lib/spotify-destinos.js';
    import { post, toast } from '../../lib/api.svelte.js';
    import { refrescarLuego } from '../../lib/musica.svelte.js';
    import { Music, Tv, Speaker, Smartphone, Monitor } from '@lucide/svelte';

    // item: { title, uri, artists, kind, offset?: { uri }, aleatorio?: boolean }  ·  ahora: lo que suena (para marcar «Sonando ahora»)
    let { item, preferido = null, ahora = null, onclose, onhecho } = $props();
    let targets = $state(null), activo = $state(false), opening = $state(''), resuelto = $state(false), cerrado = false;

    const deviceIcon = type => /speaker/i.test(type) ? Speaker : /smartphone/i.test(type) ? Smartphone : Monitor;
    const aqui = d => !!ahora?.device && (ahora.device.id ? ahora.device.id === d.id : d.active) && !!ahora.shared === !!d.shared;
    const estado = d => aqui(d) ? (ahora.playing ? 'Sonando ahora' : 'En pausa') : d.shared ? 'Otra cuenta' : 'Spotify Connect';

    function cerrar(hecho = false) {
        if (cerrado) return;
        cerrado = true;
        if (hecho) { refrescarLuego(); onhecho?.(); }
        onclose?.();
    }
    async function enSpotify(d) {
        if (activo) return;
        activo = true;
        try {
            // «Aleatorio»: se activa antes de reproducir; si el aparato aún no estaba activo, se repite al terminar
            let barajado = !item.aleatorio;
            if (item.aleatorio) barajado = await post('/api/spotify/shuffle', { on: true, ...cuentaPista(d) }).then(() => true, () => false);
            await post('/api/spotify/playlist', { uri: item.uri, ...cuentaDestino(d), ...(item.offset ? { offset: item.offset } : {}) });
            if (!barajado) await post('/api/spotify/shuffle', { on: true, ...cuentaPista(d) }).catch(() => {});
            cerrar(true);
        }
        catch (error) { toast(error.message, true); cerrar(); }
        finally { activo = false; }
    }
    // la Echo pone la canción o lista con la cuenta de Spotify que ella tiene vinculada
    async function enEcho(echo) {
        if (activo) return;
        activo = true;
        try { await ponerEnEcho(echo, item); toast('Pidiéndole a ' + echo.name + ' que ponga ' + item.title); cerrar(true); }
        catch (error) { toast(error.message, true); cerrar(); }
        finally { activo = false; }
    }
    async function enMiIphone() {
        if (activo) return;
        activo = true;
        try { const r = await pasarAMiIphone(); toast(r.mensaje, r.via === 'sin-avisos'); cerrar(r.via !== 'sin-avisos'); }
        catch (error) { toast(error.message, true); cerrar(); }
        finally { activo = false; }
    }
    async function enTv(tv) {
        if (activo) return;
        activo = true;
        opening = tv.id;
        try { await ponerEnTv(tv, item.uri); toast('Sonando en ' + tv.name); cerrar(true); }
        catch (error) { toast(error.message, true); }
        opening = '';
        activo = false;
    }

    (async () => {
        try { targets = await destinosSpotify(); }
        catch (error) { toast(error.message, true); cerrar(); return; }
        if (preferido) {
            const hallado = buscarDestino(preferido, targets);
            // sin enlace de Spotify no se puede poner una canción en una TV o un aparato: se deja elegir
            if (hallado?.tipo === 'echo') return void enEcho(hallado.destino);
            if (hallado && item.uri) return void (hallado.tipo === 'tv' ? enTv(hallado.destino) : enSpotify(hallado.destino));
        }
        resuelto = true;
    })();
</script>

{#if !preferido || resuelto}
    <div class="sheet-bg" role="presentation" onclick={() => cerrar()}></div>
    <div class="sheet" role="dialog" aria-label="Elegir dónde suena">
        <header><Music size={17} /><h2 class="grow">¿Dónde suena “{item.title}”?</h2><button class="btn sm" onclick={() => cerrar()}>Cerrar</button></header>
        {#if !targets}<p class="muted">Buscando aparatos…</p>
        {:else}
            <ul class="targets">
                {#each targets.devices as d (d.id)}{@const Icon = deviceIcon(d.type)}
                    <li><button disabled={activo} onclick={() => item.uri ? enSpotify(d) : toast('Esta canción no tiene enlace de Spotify. Búscala y ponla desde Música.', true)}><Icon size={18} /><span class="grow">{d.name}</span>{#if aqui(d) || d.shared}<small class="muted">{estado(d)}</small>{/if}</button></li>
                {/each}
                {#if miIphoneAparte(targets)}
                    <li><button disabled={activo} onclick={enMiIphone}><Smartphone size={18} /><span class="grow">Mi iPhone</span><small class="muted">{targets.telefono.esteEquipo ? 'Abre Spotify en este iPhone' : 'Te aviso en tu teléfono'}</small></button></li>
                {/if}
                {#each targets.echos as echo (echo.serial)}
                    <li><button disabled={activo} onclick={() => enEcho(echo)}><Speaker size={18} /><span class="grow">{echo.name}</span><small class="muted">Con el Spotify de la Alexa</small></button></li>
                {/each}
                {#each targets.tvs as tv (tv.id)}
                    <li><button disabled={activo || !!opening || !item.uri} onclick={() => enTv(tv)}><Tv size={18} /><span class="grow">{tv.name}</span><small class="muted">{opening === tv.id ? 'Abriendo Spotify…' : tv.online ? 'Abre Spotify en la TV' : 'Enciende la TV y abre Spotify'}</small></button></li>
                {/each}
            </ul>
            {#if !targets.devices.length && !targets.tvs.length && !targets.echos?.length}<p class="muted">Spotify no ve ningún aparato ahora.</p>{/if}
            <p class="muted small">¿Falta este teléfono o la computadora? Abre la app de Spotify ahí un momento y vuelve a tocar Poner. <a href="spotify:" class="link">Abrir Spotify</a></p>
            {#if targets.alexas.length}<p class="muted small">Veo {targets.alexas.length === 1 ? 'una Alexa' : targets.alexas.length + ' Alexa'} en la red ({targets.alexas.map(a => a.name).join(', ')}) que Spotify todavía no ve. En la app Alexa: Más › Ajustes › Música y podcasts › Spotify › Vincular cuenta.</p>{/if}
        {/if}
    </div>
{/if}

<style>
    .sheet-bg { position:fixed; inset:0; background:color-mix(in srgb,var(--bg) 60%,transparent); z-index:84; }
    .sheet { position:fixed; left:50%; bottom:max(16px, env(safe-area-inset-bottom)); transform:translateX(-50%); width:min(460px, calc(100vw - 20px)); max-height:75vh; overflow:auto; z-index:85; background:var(--surface); border:1px solid var(--line); border-radius:18px; padding:14px; box-shadow:0 18px 50px var(--line-2); display:grid; gap:10px; }
    header { display:flex; align-items:center; gap:8px; } h2 { font-size:15px; margin:0; }
    .targets { list-style:none; margin:0; padding:0; display:grid; gap:6px; }
    .targets button { width:100%; min-height:48px; display:flex; align-items:center; gap:10px; padding:8px 12px; border:1px solid var(--line); border-radius:12px; background:var(--surface-2); color:var(--ink); font:inherit; text-align:left; cursor:pointer; }
    .targets button:disabled { opacity:.6; } .targets small { flex:none; max-width:46%; white-space:normal; }
    .targets li { display:grid; gap:4px; }
    .grow { flex:1; min-width:0; overflow-wrap:anywhere; }
    p { margin:0; }
</style>
