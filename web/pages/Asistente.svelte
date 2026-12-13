<script>
    import { api, post, toast, changed, session, del } from '../lib/api.svelte.js';
    import { thisMonth, money } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { Bot, Send, Sparkles, ShieldCheck, RefreshCw, ServerOff, Database, Lightbulb, Mic, Square, Zap, Brain, WandSparkles, Lock, Globe } from '@lucide/svelte';

    let status = $state(null), month = $state(thisMonth()), question = $state(''), busy = $state(false), listening=$state(false), messages = $state([]);
    const suggestions = ['¿Qué pagos están próximos a vencer?', 'Registra un gasto de $10 por hamburguesa.', 'Marca la tarea comprar pintura como completada.', '¿Cuánto puedo gastar diariamente hasta fin de mes?'];
    async function loadStatus(start = false) { status = await api(`/api/assistant/status${start ? '?start=1' : ''}`).catch(error => ({ ok: false, detail: error.message, models: [] })); }
    loadStatus();
    api('/api/assistant/history').then(rows=>{if(!messages.length)messages=rows}).catch(()=>{});
    async function clearHistory(){
        if(!confirm('¿Borrar el historial de tu perfil?'))return;
        try{await del('/api/assistant/history');messages=[]}catch(e){toast(e.message,true)}
    }
    async function choose(model) { try { status = await post('/api/assistant/model', { model }); toast('Modelo de Ollama actualizado'); } catch (error) { toast(error.message, true); } }
    const ROUTE_LABELS = { local: 'Privado · local', cli: 'Privado · suscripción', fast: 'Rápido · sin datos de la app' };
    const MODES = [
        { id: 'auto', label: 'Auto', icon: WandSparkles, hint: 'La app elige: datos de la casa en esta PC, preguntas generales por la ruta rápida.' },
        { id: 'fast', label: 'Rápido', icon: Zap, hint: 'Ruta rápida externa solo si la pregunta no tiene datos de la casa; si los tiene, responde en esta PC.' },
        { id: 'deep', label: 'Profundo', icon: Brain, hint: 'Análisis con tu suscripción (Claude o Codex) cuando esté conectada.' },
    ];
    let mode = $state('auto'), controller = null;
    let setupName = $state(preferences.values.callMe || session.user || '');
    const ready = $derived(!!preferences.values.aiReady);
    async function finishSetup(e) {
        e.preventDefault(); const name = setupName.trim();
        if (!name) return toast('Escribe cómo quieres que te llame', true);
        await updatePrefs({ lang: 'es', callMe: name.slice(0, 32), aiReady: true }, true);
        toast(`Listo, ${name}.`);
    }
    async function ask(e) {
        e?.preventDefault(); const text = question.trim(); if (!text || busy) return;
        messages = [...messages, { role: 'user', text }]; question = ''; busy = true; controller = new AbortController();
        try { const response = await post('/api/assistant/ask', { question: text, month, mode, module: 'asistente' }, { signal: controller.signal }); messages = [...messages, { role: 'assistant', ...response }]; }
        catch (error) { messages = [...messages, error.name === 'AbortError' ? { role: 'stopped', text: 'Respuesta detenida. La conversación queda guardada: puedes seguir preguntando.' } : { role: 'error', text: error.message }]; }
        busy = false; controller = null;
    }
    function stop() { controller?.abort(); }
    function use(text) { question = text; }
    function dictate(){
        const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
        if(!Recognition){toast('Este navegador no ofrece dictado por voz',true);return}
        const recognition=new Recognition();recognition.lang='es-PA';recognition.interimResults=false;recognition.continuous=false;
        recognition.onstart=()=>listening=true;recognition.onend=()=>listening=false;recognition.onerror=event=>{listening=false;toast(`No se pudo usar el micrófono: ${event.error}`,true)};
        recognition.onresult=event=>{question=event.results[0][0].transcript};recognition.start();
    }
    async function execute(message) {
        if (busy || message.executed) return;
        busy = true;
        try {
            const result = await post('/api/assistant/actions/confirm',message.action);
            const answer=result.message||(result.count ? `${result.count} ${result.count===1?'pago quedó registrado':'pagos quedaron registrados'} correctamente por ${money(result.total)}.` : 'La acción quedó completada.');
            messages = messages.map(item => item === message ? { ...item, executed: true, result, answer } : item);
            toast(answer); changed();
        } catch (error) { toast(error.message, true); }
        busy = false;
    }
