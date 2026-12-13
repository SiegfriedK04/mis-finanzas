<script>
    // Franja para el administrador en cualquier pantalla: cuota de Codex o Claude que se perdería en el próximo reinicio.
    import { onMount } from 'svelte';
    import { api } from '../lib/api.svelte.js';
    import { quotaAlerts } from '../lib/cuota.js';
    import { Hourglass, X } from '@lucide/svelte';

    let team = $state(null), now = $state(Date.now()), hidden = $state(read());
    function read() { try { return JSON.parse(sessionStorage.getItem('cuota:ocultos') || '[]'); } catch { return []; } }
    const load = () => api('/api/ai/team').then(value => team = value).catch(() => {});
    onMount(() => {
        load();
        const data = setInterval(() => { if (!document.hidden) load(); }, 10 * 60_000), clock = setInterval(() => now = Date.now(), 60_000);
        return () => { clearInterval(data); clearInterval(clock); };
    });
    const alerts = $derived(quotaAlerts(team, team?.announced || {}, now).filter(item => !hidden.includes(item.key)));
    function hide(item) { hidden = [...hidden, item.key]; try { sessionStorage.setItem('cuota:ocultos', JSON.stringify(hidden)); } catch { /* sin almacenamiento */ } }
</script>

{#each alerts.slice(0, 1) as item (item.key)}
    <div class="aviso {item.level}" role="status">
        <Hourglass size={16} />
        <a href="#equipo-ai" class="grow">{item.text}</a>
        <button class="icon" onclick={() => hide(item)} aria-label="Ocultar aviso" title="Ocultar"><X size={15} /></button>
    </div>
{/each}

<style>
    /* discreto: una sola línea, sin fondo de color; solo el reloj lleva el tono del aviso */
    .aviso { display:flex; align-items:center; gap:10px; padding:7px 10px; margin-bottom:12px; border-radius:10px; font-size:13px; width:fit-content; max-width:100%;
        border:1px solid var(--line); background:var(--surface); color:var(--ink-2); }
    .aviso > :global(svg) { color:var(--warn-ink); flex:none; }
    .aviso.crit > :global(svg) { color:var(--crit-ink); }
    a { color:inherit; text-decoration:none; min-width:0; overflow-wrap:anywhere; }
    a:hover { text-decoration:underline; }
    .icon { border:0; background:none; color:inherit; cursor:pointer; display:grid; place-items:center; padding:4px; border-radius:8px; flex:none; }
</style>
