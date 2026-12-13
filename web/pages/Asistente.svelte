<script>
    // Casita, el asistente de la casa. En la computadora: el chat y, a la derecha, el estado, por dónde va cada
    // respuesta y las opciones. En el teléfono esas opciones van en el menú ··· de la cabecera.
    import { api, post, toast, session } from '../lib/api.svelte.js';
    import { thisMonth } from '../lib/fmt.js';
    import Head from '../components/Head.svelte';
    import ChatMensaje from '../components/ChatMensaje.svelte';
    import { escuchar, vozDisponible } from '../lib/voz.js';
    import { autosize } from '../lib/autosize.js';
    import { chat, loadHistory, ask as askChat, stop, clearHistory, useProfile } from '../lib/chat.svelte.js';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { Send, Sparkles, ShieldCheck, RefreshCw, Mic, Square, Zap, Brain, WandSparkles, Wallet, CalendarDays, ShoppingCart, HousePlug,
        Cloud, Ellipsis, Trash2, X } from '@lucide/svelte';

    const voice = vozDisponible();
    let status = $state(null), month = $state(thisMonth()), question = $state(''), listening = $state(null), opciones = $state(false);
    useProfile(session.id); loadHistory(true); chat.open = false;
    const TEMAS = [
        { titulo: 'Finanzas', icono: Wallet, tono: 'good', preguntas: ['¿Qué pagos están próximos a vencer?', '¿Cuánto puedo gastar diariamente hasta fin de mes?'] },
        { titulo: 'Agenda', icono: CalendarDays, tono: 'accent', preguntas: ['¿Qué tenemos el sábado?', 'Marca la tarea comprar pintura como completada.'] },
        { titulo: 'Gastos y compras', icono: ShoppingCart, tono: 'warn', preguntas: ['Hoy compré una hamburguesa por 6.99 y un café por 2.50.', '¿Cuánto gastamos en supermercado este mes?'] },
        { titulo: 'Casa', icono: HousePlug, tono: 'violet', preguntas: ['¿Qué recordatorios del hogar tocan esta semana?', '¿Qué tareas de la casa están atrasadas?'] },
    ];
    async function loadStatus(start = false) { status = await api(`/api/assistant/status${start ? '?start=1' : ''}`).catch(error => ({ ok: false, detail: error.message, models: [] })); }
    loadStatus();
    async function choose(model) { try { status = await post('/api/assistant/model', { model }); toast('Modelo de Ollama actualizado'); } catch (error) { toast(error.message, true); } }
    const MODES = [
        { id: 'auto', label: 'Auto', icon: WandSparkles, hint: 'Auto: los datos de la casa se quedan en esta PC. Las preguntas generales van por la ruta rápida.' },
        { id: 'fast', label: 'Rápido', icon: Zap, hint: 'Rápido: ruta externa solo si la pregunta no tiene datos de la casa; si los tiene, responde en esta PC.' },
        { id: 'deep', label: 'Profundo', icon: Brain, hint: 'Profundo: análisis con tu suscripción (Claude o Codex) cuando esté conectada.' },
    ];
    let setupName = $state(preferences.values.callMe || session.user || '');
    const ready = $derived(!!preferences.values.aiReady);
    const nombre = $derived((preferences.values.callMe || session.user || '').trim().split(/\s+/)[0]);
    async function finishSetup(e) {
        e.preventDefault(); const name = setupName.trim();
        if (!name) return toast('Escribe cómo quieres que te llame', true);
        await updatePrefs({ lang: 'es', callMe: name.slice(0, 32), aiReady: true }, true);
        toast(`Listo, ${name}.`);
    }
    async function ask(e) { e?.preventDefault(); const text = question; question = ''; await askChat(text, { month, module: 'asistente' }); }
    let area = $state();
    function use(text) { question = text; area?.focus(); }
    let end = $state();
    $effect(() => { chat.messages.length; chat.busy; end?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    function dictate(){
        if(listening){listening.stop();return}
        listening=escuchar({onText:text=>question=text,onError:message=>{listening=null;toast(message,true)},onDone:text=>{listening=null;if(text.trim())ask()}});
    }
</script>

{#snippet estado()}
    <span class="state" class:ok={status?.ok} title={status?.detail||''}><i></i>{!status?'Comprobando…':status.ok?'Ollama listo':'Ollama apagado'}</span>
{/snippet}

{#snippet modos(grande)}
    <div class="modes" class:grande role="radiogroup" aria-label="Modo de respuesta">
        {#each MODES as item}<button type="button" role="radio" aria-checked={chat.mode === item.id} class:active={chat.mode === item.id} title={item.hint} onclick={() => chat.mode = item.id}><item.icon size={grande ? 16 : 14} />{item.label}</button>{/each}
    </div>
{/snippet}

<Head title="Casita">
    <span class="lema">Tu asistente de la casa · cada respuesta indica si salió de esta PC</span>
    <span class="solo-tel">{@render estado()}</span>
    <button class="btn ghost round solo-tel" aria-label="Opciones de Casita" aria-expanded={opciones} onclick={() => opciones = !opciones}>{#if opciones}<X size={18}/>{:else}<Ellipsis size={18}/>{/if}</button>
</Head>

{#if !ready}
    <form class="panel setup" onsubmit={finishSetup}>
        <span class="assistant-mark"><Sparkles size={22} /></span>
        <div class="grow"><b>Configura a Casita</b><p class="muted small">Dime cómo quieres que te llame. Se guarda solo en tu perfil.</p></div>
        <label>Llámame<input bind:value={setupName} maxlength="32" placeholder="Tu nombre" /></label>
        <button class="btn primary">Guardar</button>
    </form>
{/if}

<div class="solo-tel modos-tel">
    {@render modos(true)}
    <small class="muted">{MODES.find(item => item.id === chat.mode).hint}</small>
</div>

<div class="casita">
    <section class="panel chat">
        {#if !chat.messages.length}
            <div class="welcome">
                <span class="assistant-mark"><Sparkles size={25} /></span>
                <h2>Hola{nombre ? ', ' + nombre : ''}. Soy Casita, ¿en qué te ayudo?</h2>
                <p class="muted">Pregunta por los gastos, la agenda o la casa, o dicta lo que compraste.</p>
            </div>
            <div class="temas">
                {#each TEMAS as tema (tema.titulo)}
                    <div class="tema" data-tono={tema.tono}>
                        <h3><span class="ico"><tema.icono size={16} /></span>{tema.titulo}</h3>
                        {#each tema.preguntas as text}<button class="sugerencia" onclick={() => use(text)}>{text}</button>{/each}
                    </div>
                {/each}
            </div>
        {:else}
            <div class="messages">
                {#each chat.messages as message}<ChatMensaje {message} />{/each}
                {#if chat.busy}<article class="thinking"><span></span><span></span><span></span><small class="muted">Casita responde…</small></article>{/if}
                <span bind:this={end} class="end"></span>
            </div>
        {/if}
        <div class="dock">
            <div class="solo-pc">{@render modos(false)}</div>
            <form class="composer" onsubmit={ask}>
                <textarea bind:this={area} bind:value={question} use:autosize={question} rows="1" maxlength="800" placeholder="Pregúntale a Casita o anota un gasto…" disabled={chat.busy}></textarea>
                {#if voice}<button type="button" class="voice" class:listening onclick={dictate} aria-label="Dictar por voz" title="Dictar por voz" disabled={chat.busy}>{#if listening}<Square size={16}/>{:else}<Mic size={19}/>{/if}</button>{/if}
                {#if chat.busy}<button type="button" class="send" aria-label="Detener respuesta" title="Detener" onclick={stop}><Square size={17} /></button>
                {:else}<button class="send" aria-label="Enviar pregunta" title="Enviar" disabled={!question.trim()}><Send size={19} /></button>{/if}
            </form>
        </div>
    </section>

    <aside class="lado" class:abierto={opciones}>
        <section class="panel caja">
            <header class="caja-top"><h3>Estado</h3><span class="solo-pc">{@render estado()}</span></header>
            {#if session.admin && status?.models?.length}
                <label>Modelo de Ollama<select value={status.model} onchange={(e) => choose(e.currentTarget.value)}>{#each status.models as model}<option value={model}>{model}</option>{/each}</select></label>
            {/if}
            <label>Mes de las preguntas<input type="month" bind:value={month} /></label>
            {#if !status?.ok}<button class="btn ghost" onclick={() => loadStatus(session.integrations)}><RefreshCw size={15} />{session.integrations ? 'Iniciar Ollama' : 'Comprobar'}</button>{/if}
        </section>
        <section class="panel caja">
            <h3>¿Por dónde va cada respuesta?</h3>
            <div class="ruta"><span class="ficha local"><ShieldCheck size={12} />Privado · esta PC</span><p>Reglas de la app y Ollama en esta PC. Todo lo que tiene datos de la casa.</p></div>
            <div class="ruta"><span class="ficha nube"><Cloud size={12} />Nube · Claude/Codex</span><p>Claude o Codex con tu suscripción, para análisis. Modo Profundo.</p></div>
            <div class="ruta"><span class="ficha rapido"><Zap size={12} />Rápido · Groq</span><p>Solo preguntas generales, sin nombres ni datos de la casa. Groq primero y OpenRouter de respaldo.</p></div>
            <p class="muted small">Antes de cambiar algo, Casita te muestra qué va a cambiar. La conversación se guarda en tu perfil y nunca guarda contraseñas.</p>
        </section>
        <section class="panel caja">
            {#if ready}
                <label class="direct"><input type="checkbox" role="switch" checked={!!preferences.values.directExpenses} onchange={(e) => updatePrefs({ directExpenses: e.currentTarget.checked }, true)} />
                    <span><b>Guardar gastos dictados sin preguntar</b><small class="muted">Si está apagado, te muestro el gasto para corregirlo antes de guardarlo.</small></span></label>
            {/if}
            {#if chat.messages.length}<button class="btn ghost borrar" disabled={chat.busy} onclick={clearHistory}><Trash2 size={15} />Borrar historial</button>{/if}
        </section>
    </aside>
</div>

<style>
    .lema { font-size:13px; color:var(--ink-3); }
    .casita { display:grid; grid-template-columns:minmax(0,1fr) 300px; gap:var(--gap,16px); align-items:start; }
    .solo-tel { display:none !important; }
    .assistant-mark { width:44px; height:44px; border-radius:14px; display:grid; place-items:center; background:var(--brand-grad); color:var(--brand-ink); flex:none; }
    .chat { padding:0; overflow:hidden; min-height:600px; display:flex; flex-direction:column; }
    .welcome { text-align:center; max-width:620px; margin:40px auto 22px; padding:0 24px; display:flex; align-items:center; flex-direction:column; gap:9px; }
    .welcome h2 { margin:6px 0 0; font-size:24px; line-height:1.25; letter-spacing:-.02em; }
    .welcome p { margin:0; }
    .temas { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; padding:0 22px 18px; }
    .tema { --tono:var(--accent); display:grid; gap:8px; align-content:start; padding:14px; border-radius:16px; border:1px solid var(--line-2); background:var(--surface-2); }
    .tema[data-tono="good"] { --tono:var(--good); } .tema[data-tono="warn"] { --tono:var(--warn); } .tema[data-tono="violet"] { --tono:color-mix(in srgb,var(--accent) 50%,var(--crit)); }
    .tema h3 { margin:0 0 2px; font-size:14px; display:flex; align-items:center; gap:9px; }
    .ico { width:30px; height:30px; border-radius:9px; display:grid; place-items:center; background:color-mix(in srgb,var(--tono) 16%,transparent); color:var(--tono); }
    .sugerencia { text-align:left; cursor:pointer; color:var(--ink-2); font:inherit; font-size:13.5px; line-height:1.35; padding:10px 12px; min-height:44px; border-radius:12px; border:1px solid var(--line-2); background:var(--surface); }
    .sugerencia:hover { border-color:var(--line-3); color:var(--ink); }
    .messages { padding:20px; display:flex; flex-direction:column; gap:15px; overflow:auto; max-height:600px; }
    .thinking { display:flex; align-items:center; gap:5px; width:max-content; padding:10px 14px; border-radius:14px; background:var(--surface-2); }
    .thinking span { width:6px; height:6px; border-radius:50%; background:var(--ink-3); animation:pulse 1s infinite alternate; }
    .thinking span:nth-child(2){animation-delay:.2s}.thinking span:nth-child(3){animation-delay:.4s}.thinking small{margin-left:6px}
    @keyframes pulse{to{opacity:.2}}
    .dock { margin-top:auto; padding:12px 14px 14px; display:grid; gap:10px; }
    .end { height:0; margin-top:-15px; }
    .modes { display:inline-flex; gap:2px; padding:3px; border-radius:999px; border:1px solid var(--line); background:var(--surface-2); max-width:100%; }
    .modes button { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:7px 13px; border-radius:99px; border:0; background:none; color:var(--ink-2); font:inherit; font-size:13px; cursor:pointer; }
    .modes button.active { background:var(--surface-4); color:var(--ink); box-shadow:inset 0 0 0 1px var(--line-2); }
    .composer { padding:8px; border-radius:16px; border:1px solid var(--line-2); display:flex; gap:9px; align-items:flex-end; background:var(--surface); }
    .composer textarea { resize:none; min-height:44px; line-height:1.4; }
    .send,.voice { width:44px; height:44px; border-radius:13px; display:grid; place-items:center; cursor:pointer; flex:none; }
    .send { border:0; background:var(--brand-grad); color:var(--brand-ink); }
    .voice { border:1px solid var(--line); background:var(--surface-2); color:var(--ink-2); }
    .voice:hover,.voice.listening { color:var(--accent-ink); border-color:color-mix(in srgb,var(--accent) 45%,var(--line)); background:var(--accent-soft); }
    .send:disabled,.voice:disabled { opacity:.4; cursor:default; }
    .lado { display:grid; gap:var(--gap,16px); min-width:0; }
    .caja { display:grid; gap:12px; }
    .caja h3 { margin:0; font-size:15px; }
    .caja-top { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .caja label { display:grid; gap:6px; font-size:12px; color:var(--ink-3); }
    .ruta { display:grid; gap:6px; padding-bottom:10px; border-bottom:1px solid var(--line); }
    .ruta p, .caja p { margin:0; font-size:12.5px; line-height:1.45; color:var(--ink-2); }
    /* las fichas nunca se cortan: no se encogen y el texto de al lado se acomoda */
    .ficha { display:inline-flex; align-items:center; gap:5px; width:max-content; max-width:100%; flex:none; padding:4px 9px; border-radius:99px; font-size:11.5px; font-weight:600; line-height:1.3; }
    .ficha.local { background:color-mix(in srgb,var(--good) 14%,var(--surface)); color:var(--good-ink); }
    .ficha.nube { background:color-mix(in srgb,var(--accent) 14%,var(--surface)); color:var(--accent-ink); }
    .ficha.rapido { background:color-mix(in srgb,var(--warn) 14%,var(--surface)); color:var(--warn); }
    .direct { display:flex !important; align-items:flex-start; gap:12px; cursor:pointer; color:var(--ink) !important; font-size:14px !important; }
    .direct input { width:18px; height:18px; accent-color:var(--accent); flex:none; margin-top:2px; }
    .direct span { display:grid; gap:3px; } .direct small { font-size:12.5px; }
    .borrar { justify-self:start; }
    .state { display:inline-flex; align-items:center; gap:7px; font-size:13px; color:var(--warn-ink); padding:7px 12px; border-radius:999px; border:1px solid var(--line-2); white-space:nowrap; }
    .state i { width:7px; height:7px; border-radius:50%; background:currentColor; }
    .state.ok { color:var(--good-ink); }
    .setup { flex-direction:row; align-items:flex-end; flex-wrap:wrap; gap:12px; margin-bottom:var(--gap); }
    .setup .grow { min-width:220px; } .setup p { margin:2px 0 0; }
    .setup label { display:flex; flex-direction:column; gap:5px; color:var(--ink-3); font-size:12px; } .setup input { width:170px; }
    @media(width < 1100px) { .casita { grid-template-columns:minmax(0,1fr) 260px; } .temas { grid-template-columns:1fr; } }
    @media(width < 820px) {
        .solo-tel { display:inline-flex !important; } .solo-pc, .lema { display:none !important; }
        .modos-tel { display:grid !important; gap:8px; margin-bottom:14px; }
        .modos-tel small { font-size:12.5px; line-height:1.4; }
        .modes.grande { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); width:100%; padding:4px; }
        .modes.grande button { min-height:44px; font-size:14.5px; }
        .round { width:44px; height:44px; padding:0; justify-content:center; border-radius:50%; }
        .casita { grid-template-columns:minmax(0,1fr); }
        /* las opciones del menú ··· aparecen arriba del chat */
        .lado { display:none; order:-1; } .lado.abierto { display:grid; }
        .chat { min-height:0; overflow:visible; }
        .welcome { margin:24px auto 16px; padding:0 18px; } .welcome h2 { font-size:21px; }
        .temas { grid-template-columns:1fr; padding:0 14px 14px; }
        .messages { max-height:none; overflow:visible; padding:16px 14px; }
        .dock { position:sticky; bottom:calc(var(--bottom-bar,0px) + env(safe-area-inset-bottom)); z-index:4; background:var(--surface); border-radius:0 0 var(--radius,18px) var(--radius,18px); box-shadow:0 -10px 18px -14px rgba(0,0,0,.35); padding:10px 11px 11px; }
        .setup { flex-direction:column; align-items:stretch; } .setup input { width:100%; }
    }
</style>
