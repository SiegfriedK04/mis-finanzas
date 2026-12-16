<script>
    // Mini reproductor dentro del recuadro de Casita: lo que suena, pausa o seguir, y siguiente.
    // Tocar la canción abre el reproductor completo (lo decide quien lo usa con `onabrir`).
    import { musica, enviarMusica } from '../../lib/musica.svelte.js';
    import { Music, Pause, Play, SkipForward } from '@lucide/svelte';

    let { onabrir } = $props();
    const actual = $derived(musica.actual?.title ? musica.actual : null);
</script>

{#if actual}
    <div class="mini" role="group" aria-label="Sonando ahora">
        <button type="button" class="pista" onclick={onabrir} aria-label="Abrir el reproductor: {actual.title}">
            <span class="caratula">{#if actual.image}<img src={actual.image} alt="" />{:else}<Music size={18} />{/if}</span>
            <span class="datos"><b>{actual.title}</b>{#if actual.artist}<small>{actual.artist}</small>{/if}</span>
        </button>
        <button type="button" class="ctl" disabled={musica.ocupado} aria-label={actual.playing ? 'Pausar' : 'Seguir'} title={actual.playing ? 'Pausar' : 'Seguir'}
            onclick={() => enviarMusica(actual.playing ? 'pause' : 'play')}>
            {#if actual.playing}<Pause size={19} fill="currentColor" />{:else}<Play size={19} fill="currentColor" />{/if}
        </button>
        <button type="button" class="ctl" disabled={musica.ocupado} aria-label="Siguiente" title="Siguiente" onclick={() => enviarMusica('next')}><SkipForward size={19} fill="currentColor" /></button>
    </div>
{/if}

<style>
    .mini { display:flex; align-items:center; gap:4px; width:min(100%,420px); margin:0 auto; padding:5px 6px 5px 5px; border-radius:999px; border:1px solid var(--line-2); background:color-mix(in srgb,var(--ink) 7%,transparent); backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px); }
    .pista { flex:1; min-width:0; display:flex; align-items:center; gap:10px; min-height:44px; padding:0; border:0; background:none; color:var(--ink); font:inherit; text-align:left; cursor:pointer; border-radius:999px; }
    .caratula { width:38px; height:38px; border-radius:50%; overflow:hidden; flex:none; display:grid; place-items:center; background:var(--surface-3); color:var(--ink-3); }
    .caratula img { width:100%; height:100%; object-fit:cover; display:block; }
    .datos { display:grid; min-width:0; line-height:1.25; }
    .datos b, .datos small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .datos b { font-size:13.5px; font-weight:600; } .datos small { font-size:12px; color:var(--ink-3); }
    .ctl { width:44px; height:44px; border-radius:50%; border:0; background:none; color:var(--ink); display:grid; place-items:center; cursor:pointer; flex:none; }
    .ctl:disabled { opacity:.45; cursor:default; }
    @media (hover: hover) { .ctl:hover:not(:disabled) { background:color-mix(in srgb,var(--ink) 10%,transparent); } }
</style>
