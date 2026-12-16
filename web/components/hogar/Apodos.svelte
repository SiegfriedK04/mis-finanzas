<script>
    // Apodos de un equipo (solo el administrador): Casita entiende estos nombres además del oficial.
    import { api, toast } from '../../lib/api.svelte.js';
    import { cargarEquipos } from '../../lib/equipos.svelte.js';
    import { X, Plus } from '@lucide/svelte';

    let { equipo } = $props();
    const MAX = 5, LARGO = 30;
    let lista = $state([]), texto = $state(''), guardando = $state(false);
    // se parte de lo que trae el resumen de equipos y se vuelve a copiar cuando llega una lectura nueva
    $effect(() => { const a = equipo.alias; if (!guardando) lista = Array.isArray(a) ? [...a] : []; });

    async function guardar(nueva) {
        const antes = lista;
        lista = nueva; guardando = true;
        try {
            const r = await api('/api/devices/alias', { method: 'PUT', body: { id: equipo.id, alias: nueva } });
            lista = Array.isArray(r?.alias) ? r.alias : nueva;
            cargarEquipos({ force: true }).catch(() => {});
        } catch (error) { lista = antes; toast(error.message || 'No se pudieron guardar los apodos.', true); }
        guardando = false;
    }
    function agregar(e) {
        e?.preventDefault();
        const apodo = texto.trim().replace(/\s+/g, ' ').slice(0, LARGO);
        if (!apodo) return;
        if (lista.length >= MAX) return toast('Puedes tener hasta ' + MAX + ' apodos por equipo.', true);
        if (lista.some(x => x.toLowerCase() === apodo.toLowerCase())) { texto = ''; return; }
        texto = '';
        guardar([...lista, apodo]);
    }
    const quitar = i => guardar(lista.filter((_, j) => j !== i));
    const tecla = e => { if (e.key === ',') { e.preventDefault(); agregar(); } };
</script>

<section class="panel apodos" aria-label="Apodos de {equipo.name}">
    <h3>Apodos</h3>
    <div class="chips">
        {#each lista as apodo, i (apodo)}
            <span class="chip">{apodo}<button type="button" onclick={() => quitar(i)} disabled={guardando} aria-label="Quitar el apodo {apodo}"><X size={13} /></button></span>
        {:else}<small class="muted">Sin apodos todavía.</small>{/each}
    </div>
    {#if lista.length < MAX}
        <form onsubmit={agregar}>
            <input bind:value={texto} onkeydown={tecla} maxlength={LARGO} placeholder="Agregar un apodo" aria-label="Nuevo apodo" disabled={guardando} />
            <button class="btn" disabled={!texto.trim() || guardando} aria-label="Agregar apodo"><Plus size={16} />Agregar</button>
        </form>
    {/if}
    <small class="muted">Casita también te entiende con estos nombres, por ejemplo "Estivi". Hasta {MAX} apodos.</small>
</section>

<style>
    .apodos { display:grid; gap:10px; margin-top:14px; border-radius:20px; }
    h3 { margin:0; font-size:15px; }
    .chips { display:flex; flex-wrap:wrap; gap:8px; }
    .chip { display:inline-flex; align-items:center; gap:4px; padding:4px 4px 4px 12px; border-radius:999px; background:var(--accent-soft); color:var(--accent-ink); font-size:13.5px; }
    .chip button { width:28px; height:28px; border:0; border-radius:50%; background:transparent; color:inherit; display:grid; place-items:center; cursor:pointer; }
    form { display:flex; gap:8px; } form input { flex:1; min-width:0; }
</style>
