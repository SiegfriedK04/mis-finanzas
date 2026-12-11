<script>
    import { api, post, toast, changed } from '../lib/api.svelte.js';
    import { thisMonth, money } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import { Bot, Send, Sparkles, ShieldCheck, RefreshCw, ServerOff, Database, Lightbulb } from '@lucide/svelte';

    let status = $state(null), month = $state(thisMonth()), question = $state(''), busy = $state(false), messages = $state([]);
    const suggestions = ['Marca todos los pagos de hoy como pagados.', '¿Por qué gasté más este mes?', '¿Cuánto puedo gastar diariamente hasta fin de mes?', '¿Qué categorías están cerca del límite?'];
    async function loadStatus() { status = await api('/api/assistant/status').catch(error => ({ ok: false, detail: error.message, models: [] })); }
    loadStatus();
    async function choose(model) { try { status = await post('/api/assistant/model', { model }); toast('Modelo de Ollama actualizado'); } catch (error) { toast(error.message, true); } }
    async function ask(e) {
        e?.preventDefault(); const text = question.trim(); if (!text || busy) return;
        messages = [...messages, { role: 'user', text }]; question = ''; busy = true;
        try { const response = await post('/api/assistant/ask', { question: text, month }); messages = [...messages, { role: 'assistant', ...response }]; }
        catch (error) { messages = [...messages, { role: 'error', text: error.message }]; }
        busy = false;
    }
    function use(text) { question = text; }
    async function execute(message) {
        if (busy || message.executed) return;
        busy = true;
        try {
            const result = await post('/api/assistant/actions/pay-today');
            messages = messages.map(item => item === message ? { ...item, executed: true, result, answer: result.count ? `${result.count} ${result.count===1?'pago quedó registrado':'pagos quedaron registrados'} correctamente por ${money(result.total)}.` : 'No quedaban pagos con vencimiento para hoy.' } : item);
            toast('Pagos de hoy actualizados'); changed();
        } catch (error) { toast(error.message, true); }
        busy = false;
    }
</script>

<Head title="Asistente financiero" eyebrow="LOCAL · PRIVADO · ACCIONES CON CONFIRMACIÓN">
    <label class="month">Mes<input type="month" bind:value={month} /></label>
    <button class="btn ghost" onclick={loadStatus}><RefreshCw size={15} />Comprobar</button>
</Head>