</script>

<Head title="Asistente" eyebrow="PRIVADO POR RUTA · ACCIONES CON CONFIRMACIÓN">
    {#if messages.length}<button class="btn ghost" disabled={busy} onclick={clearHistory}>Borrar historial</button>{/if}
    <label class="month">Mes<input type="month" bind:value={month} /></label>
    <button class="btn ghost" onclick={() => loadStatus(session.integrations&&!status?.ok)}><RefreshCw size={15} />{status?.ok||!session.integrations ? 'Comprobar' : 'Iniciar Ollama'}</button>
</Head>

<section class="status panel" class:ready={status?.ok}>
    {#if status?.ok}<Bot size={24} />{:else}<ServerOff size={24} />{/if}
    <div class="grow"><b>{status?.ok ? 'Ollama está listo' : 'Ollama no está disponible'}</b><p class="muted small">{status?.detail || 'Comprobando el servicio local…'}{status && !status.ok ? ' Las acciones directas de la aplicación siguen disponibles.' : ''}</p></div>
    {#if session.admin && status?.models?.length}
        <label class="model">Modelo<select value={status.model} onchange={(e) => choose(e.currentTarget.value)}>{#each status.models as model}<option value={model}>{model}</option>{/each}</select></label>
    {/if}
</section>

{#if !ready}
    <form class="panel setup" onsubmit={finishSetup}>
        <span class="assistant-mark"><Sparkles size={22} /></span>
        <div class="grow"><b>Configura tu asistente</b><p class="muted small">Dime cómo quieres que te llame. Se guarda solo en tu perfil.</p></div>
        <label>Llámame<input bind:value={setupName} maxlength="32" placeholder="Tu nombre" /></label>
        <button class="btn primary">Guardar</button>
    </form>
{/if}

<div class="layout">
    <section class="panel chat">
        {#if !messages.length}
            <div class="welcome"><span class="assistant-mark"><Sparkles size={25} /></span><h2>Pregunta o solicita una acción</h2><p class="muted">Ollama explica los datos. Las acciones compatibles se preparan localmente y requieren tu confirmación antes de modificar registros.</p></div>
            <div class="suggestions">{#each suggestions as text}<button class="tile" onclick={() => use(text)}>{text}</button>{/each}</div>
        {:else}
            <div class="messages">
                {#each messages as message}
                    {#if message.role === 'user'}<article class="bubble user">{message.text}</article>
                    {:else if message.role === 'error'}<article class="bubble error"><b>No se pudo responder</b><span>{message.text}</span></article>
                    {:else if message.role === 'stopped'}<article class="bubble stopped">{message.text}</article>
                    {:else}<article class="answer"><header><span class="assistant-mark"><Bot size={17} /></span><div class="grow"><b>Asistente</b><small class="muted">{message.provider || message.model}{message.month ? ` · ${message.month}` : ''}</small></div>{#if message.route}<span class="route {message.route}" title="Ruta usada para esta respuesta">{#if message.route === 'fast'}<Globe size={12} />{:else}<Lock size={12} />{/if}{message.routeLabel || ROUTE_LABELS[message.route]}</span>{/if}</header><p>{message.answer}</p>{#if message.evidence.length}<div class="evidence"><span class="eyebrow">Datos utilizados</span><ul>{#each message.evidence as item}<li><Database size={14} />{item}</li>{/each}</ul></div>{/if}{#if message.recommendations.length}<div class="evidence"><span class="eyebrow">Recomendaciones</span><ul>{#each message.recommendations as item}<li><Lightbulb size={14} />{item}</li>{/each}</ul></div>{/if}{#if message.action && !message.executed}<div class="action-box"><div><b>{message.action.label||`Registrar ${message.action.count} ${message.action.count===1?'pago':'pagos'}`}</b><small>{message.action.summary||`${money(message.action.total)} en total · ${message.action.date}`}</small></div><button class="btn primary" onclick={()=>execute(message)} disabled={busy}>Confirmar acción</button></div>{/if}{#if message.caveat}<p class="caveat">{message.caveat}</p>{/if}</article>{/if}
                {/each}
                {#if busy}<article class="answer thinking"><span></span><span></span><span></span></article>{/if}
            </div>
        {/if}
        <div class="modes" role="radiogroup" aria-label="Modo de respuesta">{#each MODES as item}<button type="button" role="radio" aria-checked={mode === item.id} class:active={mode === item.id} title={item.hint} onclick={() => mode = item.id}><item.icon size={14} />{item.label}</button>{/each}<small class="muted">{MODES.find(item => item.id === mode).hint}</small></div>
        <form class="composer" onsubmit={ask}><textarea bind:value={question} rows="2" maxlength="800" placeholder="Pregunta o dicta una acción: registrar un gasto, completar una tarea…" disabled={busy}></textarea><button type="button" class="voice" class:listening onclick={dictate} aria-label="Dictar por voz" title="Dictar por voz" disabled={busy}>{#if listening}<Square size={16}/>{:else}<Mic size={19}/>{/if}</button>{#if busy}<button type="button" class="send" aria-label="Detener respuesta" title="Detener" onclick={stop}><Square size={17} /></button>{:else}<button class="send" aria-label="Enviar pregunta" title="Enviar" disabled={!question.trim()}><Send size={19} /></button>{/if}</form>
    </section>
    <aside class="panel privacy"><ShieldCheck size={24} /><h2>Privacidad por ruta</h2><p class="muted small">Cada respuesta indica su ruta. <b>Privado · local</b>: reglas de la app y Ollama en esta PC. <b>Privado · suscripción</b>: Claude o Codex con tu cuenta, para análisis. <b>Rápido</b>: solo preguntas generales; la app bloquea montos, nombres, agenda, tareas, equipos y red antes de enviarlas.</p><div class="rule"><b>Acciones controladas</b><span class="muted small">La aplicación muestra exactamente qué cambiará y solicita confirmación antes de escribir.</span></div><div class="rule"><b>Memoria por perfil</b><span class="muted small">La conversación se guarda en tu perfil. Si detienes una respuesta, la siguiente pregunta conserva el contexto. Nunca se guardan credenciales.</span></div></aside>
</div>

<style>
    .month { display:flex; align-items:center; gap:7px; color:var(--ink-3); font-size:12px; }.month input { width:150px !important; padding:8px 10px !important; }
    .status { flex-direction:row; align-items:center; margin-bottom:var(--gap); border-color:color-mix(in srgb,var(--warn) 35%,var(--line)); }.status.ready { border-color:color-mix(in srgb,var(--good) 38%,var(--line)); }.status>:global(svg) { color:var(--warn-ink); }.status.ready>:global(svg) { color:var(--good-ink); }.status p { margin:2px 0 0; }.model { display:flex; align-items:center; gap:7px; color:var(--ink-3); font-size:12px; }.model select { width:190px; padding:8px 10px; }
    .layout { display:grid; grid-template-columns:minmax(0,2.2fr) minmax(260px,.8fr); gap:var(--gap); align-items:start; }.chat { min-height:620px; padding:0; overflow:hidden; }.welcome { text-align:center; max-width:560px; margin:70px auto 22px; padding:0 24px; display:flex; align-items:center; flex-direction:column; gap:9px; }.welcome p,.welcome h2 { margin:0; }.assistant-mark { width:38px; height:38px; border-radius:13px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }.suggestions { display:grid; grid-template-columns:1fr 1fr; gap:9px; padding:0 22px; }.suggestions button { text-align:left; cursor:pointer; color:var(--ink-2); }.suggestions button:hover { border-color:var(--line-3); color:var(--ink); }
    .messages { padding:20px; display:flex; flex-direction:column; gap:15px; overflow:auto; max-height:570px; }.bubble { max-width:78%; padding:10px 13px; border-radius:15px; }.bubble.user { align-self:flex-end; background:var(--accent-soft); border:1px solid color-mix(in srgb,var(--accent) 25%,transparent); }.bubble.error { display:flex; flex-direction:column; color:var(--crit-ink); background:color-mix(in srgb,var(--crit) 8%,var(--surface-2)); }.answer { border:1px solid var(--line); border-radius:15px; padding:15px; display:flex; flex-direction:column; gap:12px; background:var(--surface-2); }.answer header { display:flex; align-items:center; gap:9px; }.answer header .assistant-mark { width:30px; height:30px; border-radius:10px; }.answer header div { display:flex; flex-direction:column; }.answer p { margin:0; }.evidence { border-top:1px solid var(--line); padding-top:10px; }.evidence ul { list-style:none; padding:0; margin:7px 0 0; display:flex; flex-direction:column; gap:6px; }.evidence li { display:flex; gap:7px; align-items:flex-start; color:var(--ink-2); font-size:13px; }.evidence li :global(svg) { flex:none; margin-top:2px; }.caveat { color:var(--warn-ink); font-size:13px; }
    .thinking { flex-direction:row; width:max-content; }.thinking span { width:6px; height:6px; border-radius:50%; background:var(--ink-3); animation:pulse 1s infinite alternate; }.thinking span:nth-child(2){animation-delay:.2s}.thinking span:nth-child(3){animation-delay:.4s}@keyframes pulse{to{opacity:.2}}
    .action-box { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:12px; border-radius:12px; background:color-mix(in srgb,var(--accent) 9%,var(--surface)); border:1px solid color-mix(in srgb,var(--accent) 25%,var(--line)); }.action-box div { display:flex; flex-direction:column; gap:3px; }.action-box small { color:var(--ink-3); }
    .composer { margin-top:auto; padding:14px; border-top:1px solid var(--line); display:flex; gap:9px; align-items:flex-end; background:var(--surface); }.composer textarea { resize:none; }.send,.voice { width:42px; height:42px; border-radius:13px; display:grid; place-items:center; cursor:pointer; flex:none; }.send { border:0; background:var(--brand-grad); color:var(--brand-ink); }.voice{border:1px solid var(--line);background:var(--surface-2);color:var(--ink-2)}.voice:hover,.voice.listening{color:var(--accent-ink);border-color:color-mix(in srgb,var(--accent) 45%,var(--line));background:var(--accent-soft)}.send:disabled,.voice:disabled { opacity:.4; cursor:default; }
    .setup { flex-direction:row; align-items:flex-end; flex-wrap:wrap; gap:12px; margin-bottom:var(--gap); }.setup .grow { min-width:220px; }.setup p { margin:2px 0 0; }.setup label { display:flex; flex-direction:column; gap:5px; color:var(--ink-3); font-size:12px; }.setup select,.setup input { width:170px; }
    .route { display:inline-flex; align-items:center; gap:5px; padding:3px 8px; border-radius:99px; font-size:11px; font-weight:600; white-space:nowrap; background:color-mix(in srgb,var(--good) 12%,var(--surface)); color:var(--good-ink); }.route.fast { background:color-mix(in srgb,var(--accent) 12%,var(--surface)); color:var(--accent-ink); }
    .bubble.stopped { align-self:center; font-size:13px; color:var(--ink-3); background:var(--surface-2); border:1px dashed var(--line-2,var(--line)); }
    .modes { display:flex; align-items:center; gap:6px; flex-wrap:wrap; padding:10px 14px 0; border-top:1px solid var(--line); margin-top:auto; }.modes button { display:inline-flex; align-items:center; gap:5px; padding:6px 10px; border-radius:99px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink-2); font-size:12px; cursor:pointer; }.modes button.active { background:var(--accent-soft); color:var(--accent-ink); border-color:color-mix(in srgb,var(--accent) 40%,var(--line)); }.modes small { flex-basis:100%; font-size:11.5px; }
    .composer { border-top:0 !important; margin-top:0 !important; }
    .privacy { position:sticky; top:28px; }.privacy>:global(svg) { color:var(--good-ink); }.privacy p,.privacy h2 { margin:0; }.rule { display:flex; flex-direction:column; padding-top:12px; border-top:1px solid var(--line); }
    @media(max-width:960px){.layout{grid-template-columns:1fr}.privacy{position:static}.chat{min-height:560px}}
    @media(max-width:600px){
        .month { width:100%; display:grid; grid-template-columns:auto minmax(0,1fr); }
        .month input { width:100% !important; }
        .status { display:grid; grid-template-columns:32px minmax(0,1fr); align-items:start; gap:10px 12px; }
        .status > :global(svg) { margin-top:2px; }
        .status .grow b { display:block; font-size:16px; line-height:1.25; }
        .status .grow p { line-height:1.45; }
        .model { grid-column:1 / -1; width:100%; display:grid; grid-template-columns:auto minmax(0,1fr); }
        .model select { width:100%; }
        .welcome { margin:42px auto 20px; padding:0 18px; }
        .welcome h2 { font-size:23px; line-height:1.2; }
        .suggestions{grid-template-columns:1fr; padding:0 14px}.bubble{max-width:92%}
        .composer { padding:11px; }
        .setup { flex-direction:column; align-items:stretch; }.setup select,.setup input { width:100%; }
    }
</style>
