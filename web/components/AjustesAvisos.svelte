<script>
    // Avisos al teléfono y resumen de la mañana en la Echo. Todo es de cada perfil y empieza apagado:
    // cada quien activa solo lo que quiere ver u oír.
    import { api, post, toast } from '../lib/api.svelte.js';
    import { ago } from '../lib/fmt.js';
    import { Bell, BellOff, Send, Sunrise, Play, Eye, Trash2 } from '@lucide/svelte';

    let n = $state(null), busy = $state(''), brief = $state(null), sections = $state([]), echos = $state([]), preview = $state('');
    const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const standalone = typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
    const iphone = typeof navigator !== 'undefined' && /iPhone|iPad/.test(navigator.userAgent);
    const DAYS = [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']];

    async function load() {
        try { n = await api('/api/notify/state'); } catch (e) { toast(e.message, true); }
        try { const b = await api('/api/briefing'); brief = b.settings; sections = b.sections; } catch { brief = null; }
        try { const st = await api('/api/alexa/status'); echos = st.connected ? await api('/api/alexa/devices') : []; } catch { echos = []; }
    }
    load();

    const keyBytes = b64 => { const s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); };
    async function enable() {
        busy = 'enable';
        try {
            const reg = await navigator.serviceWorker.register('/sw.js');
            await navigator.serviceWorker.ready;
            if (await Notification.requestPermission() !== 'granted') throw new Error('El teléfono no dio permiso. Actívalo en Ajustes del iPhone › Notificaciones › Casita Hub.');
            const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(n.publicKey) });
            n = await post('/api/notify/subscribe', { subscription: sub.toJSON() });
            if (!n.prefs.enabled) n = await post('/api/notify/prefs', { enabled: true });
            toast('Avisos activados en este equipo. Ahora elige de qué temas.');
        } catch (e) { toast(e.message, true); }
        busy = '';
    }
    async function prefs(body) { try { n = await post('/api/notify/prefs', body); } catch (e) { toast(e.message, true); } }
    async function forget(id) { try { n = await post('/api/notify/unsubscribe', { id }); } catch (e) { toast(e.message, true); } }
    async function test() { busy = 'test'; try { n = await post('/api/notify/test'); toast('Aviso de prueba enviado'); } catch (e) { toast(e.message, true); } busy = ''; }

    async function saveBrief(body) {
        try { const b = await post('/api/briefing', body); brief = b.settings; preview = ''; }
        catch (e) { toast(e.message, true); }
    }
    async function showPreview() { busy = 'preview'; try { preview = (await api('/api/briefing/preview')).text; } catch (e) { toast(e.message, true); } busy = ''; }
    async function speakNow() { busy = 'speak'; try { preview = (await post('/api/briefing/speak')).text; toast('Diciéndolo en la Echo'); } catch (e) { toast(e.message, true); } busy = ''; }
    const toggleDay = d => saveBrief({ days: brief.days.includes(d) ? brief.days.filter(x => x !== d) : [...brief.days, d] });
</script>

