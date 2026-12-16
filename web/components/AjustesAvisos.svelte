<script>
    // Avisos al teléfono y resumen de la mañana en la Echo. Todo es de cada perfil y empieza apagado:
    // cada quien activa solo lo que quiere ver u oír.
    import { api, post, toast } from '../lib/api.svelte.js';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { ago } from '../lib/fmt.js';
    import { Bell, BellOff, Send, Sunrise, Play, Eye, Trash2, MessageSquareQuote, RotateCcw, House } from '@lucide/svelte';

    let n = $state(null), busy = $state(''), brief = $state(null), sections = $state([]), texts = $state([]), echos = $state([]), preview = $state('');
    let editing = $state({});   // lo que se está escribiendo en cada frase, antes de guardarlo
    const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const standalone = typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
    const iphone = typeof navigator !== 'undefined' && /iPhone|iPad/.test(navigator.userAgent);
    const DAYS = [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']];

    async function load() {
        try { n = await api('/api/notify/state'); } catch (e) { toast(e.message, true); }
        try { tel = await api('/api/llegada/telefono'); } catch { tel = null; }
        try { const b = await api('/api/briefing'); brief = b.settings; sections = b.sections; texts = b.texts || []; } catch { brief = null; }
        try { const st = await api('/api/alexa/status'); echos = st.connected ? await api('/api/alexa/devices') : []; } catch { echos = []; }
    }
    load();

    const keyBytes = b64 => { const s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); };
    async function enable() {
        busy = 'enable';
        try {
            // UI-15: WebKit exige pedir el permiso durante el toque, antes de cualquier await.
            const permiso = Notification.requestPermission();
            const reg = await navigator.serviceWorker.register('/sw.js');
            await navigator.serviceWorker.ready;
            if (await permiso !== 'granted') throw new Error('El teléfono no dio permiso. Actívalo en Ajustes del iPhone › Notificaciones › Casita Hub.');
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
    // las frases de las secciones apagadas no se muestran: no se van a decir
    const visibles = $derived(texts.filter(t => !brief?.sections || !(t.id in brief.sections) || brief.sections[t.id]));
    const valor = t => editing[t.id] ?? brief?.texts?.[t.id] ?? '';
    function saveText(t) { const text = valor(t); editing = { ...editing, [t.id]: undefined }; if (text !== (brief.texts?.[t.id] ?? '')) saveBrief({ texts: { [t.id]: text } }); }
    function addVar(t, name, area) {
        const text = valor(t), at = area?.selectionStart ?? text.length;
        editing = { ...editing, [t.id]: text.slice(0, at) + '{' + name + '}' + text.slice(area?.selectionEnd ?? at) };
        area?.focus();
    }
    const areas = {};
    let todos = $state(false);
    // Mi teléfono: Casita lo reconoce al conectarse al Wi-Fi de la casa y envía los recordatorios «cuando llegue a casa».
    let tel = $state(null);
    async function elegirTel(key) { try { tel = await post('/api/llegada/telefono', { key: key || null }); toast(key ? 'Listo, Casita reconocerá tu teléfono al llegar' : 'Quitado'); } catch (e) { toast(e.message, true); } }
    const etiquetaTel = e => (e.nombre || 'Teléfono o tableta') + ' · ' + e.ip + (e.presente ? ' · conectado ahora' : '');
</script>

<div class="avisos-grid">
<section class="panel resumen">
    <header class="cab-card">
        <span class="mark ambar"><Sunrise size={18} /></span>
        <div class="grow"><h2>Resumen de la mañana en la Echo</h2>{#if brief}<small class="muted">{echos.find(d => d.serial === brief.echo)?.name || 'Sin Echo elegida'} · {brief.time}</small>{/if}</div>
        {#if brief}<input class="switch" type="checkbox" role="switch" aria-label="Decir mi resumen cada mañana" checked={brief.enabled} disabled={!echos.length && !brief.enabled} onchange={e => saveBrief({ enabled: e.currentTarget.checked, echo: brief.echo || echos[0]?.serial || null })} />{/if}
    </header>
    {#if !brief}<p class="muted">Cargando…</p>
    {:else}
    <div class="dos">
        <div class="config">
            <p class="muted small">La Echo te dice lo que elijas a la hora que elijas. Se oye en toda la casa: los montos están apagados salvo que los actives.</p>
            {#if !echos.length}<p class="small muted">Para usarlo, primero conecta Alexa en Hogar › Dispositivos.</p>{/if}
            <div class="grid">
                <label>En qué Echo<select value={brief.echo || ''} onchange={e => saveBrief({ echo: e.currentTarget.value || null })}><option value="">Elegir…</option>{#each echos as d (d.serial)}<option value={d.serial}>{d.name}</option>{/each}</select></label>
                <label>Hora<input type="time" value={brief.time} onchange={e => saveBrief({ time: e.currentTarget.value })} /></label>
                <label>Cómo te llama<input value={brief.greeting} maxlength="40" placeholder="Tu nombre" onchange={e => saveBrief({ greeting: e.currentTarget.value })} /></label>
            </div>
            <span class="eyebrow">Días</span>
            <div class="days" role="group" aria-label="Días">{#each DAYS as [d, l] (d)}<button class:on={brief.days.includes(d)} aria-pressed={brief.days.includes(d)} onclick={() => toggleDay(d)}>{l}</button>{/each}</div>
            <span class="eyebrow">Qué incluye</span>
            <div class="incluye">
                {#each sections as sec (sec.id)}
                    <label class="ficha" title={sec.hint}><input type="checkbox" checked={brief.sections[sec.id]} onchange={e => saveBrief({ sections: { [sec.id]: e.currentTarget.checked } })} />{sec.label}</label>
                {/each}
            </div>
            <label class="line"><input type="checkbox" checked={brief.amounts} onchange={e => saveBrief({ amounts: e.currentTarget.checked })} /><span class="grow"><b>Decir los montos</b><small class="muted">Por ejemplo «Luz por 84 dólares».</small></span></label>
            <label class="line"><input type="checkbox" checked={brief.announce} onchange={e => saveBrief({ announce: e.currentTarget.checked })} /><span class="grow"><b>Con tono de anuncio</b><small class="muted">Suena un timbre antes, como «Anunciar» de Alexa.</small></span></label>
            <div class="sonaria">
                <span class="eyebrow">Así sonaría hoy</span>
                {#if preview}<blockquote class="preview">{preview}</blockquote>{:else}<p class="muted small">Toca «Ver cómo sonaría» para escuchar el texto de hoy con tus frases.</p>{/if}
                <div class="pareja">
                    <button class="btn" disabled={busy === 'preview'} onclick={showPreview}><Eye size={15} />Ver cómo sonaría</button>
                    <button class="btn primary" disabled={busy === 'speak' || !brief.echo} onclick={speakNow}><Play size={15} />{busy === 'speak' ? 'Hablando…' : 'Decirlo ahora en la Echo'}</button>
                </div>
            </div>
        </div>
        <div class="frases">
            <span class="titulo-frases"><MessageSquareQuote size={16} /><b>Texto del aviso</b></span>
            <p class="muted small">Escribe cómo quieres que suene. Si dejas una frase vacía, la Echo usa la de siempre (la que ves en gris). Toca una variable para agregarla donde está el cursor.</p>
            {#each visibles as t (t.id)}
                <div class="frase">
                    <div class="frase-top"><b>{t.label}</b><small class="muted cuenta">{valor(t).length} de 200</small>{#if brief.texts?.[t.id]}<button class="btn ghost sm" onclick={() => { editing = { ...editing, [t.id]: undefined }; saveBrief({ texts: { [t.id]: '' } }); }}><RotateCcw size={14} />Restablecer</button>{/if}</div>
                    <textarea rows="2" maxlength="200" bind:this={areas[t.id]} value={valor(t)} placeholder={t.base || 'Sin despedida'}
                        aria-label={'Frase: ' + t.label} oninput={e => editing = { ...editing, [t.id]: e.currentTarget.value }} onblur={() => saveText(t)}></textarea>
                    <div class="vars">{#each t.vars as v (v)}<button type="button" class="var" onmousedown={e => e.preventDefault()} onclick={() => { addVar(t, v, areas[t.id]); }}>{'{' + v + '}'}</button>{/each}</div>
                </div>
            {/each}
        </div>
    </div>
    {/if}
</section>

<section class="panel telefono">
    <header class="cab-card">
        <span class="mark"><Bell size={18} /></span>
        <div class="grow"><h2>Avisos en el teléfono</h2>{#if n?.devices}<small class="muted">{n.devices.length ? 'Activos en ' + n.devices.length + (n.devices.length === 1 ? ' equipo' : ' equipos') : 'Todavía en ningún equipo'}</small>{/if}</div>
        {#if n?.available}<input class="switch" type="checkbox" role="switch" aria-label="Recibir avisos" checked={n.prefs.enabled} onchange={e => prefs({ enabled: e.currentTarget.checked })} />{/if}
    </header>
    {#if !n}<p class="muted">Cargando…</p>
    {:else if !n.available}<p class="warnline">Falta APP_SECRET: sin ella no se pueden guardar los avisos de forma segura.</p>
    {:else}
        <p class="muted small">Solo te llegan los temas que actives. Stephany elige los suyos desde su perfil.</p>
        {#if !supported}
            <p class="tile small">{iphone && !standalone ? 'En el iPhone, los avisos funcionan cuando abres Casita desde su icono en la pantalla de inicio (Compartir › Agregar a inicio). Ábrela desde ahí y vuelve a esta sección.' : 'Este navegador no admite avisos. Actívalos desde la app en tu iPhone.'}</p>
        {/if}
        {#if supported || n.devices.length}
            <div class="pareja centro">
                {#if supported}<button class="btn primary" disabled={busy === 'enable'} onclick={enable}><Bell size={15} />{busy === 'enable' ? 'Activando…' : n.devices.length ? 'Activar también en este equipo' : 'Activar avisos en este equipo'}</button>{/if}
                {#if n.devices.length}<button class="btn" disabled={busy === 'test'} onclick={test}><Send size={15} />Enviar uno de prueba</button>{/if}
            </div>
        {/if}
        {#if n.devices.length}
            <ul class="devices">{#each n.devices as d (d.id)}<li><span class="grow">{d.label} · desde {ago(d.created)}</span><button class="icon" title="Dejar de enviar avisos a este equipo" aria-label="Quitar {d.label}" onclick={() => forget(d.id)}><Trash2 size={15} /></button></li>{/each}</ul>
        {/if}
        <fieldset disabled={!n.prefs.enabled} class:off={!n.prefs.enabled}>
            <legend class="eyebrow">De qué temas{#if !n.prefs.enabled} <BellOff size={13} />{/if}</legend>
            <div class="temas">
                {#each n.categories as c (c.id)}
                    <label class="tema" title={c.hint}><span class="grow">{c.label}</span><input class="switch" type="checkbox" role="switch" checked={n.prefs.categories[c.id]} onchange={e => prefs({ categories: { [c.id]: e.currentTarget.checked } })} /></label>
                {/each}
            </div>
            <label class="tema ancho"><span class="grow">{n.prefs.quiet.enabled ? `Silencio de ${n.prefs.quiet.from} a ${n.prefs.quiet.to}` : 'Silencio de noche'}<small class="muted">No suena nada en ese horario; los urgentes esperan a la mañana.</small></span><input class="switch" type="checkbox" role="switch" checked={n.prefs.quiet.enabled} onchange={e => prefs({ quiet: { enabled: e.currentTarget.checked } })} /></label>
            {#if n.prefs.quiet.enabled}<div class="row quiet"><span>De</span><input type="time" value={n.prefs.quiet.from} onchange={e => prefs({ quiet: { from: e.currentTarget.value } })} /><span>a</span><input type="time" value={n.prefs.quiet.to} onchange={e => prefs({ quiet: { to: e.currentTarget.value } })} /></div>{/if}
        </fieldset>
    {/if}
    <label class="line"><input type="checkbox" checked={preferences.values.notifications} onchange={()=>updatePrefs({notifications:!preferences.values.notifications})}/>Mostrar avisos de Agenda en el menú</label>
</section>

<section class="panel llegada">
    <header class="cab-card"><span class="mark"><House size={18} /></span><div class="grow"><h2>Al llegar a casa</h2><small class="muted">{tel?.elegido ? 'Tu teléfono está elegido' : 'Elige tu teléfono'}</small></div></header>
    <p class="muted small">Si le pides al asistente «recuérdame … cuando llegue a casa», te llega el aviso cuando tu teléfono se conecta al Wi‑Fi de la casa. No hace falta ningún Atajo.</p>
    {#if !tel}<p class="muted small">Cargando…</p>
    {:else}
        <label>Mi teléfono<select value={tel.elegido || ''} onchange={e => elegirTel(e.currentTarget.value)}><option value="">Ninguno</option>{#each tel.equipos as e (e.key)}<option value={e.key}>{etiquetaTel(e)}</option>{/each}</select></label>
        <p class="muted small">Elígelo estando en casa: el tuyo aparece como «conectado ahora». En el iPhone, Ajustes › Wi‑Fi › tu red › «Dirección privada de Wi‑Fi» debe estar en <b>Fija</b> o desactivada.</p>
    {/if}
</section>

<section class="panel ultimos">
    <header class="cab-card"><h2 class="grow">Últimos avisos</h2>{#if n?.recent?.length > 6}<button class="btn ghost sm" onclick={() => todos = !todos}>{todos ? 'Ver menos' : 'Ver todos'}</button>{/if}</header>
    {#if n?.recent?.length}
        <ul class="recent">{#each (todos ? n.recent : n.recent.slice(0, 6)) as r}<li><span class="mark chico"><Bell size={14} /></span><span class="grow"><b>{r.title}</b><small class="muted">{r.body} · {ago(r.at)}</small></span></li>{/each}</ul>
    {:else}<p class="muted small">Aquí aparecen los avisos que te lleguen.</p>{/if}
</section>
</div>

<style>
    .avisos-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--gap); align-items:stretch; }
    .resumen { grid-column:1 / -1; }
    .avisos-grid > .panel { min-width:0; display:flex; flex-direction:column; gap:12px; }
    .cab-card { display:flex; align-items:center; gap:12px; }
    .cab-card h2 { margin:0; font-size:17px; }
    .cab-card small { display:block; margin-top:2px; }
    .mark { width:38px; height:38px; border-radius:11px; display:grid; place-items:center; flex:none; background:var(--accent-soft); color:var(--accent-ink); }
    .mark.ambar { background:color-mix(in srgb,var(--warn) 17%,transparent); color:var(--warn-ink); }
    .mark.chico { width:30px; height:30px; border-radius:9px; }
    .switch { appearance:none; width:46px; height:28px; flex:none; border-radius:99px; background:var(--surface-4); position:relative; cursor:pointer; transition:background .15s; margin:0; }
    .switch::after { content:''; position:absolute; top:3px; left:3px; width:22px; height:22px; border-radius:50%; background:#fff; transition:transform .15s; }
    .switch:checked { background:var(--accent); }
    .switch:checked::after { transform:translateX(18px); }
    .switch:disabled { opacity:.45; cursor:default; }
    .dos { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:24px; }
    .config, .frases { display:flex; flex-direction:column; gap:10px; min-width:0; }
    .frases { padding-left:24px; border-left:1px solid var(--line); }
    .config p, .frases p { margin:0; }
    .line { display:flex; align-items:center; gap:12px; min-height:44px; }
    .line input { width:19px; height:19px; accent-color:var(--accent); flex:none; }
    .line span { display:grid; gap:2px; } .line small { font-weight:400; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%,150px), 1fr)); gap:10px; }
    .grid label { display:grid; gap:4px; font-size:.85rem; color:var(--ink-2); }
    .days { display:flex; gap:6px; flex-wrap:wrap; }
    .days button { min-width:42px; min-height:42px; border-radius:999px; border:1px solid var(--line-2); background:transparent; color:inherit; font-weight:600; cursor:pointer; }
    .days button.on { background:var(--brand-grad); color:var(--brand-ink); border-color:transparent; }
    .incluye { display:flex; flex-wrap:wrap; gap:8px; }
    .ficha { display:inline-flex; align-items:center; gap:8px; min-height:40px; padding:0 14px 0 10px; border-radius:12px; border:1px solid var(--line-2); background:var(--surface-2); font-size:14px; cursor:pointer; }
    .ficha:has(input:checked) { border-color:color-mix(in srgb,var(--accent) 50%,transparent); }
    .ficha input { width:18px; height:18px; accent-color:var(--good); margin:0; }
    .sonaria { display:flex; flex-direction:column; gap:10px; margin-top:auto; padding-top:12px; border-top:1px solid var(--line); }
    .preview { margin:0 0 0 12%; padding:12px 16px; border:1px solid color-mix(in srgb,var(--accent) 40%,var(--line)); background:color-mix(in srgb,var(--accent) 10%,var(--surface-2)); border-radius:18px 18px 4px 18px; font-size:.92rem; line-height:1.5; }
    .pareja { display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:10px; align-self:flex-end; }
    .pareja.centro { align-self:center; }
    .titulo-frases { display:inline-flex; align-items:center; gap:8px; font-size:15px; }
    .frase { display:grid; gap:6px; }
    .frase-top { display:flex; align-items:center; gap:8px; min-height:32px; font-size:13.5px; }
    .frase-top b { flex:1; font-weight:600; color:var(--ink-2); }
    .cuenta { font-size:12px; }
    .frase textarea { width:100%; box-sizing:border-box; resize:vertical; font:inherit; font-size:15px; }
    .vars { display:flex; flex-wrap:wrap; gap:6px; }
    .var { min-height:32px; padding:2px 11px; border-radius:999px; border:1px solid var(--line-2); background:var(--accent-soft); color:var(--accent-ink); font:inherit; font-size:12.5px; cursor:pointer; }
    fieldset { min-width:0; border:0; padding:0; margin:0; display:grid; gap:8px; }
    fieldset.off { opacity:.5; }
    legend { margin-bottom:8px; display:inline-flex; align-items:center; gap:6px; }
    .temas { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    .tema { display:flex; align-items:center; gap:10px; min-height:48px; padding:6px 10px 6px 14px; border-radius:12px; border:1px solid var(--line-2); background:var(--surface-2); font-size:14px; cursor:pointer; min-width:0; }
    .tema .grow { display:grid; gap:2px; min-width:0; }
    .tema small { font-size:12px; }
    .quiet { display:flex; flex-direction:row; flex-wrap:nowrap; align-items:center; gap:8px; }
    .quiet input[type=time] { width:auto !important; flex:0 1 150px; }
    .devices, .recent { list-style:none; margin:0; padding:0; display:grid; gap:6px; }
    .devices li { display:flex; align-items:center; gap:8px; font-size:14px; }
    .recent { gap:0; }
    .recent li { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid var(--line); }
    .recent li:first-child { border-top:0; }
    .recent .grow { display:grid; gap:2px; min-width:0; } .recent b { font-size:14px; } .recent small { font-size:12.5px; overflow-wrap:anywhere; }
    .icon { display:grid; place-items:center; width:40px; height:40px; background:var(--surface-2); border:1px solid var(--line-2); border-radius:50%; cursor:pointer; color:var(--ink-2); flex:none; }
    .telefono > .line { margin-top:auto; }
    @media (width < 1100px) { .dos { grid-template-columns:minmax(0,1fr); } .frases { padding-left:0; border-left:0; padding-top:14px; border-top:1px solid var(--line); } }
    @media (width < 820px) {
        .avisos-grid { grid-template-columns:minmax(0,1fr); }
        .temas { grid-template-columns:minmax(0,1fr); }
        .pareja { grid-auto-flow:row; align-self:center; }
        .days { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px; }
        .days button { min-width:0; min-height:44px; padding:0; }
        .frase textarea { font-size:16px; }
        .var { min-height:44px; padding:2px 14px; }
        .ficha { min-height:44px; }
        .preview { margin-left:0; }
    }
</style>