<section class="status panel" class:ready={status?.ok}>
    {#if status?.ok}<Bot size={24} />{:else}<ServerOff size={24} />{/if}
    <div class="grow"><b>{status?.ok ? 'Ollama está listo' : 'Ollama no está disponible'}</b><p class="muted small">{status?.detail || 'Comprobando el servicio local…'}{status && !status.ok ? ' Las acciones directas de la aplicación siguen disponibles.' : ''}</p></div>
    {#if status?.models?.length}
        <label class="model">Modelo<select value={status.model} onchange={(e) => choose(e.currentTarget.value)}>{#each status.models as model}<option value={model}>{model}</option>{/each}</select></label>
    {/if}
</section>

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
                    {:else}<article class="answer"><header><span class="assistant-mark"><Bot size={17} /></span><div><b>Asistente local</b><small class="muted">{message.model} · {message.month}</small></div></header><p>{message.answer}</p>{#if message.evidence.length}<div class="evidence"><span class="eyebrow">Datos utilizados</span><ul>{#each message.evidence as item}<li><Database size={14} />{item}</li>{/each}</ul></div>{/if}{#if message.recommendations.length}<div class="evidence"><span class="eyebrow">Recomendaciones</span><ul>{#each message.recommendations as item}<li><Lightbulb size={14} />{item}</li>{/each}</ul></div>{/if}{#if message.action && !message.executed}<div class="action-box"><div><b>Registrar {message.action.count} {message.action.count===1?'pago':'pagos'}</b><small>{money(message.action.total)} en total · {message.action.date}</small></div><button class="btn primary" onclick={()=>execute(message)} disabled={busy}>Confirmar pagos</button></div>{/if}{#if message.caveat}<p class="caveat">{message.caveat}</p>{/if}</article>{/if}
                {/each}
                {#if busy}<article class="answer thinking"><span></span><span></span><span></span></article>{/if}
            </div>
        {/if}
        <form class="composer" onsubmit={ask}><textarea bind:value={question} rows="2" maxlength="800" placeholder="Pregunta por tus finanzas o solicita marcar los pagos de hoy…" disabled={busy}></textarea><button class="send" aria-label="Enviar pregunta" title="Enviar" disabled={busy || !question.trim()}><Send size={19} /></button></form>
    </section>
    <aside class="panel privacy"><ShieldCheck size={24} /><h2>Privacidad local</h2><p class="muted small">La consulta se procesa en esta computadora. Ollama recibe únicamente resúmenes calculados, nunca credenciales de Gmail ni contraseñas.</p><div class="rule"><b>Acciones controladas</b><span class="muted small">La aplicación muestra exactamente qué cambiará y solicita confirmación antes de escribir.</span></div><div class="rule"><b>Sin internet</b><span class="muted small">Esta sección no usa búsquedas externas ni proveedores en la nube.</span></div></aside>
</div>

<style>
    .month { display:flex; align-items:center; gap:7px; color:var(--ink-3); font-size:12px; }.month input { width:150px !important; padding:8px 10px !important; }
    .status { flex-direction:row; align-items:center; margin-bottom:var(--gap); border-color:color-mix(in srgb,var(--warn) 35%,var(--line)); }.status.ready { border-color:color-mix(in srgb,var(--good) 38%,var(--line)); }.status>:global(svg) { color:var(--warn-ink); }.status.ready>:global(svg) { color:var(--good-ink); }.status p { margin:2px 0 0; }.model { display:flex; align-items:center; gap:7px; color:var(--ink-3); font-size:12px; }.model select { width:190px; padding:8px 10px; }
    .layout { display:grid; grid-template-columns:minmax(0,2.2fr) minmax(260px,.8fr); gap:var(--gap); align-items:start; }.chat { min-height:620px; padding:0; overflow:hidden; }.welcome { text-align:center; max-width:560px; margin:70px auto 22px; padding:0 24px; display:flex; align-items:center; flex-direction:column; gap:9px; }.welcome p,.welcome h2 { margin:0; }.assistant-mark { width:38px; height:38px; border-radius:13px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }.suggestions { display:grid; grid-template-columns:1fr 1fr; gap:9px; padding:0 22px; }.suggestions button { text-align:left; cursor:pointer; color:var(--ink-2); }.suggestions button:hover { border-color:var(--line-3); color:var(--ink); }
    .messages { padding:20px; display:flex; flex-direction:column; gap:15px; overflow:auto; max-height:570px; }.bubble { max-width:78%; padding:10px 13px; border-radius:15px; }.bubble.user { align-self:flex-end; background:var(--accent-soft); border:1px solid color-mix(in srgb,var(--accent) 25%,transparent); }.bubble.error { display:flex; flex-direction:column; color:var(--crit-ink); background:color-mix(in srgb,var(--crit) 8%,var(--surface-2)); }.answer { border:1px solid var(--line); border-radius:15px; padding:15px; display:flex; flex-direction:column; gap:12px; background:var(--surface-2); }.answer header { display:flex; align-items:center; gap:9px; }.answer header .assistant-mark { width:30px; height:30px; border-radius:10px; }.answer header div { display:flex; flex-direction:column; }.answer p { margin:0; }.evidence { border-top:1px solid var(--line); padding-top:10px; }.evidence ul { list-style:none; padding:0; margin:7px 0 0; display:flex; flex-direction:column; gap:6px; }.evidence li { display:flex; gap:7px; align-items:flex-start; color:var(--ink-2); font-size:13px; }.evidence li :global(svg) { flex:none; margin-top:2px; }.caveat { color:var(--warn-ink); font-size:13px; }
    .thinking { flex-direction:row; width:max-content; }.thinking span { width:6px; height:6px; border-radius:50%; background:var(--ink-3); animation:pulse 1s infinite alternate; }.thinking span:nth-child(2){animation-delay:.2s}.thinking span:nth-child(3){animation-delay:.4s}@keyframes pulse{to{opacity:.2}}
    .action-box { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:12px; border-radius:12px; background:color-mix(in srgb,var(--accent) 9%,var(--surface)); border:1px solid color-mix(in srgb,var(--accent) 25%,var(--line)); }.action-box div { display:flex; flex-direction:column; gap:3px; }.action-box small { color:var(--ink-3); }
    .composer { margin-top:auto; padding:14px; border-top:1px solid var(--line); display:flex; gap:9px; align-items:flex-end; background:var(--surface); }.composer textarea { resize:none; }.send { width:42px; height:42px; border-radius:13px; border:0; display:grid; place-items:center; background:var(--brand-grad); color:var(--brand-ink); cursor:pointer; flex:none; }.send:disabled { opacity:.4; cursor:default; }
    .privacy { position:sticky; top:28px; }.privacy>:global(svg) { color:var(--good-ink); }.privacy p,.privacy h2 { margin:0; }.rule { display:flex; flex-direction:column; padding-top:12px; border-top:1px solid var(--line); }
    @media(max-width:960px){.layout{grid-template-columns:1fr}.privacy{position:static}.chat{min-height:560px}} @media(max-width:600px){.suggestions{grid-template-columns:1fr}.status{align-items:flex-start}.model{width:100%}.model select{flex:1}.bubble{max-width:92%}}
</style>