<section class="panel avisos">
    <header><span class="mark"><Bell size={17} /></span><h2 class="grow">Avisos en el teléfono</h2></header>
    {#if !n}<p class="muted">Cargando…</p>
    {:else if !n.available}<p class="warnline">Falta APP_SECRET: sin ella no se pueden guardar los avisos de forma segura.</p>
    {:else}
        <p class="muted small">Solo te llegan los temas que actives. Stephany elige los suyos desde su perfil.</p>
        {#if !supported}
            <p class="tile small">{iphone && !standalone ? 'En el iPhone, los avisos funcionan cuando abres Casita desde su icono en la pantalla de inicio (Compartir › Agregar a inicio). Ábrela desde ahí y vuelve a esta sección.' : 'Este navegador no admite avisos. Actívalos desde la app en tu iPhone.'}</p>
        {/if}
        <div class="row wrap">
            {#if supported}<button class="btn primary" disabled={busy === 'enable'} onclick={enable}><Bell size={15} />{busy === 'enable' ? 'Activando…' : n.devices.length ? 'Activar también en este equipo' : 'Activar avisos en este equipo'}</button>{/if}
            {#if n.devices.length}<button class="btn" disabled={busy === 'test'} onclick={test}><Send size={15} />Enviar uno de prueba</button>{/if}
        </div>
        {#if n.devices.length}
            <ul class="devices">{#each n.devices as d (d.id)}<li><span class="grow">{d.label} · desde {ago(d.created)}</span><button class="icon" title="Dejar de enviar avisos a este equipo" aria-label="Quitar {d.label}" onclick={() => forget(d.id)}><Trash2 size={15} /></button></li>{/each}</ul>
        {/if}

        <label class="line"><input type="checkbox" role="switch" checked={n.prefs.enabled} onchange={e => prefs({ enabled: e.currentTarget.checked })} /><b class="grow">Recibir avisos</b>{#if !n.prefs.enabled}<BellOff size={15} />{/if}</label>
        <fieldset disabled={!n.prefs.enabled} class:off={!n.prefs.enabled}>
            <legend class="eyebrow">De qué temas</legend>
            {#each n.categories as c (c.id)}
                <label class="line"><input type="checkbox" role="switch" checked={n.prefs.categories[c.id]} onchange={e => prefs({ categories: { [c.id]: e.currentTarget.checked } })} /><span class="grow"><b>{c.label}</b><small class="muted">{c.hint}</small></span></label>
            {/each}
            <label class="line"><input type="checkbox" role="switch" checked={n.prefs.quiet.enabled} onchange={e => prefs({ quiet: { enabled: e.currentTarget.checked } })} /><span class="grow"><b>Silencio de noche</b><small class="muted">No suena nada en ese horario; los urgentes esperan a la mañana.</small></span></label>
            {#if n.prefs.quiet.enabled}<div class="row quiet"><span>De</span><input type="time" value={n.prefs.quiet.from} onchange={e => prefs({ quiet: { from: e.currentTarget.value } })} /><span>a</span><input type="time" value={n.prefs.quiet.to} onchange={e => prefs({ quiet: { to: e.currentTarget.value } })} /></div>{/if}
        </fieldset>
        {#if n.recent.length}
            <details><summary class="small">Últimos avisos ({n.recent.length})</summary><ul class="recent">{#each n.recent as r}<li><b>{r.title}</b> <span class="muted small">{r.body} · {ago(r.at)}</span></li>{/each}</ul></details>
        {/if}
    {/if}
</section>

<section class="panel avisos">
    <header><span class="mark"><Sunrise size={17} /></span><h2 class="grow">Resumen de la mañana</h2></header>
    {#if !brief}<p class="muted">Cargando…</p>
    {:else}
        <p class="muted small">La Echo te dice lo que elijas a la hora que elijas. Se oye en toda la casa: los montos están apagados salvo que los actives.</p>
        <label class="line"><input type="checkbox" role="switch" checked={brief.enabled} disabled={!echos.length && !brief.enabled} onchange={e => saveBrief({ enabled: e.currentTarget.checked, echo: brief.echo || echos[0]?.serial || null })} /><b class="grow">Decir mi resumen cada mañana</b></label>
        {#if !echos.length}<p class="small muted">Para usarlo, primero conecta Alexa en Hogar › Dispositivos.</p>{/if}
        <div class="grid">
            <label>Hora<input type="time" value={brief.time} onchange={e => saveBrief({ time: e.currentTarget.value })} /></label>
            <label>En qué Echo<select value={brief.echo || ''} onchange={e => saveBrief({ echo: e.currentTarget.value || null })}><option value="">Elegir…</option>{#each echos as d (d.serial)}<option value={d.serial}>{d.name}</option>{/each}</select></label>
            <label>Cómo te llama<input value={brief.greeting} maxlength="40" placeholder="Tu nombre" onchange={e => saveBrief({ greeting: e.currentTarget.value })} /></label>
        </div>
        <div class="days" role="group" aria-label="Días">{#each DAYS as [d, l] (d)}<button class:on={brief.days.includes(d)} aria-pressed={brief.days.includes(d)} onclick={() => toggleDay(d)}>{l}</button>{/each}</div>
        <span class="eyebrow">Qué incluir</span>
        {#each sections as sec (sec.id)}
            <label class="line"><input type="checkbox" role="switch" checked={brief.sections[sec.id]} onchange={e => saveBrief({ sections: { [sec.id]: e.currentTarget.checked } })} /><span class="grow"><b>{sec.label}</b><small class="muted">{sec.hint}</small></span></label>
        {/each}
        <label class="line"><input type="checkbox" role="switch" checked={brief.amounts} onchange={e => saveBrief({ amounts: e.currentTarget.checked })} /><span class="grow"><b>Decir los montos</b><small class="muted">Por ejemplo «Luz por 84 dólares».</small></span></label>
        <label class="line"><input type="checkbox" role="switch" checked={brief.announce} onchange={e => saveBrief({ announce: e.currentTarget.checked })} /><span class="grow"><b>Con tono de anuncio</b><small class="muted">Suena un timbre antes, como «Anunciar» de Alexa.</small></span></label>
        <div class="row wrap">
            <button class="btn" disabled={busy === 'preview'} onclick={showPreview}><Eye size={15} />Ver cómo sonaría</button>
            <button class="btn" disabled={busy === 'speak' || !brief.echo} onclick={speakNow}><Play size={15} />{busy === 'speak' ? 'Hablando…' : 'Probar ahora en la Echo'}</button>
        </div>
        {#if preview}<blockquote class="preview">{preview}</blockquote>{/if}
    {/if}
</section>

<style>
    .avisos { display: grid; gap: 12px; }
    .line { display: flex; align-items: center; gap: 12px; min-height: 44px; }
    .line span { display: grid; gap: 2px; }
    .line small { font-weight: 400; }
    fieldset { border: 0; padding: 0; margin: 0; display: grid; gap: 4px; }
    fieldset.off { opacity: .5; }
    legend { margin-bottom: 4px; }
    .quiet { align-items: center; gap: 8px; padding-left: 30px; }
    .quiet input { width: auto; }
    .devices, .recent { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .devices li { display: flex; align-items: center; gap: 8px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
    .grid label { display: grid; gap: 4px; font-size: .85rem; }
    .days { display: flex; gap: 6px; flex-wrap: wrap; }
    .days button { min-width: 40px; min-height: 40px; border-radius: 999px; border: 1px solid var(--line, #8884); background: transparent; color: inherit; font-weight: 600; }
    .days button.on { background: var(--accent); color: #fff; border-color: transparent; }
    .preview { margin: 0; padding: 12px 14px; border-left: 3px solid var(--accent); background: var(--soft, #8881); border-radius: 8px; font-size: .92rem; }
    .wrap { flex-wrap: wrap; }
</style>
