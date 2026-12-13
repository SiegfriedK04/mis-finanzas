<script>
    import { api, post, toast, session } from '../lib/api.svelte.js';
    import { thisMonth } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import ChatMensaje from '../components/ChatMensaje.svelte';
    import { escuchar, vozDisponible } from '../lib/voz.js';
    import { autosize } from '../lib/autosize.js';
    import { chat, loadHistory, ask as askChat, stop, clearHistory, useProfile } from '../lib/chat.svelte.js';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { Send, Sparkles, ShieldCheck, RefreshCw, Mic, Square, Zap, Brain, WandSparkles } from '@lucide/svelte';

    const voice = vozDisponible();
    let status = $state(null), month = $state(thisMonth()), question = $state(''), listening=$state(null);
    useProfile(session.id); loadHistory(true); chat.open = false;
    const suggestions = ['¿Qué pagos están próximos a vencer?', 'Hoy compré una hamburguesa por 6.99 y un café por 2.50.', 'Marca la tarea comprar pintura como completada.', '¿Cuánto puedo gastar diariamente hasta fin de mes?'];
    async function loadStatus(start = false) { status = await api(`/api/assistant/status${start ? '?start=1' : ''}`).catch(error => ({ ok: false, detail: error.message, models: [] })); }
    loadStatus();
    async function choose(model) { try { status = await post('/api/assistant/model', { model }); toast('Modelo de Ollama actualizado'); } catch (error) { toast(error.message, true); } }
    const MODES = [
        { id: 'auto', label: 'Auto', icon: WandSparkles, hint: 'La app elige: datos de la casa en esta PC, preguntas generales por la ruta rápida.' },
        { id: 'fast', label: 'Rápido', icon: Zap, hint: 'Ruta rápida externa solo si la pregunta no tiene datos de la casa; si los tiene, responde en esta PC.' },
        { id: 'deep', label: 'Profundo', icon: Brain, hint: 'Análisis con tu suscripción (Claude o Codex) cuando esté conectada.' },
    ];
    let setupName = $state(preferences.values.callMe || session.user || '');
    const ready = $derived(!!preferences.values.aiReady);
    async function finishSetup(e) {
        e.preventDefault(); const name = setupName.trim();
        if (!name) return toast('Escribe cómo quieres que te llame', true);
        await updatePrefs({ lang: 'es', callMe: name.slice(0, 32), aiReady: true }, true);
        toast(`Listo, ${name}.`);
    }
    async function ask(e) { e?.preventDefault(); const text = question; question = ''; await askChat(text, { month, module: 'asistente' }); }
    function use(text) { question = text; }
    let end = $state();
    $effect(() => { chat.messages.length; chat.busy; end?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    function dictate(){
        if(listening){listening.stop();return}
        listening=escuchar({onText:text=>question=text,onError:message=>{listening=null;toast(message,true)},onDone:text=>{listening=null;if(text.trim())ask()}});
    }
</script>

<Head title="Asistente" eyebrow="Tus datos se quedan en esta PC">
  <div class="tools">
    <span class="state" class:ok={status?.ok} title={status?.detail||''}><i></i>{!status?'Comprobando…':status.ok?'Ollama listo':'Ollama apagado'}</span>
    {#if session.admin && status?.models?.length}<select class="model" aria-label="Modelo de Ollama" value={status.model} onchange={(e) => choose(e.currentTarget.value)}>{#each status.models as model}<option value={model}>{model}</option>{/each}</select>{/if}
    {#if chat.messages.length}<button class="btn ghost" disabled={chat.busy} onclick={clearHistory}>Borrar historial</button>{/if}
    <label class="month">Mes<input type="month" bind:value={month} /></label>
    {#if !status?.ok}<button class="btn ghost" onclick={() => loadStatus(session.integrations)}><RefreshCw size={15} />{session.integrations ? 'Iniciar Ollama' : 'Comprobar'}</button>{/if}
  </div>
</Head>





{#if !ready}
    <form class="panel setup" onsubmit={finishSetup}>
        <span class="assistant-mark"><Sparkles size={22} /></span>
        <div class="grow"><b>Configura tu asistente</b><p class="muted small">Dime cómo quieres que te llame. Se guarda solo en tu perfil.</p></div>
        <label>Llámame<input bind:value={setupName} maxlength="32" placeholder="Tu nombre" /></label>
        <button class="btn primary">Guardar</button>
    </form>
{/if}

<section class="panel chat">
        {#if !chat.messages.length}
            <div class="welcome"><span class="assistant-mark"><Sparkles size={25} /></span><h2>¿En qué te ayudo?</h2><p class="muted">Pregunta por tus gastos, la agenda o la casa, o dicta lo que compraste.</p></div>
            <div class="suggestions">{#each suggestions as text}<button class="tile" onclick={() => use(text)}>{text}</button>{/each}</div>
        {:else}
            <div class="messages">
                {#each chat.messages as message}<ChatMensaje {message} />{/each}
                {#if chat.busy}<article class="thinking"><span></span><span></span><span></span></article>{/if}
                <span bind:this={end} class="end"></span>
            </div>
        {/if}
        <div class="dock">
        <div class="modes" role="radiogroup" aria-label="Modo de respuesta">{#each MODES as item}<button type="button" role="radio" aria-checked={chat.mode === item.id} class:active={chat.mode === item.id} title={item.hint} onclick={() => chat.mode = item.id}><item.icon size={14} />{item.label}</button>{/each}<small class="muted">{MODES.find(item => item.id === chat.mode).hint}</small></div>
        <form class="composer" onsubmit={ask}><textarea bind:value={question} use:autosize={question} rows="1" maxlength="800" placeholder="Pregunta o anota un gasto…" disabled={chat.busy}></textarea>{#if voice}<button type="button" class="voice" class:listening onclick={dictate} aria-label="Dictar por voz" title="Dictar por voz" disabled={chat.busy}>{#if listening}<Square size={16}/>{:else}<Mic size={19}/>{/if}</button>{/if}{#if chat.busy}<button type="button" class="send" aria-label="Detener respuesta" title="Detener" onclick={stop}><Square size={17} /></button>{:else}<button class="send" aria-label="Enviar pregunta" title="Enviar" disabled={!question.trim()}><Send size={19} /></button>{/if}</form>
        </div>
    </section>
{#if ready}
    <label class="direct"><input type="checkbox" checked={!!preferences.values.directExpenses} onchange={(e) => updatePrefs({ directExpenses: e.currentTarget.checked }, true)} />
        <span>Guardar los gastos dictados sin preguntar <small class="muted">· si está apagado, te muestro el gasto para corregirlo antes de guardar</small></span></label>
{/if}
<details class="privacy"><summary><ShieldCheck size={15} />¿Por dónde va cada respuesta?</summary>
    <p><b>Privado · local:</b> reglas de la app y Ollama en esta PC. <b>Privado · suscripción:</b> Claude o Codex con tu cuenta, para análisis. <b>Rápido:</b> solo preguntas generales; la app quita montos, nombres, agenda, tareas, equipos y red antes de enviarlas.</p>
    <p>Antes de cambiar algo, el asistente te muestra qué va a cambiar. La conversación se guarda en tu perfil y nunca guarda contraseñas.</p>
</details>

<style>
    .month { display:flex; align-items:center; gap:7px; color:var(--ink-3); font-size:12px; }.month input { width:150px !important; padding:8px 10px !important; }
    .chat { min-height:620px; padding:0; overflow:hidden; }.welcome { text-align:center; max-width:560px; margin:70px auto 22px; padding:0 24px; display:flex; align-items:center; flex-direction:column; gap:9px; }.welcome p,.welcome h2 { margin:0; }.assistant-mark { width:38px; height:38px; border-radius:13px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }.suggestions { display:grid; grid-template-columns:1fr 1fr; gap:9px; padding:0 22px; }.suggestions button { text-align:left; cursor:pointer; color:var(--ink-2); }.suggestions button:hover { border-color:var(--line-3); color:var(--ink); }
    .messages { padding:20px; display:flex; flex-direction:column; gap:15px; overflow:auto; max-height:570px; }
    .thinking { display:flex; gap:5px; width:max-content; padding:6px 2px; }.thinking span { width:6px; height:6px; border-radius:50%; background:var(--ink-3); animation:pulse 1s infinite alternate; }.thinking span:nth-child(2){animation-delay:.2s}.thinking span:nth-child(3){animation-delay:.4s}@keyframes pulse{to{opacity:.2}}
    
    .dock { margin-top:auto; } .end { height:0; margin-top:-15px; }
    .direct { display:flex; align-items:center; gap:10px; cursor:pointer; margin:14px 4px 0; font-size:14px; }
    .direct input { width:18px; height:18px; accent-color:var(--accent); flex:none; }
    .state { display:inline-flex; align-items:center; gap:7px; font-size:13px; color:var(--warn-ink); padding:7px 12px; border-radius:999px; border:1px solid var(--line-2); }
    .state i { width:7px; height:7px; border-radius:50%; background:currentColor; }
    .state.ok { color:var(--good-ink); }
    .model { width:auto !important; padding:7px 30px 7px 12px !important; border-radius:999px !important; font-size:13px; }
    .composer { margin-top:auto; padding:14px; border-top:1px solid var(--line); display:flex; gap:9px; align-items:flex-end; background:var(--surface); }.composer textarea { resize:none; min-height:44px; line-height:1.4; }.send,.voice { width:42px; height:42px; border-radius:13px; display:grid; place-items:center; cursor:pointer; flex:none; }.send { border:0; background:var(--brand-grad); color:var(--brand-ink); }.voice{border:1px solid var(--line);background:var(--surface-2);color:var(--ink-2)}.voice:hover,.voice.listening{color:var(--accent-ink);border-color:color-mix(in srgb,var(--accent) 45%,var(--line));background:var(--accent-soft)}.send:disabled,.voice:disabled { opacity:.4; cursor:default; }
    .setup { flex-direction:row; align-items:flex-end; flex-wrap:wrap; gap:12px; margin-bottom:var(--gap); }.setup .grow { min-width:220px; }.setup p { margin:2px 0 0; }.setup label { display:flex; flex-direction:column; gap:5px; color:var(--ink-3); font-size:12px; }.setup input { width:170px; }
    
    
    .modes { display:flex; align-items:center; gap:6px; flex-wrap:wrap; padding:10px 14px 0; border-top:1px solid var(--line); margin-top:auto; }.modes button { display:inline-flex; align-items:center; gap:5px; padding:6px 10px; border-radius:99px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink-2); font-size:12px; cursor:pointer; }.modes button.active { background:var(--accent-soft); color:var(--accent-ink); border-color:color-mix(in srgb,var(--accent) 40%,var(--line)); }.modes small { flex-basis:100%; font-size:11.5px; }
    .composer { border-top:0 !important; margin-top:0 !important; }
    .privacy { margin:10px 4px 0; font-size:13px; color:var(--ink-3); }
    .privacy summary { cursor:pointer; display:inline-flex; align-items:center; gap:6px; list-style:none; }
    .privacy summary::-webkit-details-marker { display:none; }
    .privacy p { margin:8px 0 0; line-height:1.5; max-width:820px; }
    @media(max-width:960px){.chat{min-height:560px}}
    @media(max-width:600px){
        .month { width:100%; display:grid; grid-template-columns:auto minmax(0,1fr); }
        .month input { width:100% !important; }
        .welcome { margin:42px auto 20px; padding:0 18px; }
        .welcome h2 { font-size:23px; line-height:1.2; }
        .suggestions{grid-template-columns:1fr; padding:0 14px}
        .composer { padding:11px; }
        .setup { flex-direction:column; align-items:stretch; }.setup input { width:100%; }
        /* cabecera compacta: estado, modelo y mes en una fila que se acomoda sola */
        .tools { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
        .tools .state { padding:6px 10px; }
        .tools .model { flex:1 1 120px; min-width:0; max-width:100%; }
        .month { width:auto; flex:1 1 170px; display:flex; }
        .month input { flex:1; min-width:0; width:auto !important; -webkit-appearance:none; appearance:none; text-align:left; }
        /* la conversación usa el scroll de la página; modos y caja de texto quedan visibles sobre la barra inferior */
        .chat { min-height:0; overflow:visible; }
        .messages { max-height:none; overflow:visible; padding:16px 14px; }
        .dock { position:sticky; bottom:calc(var(--bottom-bar,0px) + env(safe-area-inset-bottom)); z-index:4; background:var(--surface); border-radius:0 0 var(--radius,18px) var(--radius,18px); box-shadow:0 -10px 18px -14px rgba(0,0,0,.35); }
        .modes { padding:10px 11px 0; flex-wrap:nowrap; }
        .modes small { display:none; }
        .welcome { margin:28px auto 16px; }
    }
    /* teléfono: nada cortado y botones de al menos 40 px para el dedo (informe de npm run capturas) */
    @media(max-width:600px){ .modes button { min-height:40px; padding:8px 13px; font-size:13px; } }
</style>
