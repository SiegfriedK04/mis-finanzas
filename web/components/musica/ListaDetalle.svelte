<script>
    // Una lista de Spotify con sus canciones: portada, total, «Reproducir», «Aleatorio» y las canciones (de 50 en 50).
    // Tocar una canción (o los botones) pide dónde sonará con «Poner en»; lo decide quien abre esta hoja.
    import { api, post, toast } from '../../lib/api.svelte.js';
    import { Music, Play, Shuffle, ChevronDown, ListPlus } from '@lucide/svelte';

    // lista: { title, uri, image, tracks }  ·  onponer(item): abre «Poner en» con { …lista, kind:'playlist', offset?, aleatorio? }
    let { lista, onponer, onclose } = $props();
    let canciones = $state([]), totalLeido = $state(null), siguiente = $state(null), cargando = $state(true), error = $state(''), portadaLeida = $state('');
    const total = $derived(totalLeido ?? lista.tracks ?? null);
    const portada = $derived(lista.image || portadaLeida);

    async function cargar(offset = 0) {
        cargando = true; error = '';
        try {
            const r = await api('/api/spotify/playlist-tracks?uri=' + encodeURIComponent(lista.uri) + '&offset=' + offset);
            canciones = offset ? [...canciones, ...(r.tracks || [])] : (r.tracks || []);
            totalLeido = r.total ?? totalLeido;
            siguiente = r.next ?? null;
            portadaLeida = r.image || portadaLeida;
        } catch (e) { error = e.message || 'No se pudieron cargar las canciones de esta lista.'; }
        cargando = false;
    }
    cargar();

    const dur = ms => { const s = Math.round((ms || 0) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    const base = () => ({ title: lista.title, uri: lista.uri, image: portada, kind: 'playlist' });
    const reproducir = () => onponer({ ...base() });
    const aleatorio = () => onponer({ ...base(), aleatorio: true });
    const tocar = c => onponer({ ...base(), offset: { uri: c.uri } });
    // «Escuchar después»: la canción va a la cola de Spotify, sin interrumpir la que suena
    async function despues(c) {
        try { await post('/api/spotify/queue', { uris: [c.uri] }); toast('Sonará después de la actual'); } catch (e) { toast(e.message || 'No se pudo agregar a la cola', true); }
    }
    const key = e => { if (e.key === 'Escape') onclose?.(); };
</script>

<svelte:window onkeydown={key} />
<div class="fondo" role="presentation" onclick={() => onclose?.()}></div>
<div class="hoja" role="dialog" aria-modal="true" aria-label="Lista {lista.title}">
    <header>
        <button class="cerrar" onclick={() => onclose?.()} aria-label="Cerrar lista"><ChevronDown size={22} /></button>
        <span class="portada">{#if portada}<img src={portada} alt="" referrerpolicy="no-referrer" />{:else}<Music size={32} />{/if}</span>
        <div class="datos">
            <h2>{lista.title}</h2>
            <small class="muted">{total != null ? total + (total === 1 ? ' canción' : ' canciones') : 'Lista de Spotify'}</small>
            <div class="acciones">
                <button class="btn primary" onclick={reproducir}><Play size={15} />Reproducir</button>
                <button class="btn" onclick={aleatorio}><Shuffle size={15} />Aleatorio</button>
            </div>
        </div>
    </header>

    <div class="cuerpo">
        {#if error}
            <p class="muted" role="alert">{error}</p>
            <button class="btn sm" onclick={() => cargar(canciones.length ? siguiente ?? 0 : 0)}>Intentar otra vez</button>
        {/if}
        {#if canciones.length}
            <ul class="canciones">
                {#each canciones as c, i (c.uri + i)}
                    <li><button class="pista" onclick={() => tocar(c)} aria-label="Poner {c.title}">
                        <span class="mini">{#if c.image}<img src={c.image} alt="" loading="lazy" referrerpolicy="no-referrer" />{:else}<Music size={16} />{/if}</span>
                        <span class="grow"><b>{c.title}</b><small class="muted">{(c.artists || []).join(', ')}</small></span>
                        <small class="muted tiempo">{dur(c.durationMs)}</small>
                    </button><button class="despues" onclick={() => despues(c)} aria-label="Escuchar {c.title} después" title="Escuchar después"><ListPlus size={18} /></button></li>
                {/each}
            </ul>
        {:else if cargando}
            <p class="muted" role="status">Cargando canciones…</p>
        {:else if !error}
            <p class="muted">Esta lista no tiene canciones.</p>
        {/if}
        {#if siguiente != null}
            <button class="btn ghost mas" disabled={cargando} onclick={() => cargar(siguiente)}>{cargando ? 'Cargando…' : 'Cargar más'}</button>
        {/if}
    </div>
</div>

<style>
    .fondo { position:fixed; inset:0; background:color-mix(in srgb,var(--bg) 60%,transparent); backdrop-filter:blur(4px); z-index:80; }
    .hoja { position:fixed; left:50%; bottom:0; transform:translateX(-50%); width:min(560px,100vw); height:min(88dvh,820px); z-index:81; display:flex; flex-direction:column;
        background:var(--surface); border:1px solid var(--line); border-radius:22px 22px 0 0; box-shadow:0 -18px 50px var(--line-2); padding-bottom:env(safe-area-inset-bottom); }
    header { display:flex; gap:14px; padding:16px 16px 12px; position:relative; align-items:flex-end; }
    .cerrar { position:absolute; top:6px; right:8px; width:40px; height:40px; border:0; border-radius:50%; background:transparent; color:var(--ink); display:grid; place-items:center; cursor:pointer; }
    .portada { width:112px; height:112px; flex:none; border-radius:12px; overflow:hidden; background:var(--surface-2); display:grid; place-items:center; margin-top:28px; }
    .portada img, .mini img { width:100%; height:100%; object-fit:cover; display:block; }
    .datos { min-width:0; display:grid; gap:4px; }
    h2 { margin:0; font-size:19px; line-height:1.2; overflow-wrap:anywhere; }
    .acciones { display:flex; gap:8px; margin-top:8px; flex-wrap:wrap; }
    .cuerpo { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; padding:0 10px 16px; display:grid; align-content:start; gap:8px; }
    .canciones { list-style:none; margin:0; padding:0; }
    .canciones li { display:flex; align-items:center; gap:2px; }
    .canciones .pista { flex:1; min-width:0; }
    .canciones .despues { width:44px; min-width:44px; height:44px; min-height:44px; padding:0; justify-content:center; color:var(--ink-3); flex:none; }
    .canciones button { width:auto; min-height:52px; display:flex; align-items:center; gap:10px; padding:6px 8px; border:0; border-radius:10px; background:transparent; color:var(--ink); font:inherit; text-align:left; cursor:pointer; }
    .canciones button:hover, .canciones button:active { background:var(--surface-2); }
    .mini { width:40px; height:40px; flex:none; border-radius:8px; overflow:hidden; background:var(--surface-2); display:grid; place-items:center; }
    .grow { flex:1; min-width:0; display:grid; }
    .grow b { font-weight:600; font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .grow small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .tiempo { flex:none; font-variant-numeric:tabular-nums; }
    .mas { justify-self:center; }
    p { margin:0; padding:8px; }
</style>
