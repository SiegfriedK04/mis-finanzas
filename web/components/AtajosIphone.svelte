<script>
    // Llaves para los Atajos del iPhone: la automatización de Wallet registra cada pago con Apple Pay
    // y "Oye Siri, anota un gasto" dicta gastos al asistente. Cada perfil ve y revoca solo las suyas.
    import { api, post, del, toast } from '../lib/api.svelte.js';
    import { ago } from '../lib/fmt.js';
    import { Smartphone, Copy, KeyRound } from '@lucide/svelte';

    let list = $state([]), name = $state('iPhone'), fresh = $state(null), busy = $state(false);
    const origin = typeof location !== 'undefined' ? location.origin : '';
    const load = () => api('/api/atajos/devices').then(value => { list = value.filter(item => !item.revoked); }).catch(error => toast(error.message, true));
    load();

    async function create(e) {
        e.preventDefault(); busy = true;
        try { fresh = await post('/api/atajos/devices', { name: name.trim() || 'iPhone' }); await load(); }
        catch (error) { toast(error.message, true); }
        busy = false;
    }
    async function revoke(item) {
        if (!window.confirm(`¿Revocar la llave de «${item.name}»? Sus atajos dejarán de funcionar.`)) return;
        try { await del(`/api/atajos/devices/${item.id}`); if (fresh?.id === item.id) fresh = null; await load(); toast('Llave revocada'); }
        catch (error) { toast(error.message, true); }
    }
    async function copy(text, label) {
        try { await navigator.clipboard.writeText(text); toast(`${label} copiada`); } catch { toast('No se pudo copiar; selecciónala y cópiala a mano', true); }
    }
</script>

<section class="panel atajos">
    <header><span class="mark"><Smartphone size={17} /></span><h2 class="grow">iPhone y Atajos</h2></header>
    <p class="muted small">Con una llave, el iPhone registra solo cada pago con Apple Pay (automatización de Wallet) y puedes decir «Oye Siri, anota un gasto» o «Oye Siri, agrega a Compras». Los pasos están en <code>docs/atajos-iphone.md</code>.</p>

    {#if fresh}
        <div class="fresh">
            <b><KeyRound size={15} /> Llave de «{fresh.name}»</b>
            <span class="muted small">Cópiala ahora en el atajo: no se vuelve a mostrar.</span>
            <code class="token">{fresh.token}</code>
            <div class="row">
                <button class="btn primary" onclick={() => copy(fresh.token, 'Llave')}><Copy size={15} />Copiar llave</button>
                <button class="btn" onclick={() => fresh = null}>Listo</button>
            </div>
        </div>
    {/if}

    <div class="urls small">
        <span>Wallet</span><code>{origin}/api/ingest/wallet</code><button class="btn ghost" aria-label="Copiar dirección de Wallet" onclick={() => copy(`${origin}/api/ingest/wallet`, 'Dirección')}><Copy size={14} /></button>
        <span>Siri</span><code>{origin}/api/ingest/dictado</code><button class="btn ghost" aria-label="Copiar dirección de Siri" onclick={() => copy(`${origin}/api/ingest/dictado`, 'Dirección')}><Copy size={14} /></button>
        <span>Compras</span><code>{origin}/api/ingest/compras</code><button class="btn ghost" aria-label="Copiar dirección de Compras" onclick={() => copy(`${origin}/api/ingest/compras`, 'Dirección')}><Copy size={14} /></button>
    </div>

    {#if list.length}
        <ul>
            {#each list as item (item.id)}
                <li><Smartphone size={15} /><span class="grow"><b>{item.name}</b><small class="muted">Último uso: {ago(item.last_used)}</small></span><button class="btn ghost danger" onclick={() => revoke(item)}>Revocar</button></li>
            {/each}
        </ul>
    {/if}

    <form class="row" onsubmit={create}>
        <input bind:value={name} maxlength="40" placeholder="Nombre del dispositivo" aria-label="Nombre del dispositivo" />
        <button class="btn primary" disabled={busy}>{busy ? 'Creando…' : 'Crear llave'}</button>
    </form>
</section>

<style>
    .atajos { display:flex; flex-direction:column; gap:12px; }
    header { display:flex; align-items:center; gap:10px; }
    h2 { margin:0; }
    .mark { width:30px; height:30px; border-radius:10px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }
    p { margin:0; }
    .fresh { display:flex; flex-direction:column; gap:8px; padding:12px; border-radius:12px; background:color-mix(in srgb,var(--good) 9%,var(--surface)); border:1px solid color-mix(in srgb,var(--good) 25%,var(--line)); }
    .fresh b { display:flex; align-items:center; gap:6px; }
    .token { padding:8px 10px; border-radius:9px; background:var(--surface-2); border:1px solid var(--line); overflow-wrap:anywhere; user-select:all; font-size:13px; }
    .urls { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:6px 10px; align-items:center; }
    .urls code { overflow-wrap:anywhere; color:var(--ink-2); }
    ul { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; }
    li { display:flex; align-items:center; gap:10px; padding:8px 10px; border:1px solid var(--line); border-radius:11px; }
    li span { display:flex; flex-direction:column; min-width:0; }
    .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    form input { flex:1 1 160px; min-width:0; }
    .small { font-size:13px; }
</style>
