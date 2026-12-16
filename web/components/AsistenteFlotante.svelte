<script>
    // Asistente disponible desde cualquier pantalla: chat con la misma memoria de la página Asistente,
    // resúmenes del día y de la semana, y los análisis pedidos con "Analizar con IA".
    import { tick } from 'svelte';
    import { ui, session } from '../lib/api.svelte.js';
    import { ledger } from '../lib/profile.svelte.js';
    import { chat, loadHistory, ask, stop, summary, refreshInsight, stopInsight, setModo, useProfile, escuchando, setLeer, callar, hayLectura, ESTADOS } from '../lib/chat.svelte.js';
    import Orbe from './asistente/Orbe.svelte';
    import PlanHoja from './asistente/PlanHoja.svelte';
    import ChatMensaje from './ChatMensaje.svelte';
    import { arrastre } from '../lib/arrastre.js';
    import { escuchar, vozDisponible } from '../lib/voz.js';
    import { autosize } from '../lib/autosize.js';
    import { toast } from '../lib/api.svelte.js';
    import { Volume2, VolumeX, X, Send, Square, Mic, Maximize2, WandSparkles, Zap, Brain, CalendarDays, CalendarRange, RefreshCw } from '@lucide/svelte';

    const MODES = [{ id: 'auto', label: 'Auto', icon: WandSparkles }, { id: 'fast', label: 'Rápido', icon: Zap }, { id: 'deep', label: 'Profundo', icon: Brain }];
    const HINTS = { auto: 'La app elige la ruta según la pregunta.', fast: 'Solo preguntas generales salen a la ruta rápida.', deep: 'Análisis con tu suscripción: los datos salen a Anthropic u OpenAI' };
    useProfile(session.id);
    let question = $state(''), list = $state(), input = $state();
    const voice = vozDisponible(), lectura = hayLectura();
    let reconocimiento = null;
    const listening = $derived(chat.estado === 'escuchando');
    // mientras se genera un resumen, el orbe también «piensa»
    const estadoOrbe = $derived(chat.view === 'insight' && chat.insightBusy ? 'pensando' : chat.investigando && chat.estado === 'reposo' ? 'pensando' : chat.estado);
    // Toca el micrófono, habla y, al terminar, se envía solo.
    function dictate() {
        if (reconocimiento) { reconocimiento.stop(); return; }
        escuchando(true);
        reconocimiento = escuchar({ onText: text => question = text, onError: message => { reconocimiento = null; escuchando(false); toast(message, true); },
            onDone: text => { reconocimiento = null; escuchando(false); if (text.trim()) send(); } });
        if (!reconocimiento) escuchando(false);
    }

    export async function open(view = 'chat', draft = '', mic = false) {
        if (ui.tab === 'asistente') {
            document.querySelector('main .composer textarea')?.focus();
            return;
        }
        if (draft) question = draft;
        chat.open = true; chat.view = view;
        await tick(); scrollDown(); if (view === 'chat') input?.focus();
        if (mic && voice && !listening && !chat.busy) dictate();
    }
    function scrollDown() { if (list) list.scrollTop = list.scrollHeight; }
    $effect(() => { chat.messages.length; chat.busy; if (chat.open) tick().then(scrollDown); });
    $effect(() => { if (chat.open) loadHistory(); });

    async function send(e) {
        e?.preventDefault();
        if (chat.busy || !question.trim()) return;          // Enter mientras responde: el texto se queda en la caja
        const text = question; question = '';
        const r = await ask(text, { month: ledger.month, module: ui.tab === 'asistente' ? 'asistente' : ui.tab });
        if ((r === false || r === 'fallo') && !question) question = text;
    }
    function key(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }
    function expand() { chat.open = false; location.hash = '#asistente'; }
    function onWindowKey(e) { if (e.key === 'Escape' && chat.open) chat.open = false; }
    const created = value => value ? new Date(value).toLocaleString('es-PA', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) : '';
</script>

<svelte:window onkeydown={onWindowKey} />

<PlanHoja />

{#if ui.tab !== 'asistente' && chat.open}
        <div class="sheet azul-profundo" role="dialog" aria-label="Asistente" use:arrastre={{ cerrar: () => chat.open = false, desplazable: '.body' }}>
            <div class="agarradera" aria-hidden="true"><i></i></div>
            <header>
                <span class="mark"><Orbe estado={estadoOrbe} /></span>
                <div class="seg" role="tablist" aria-label="Vista del asistente">
                    <button role="tab" aria-selected={chat.view === 'chat'} class:on={chat.view === 'chat'} onclick={() => open('chat')}>Chat</button>
                    <button role="tab" aria-selected={chat.view === 'insight'} class:on={chat.view === 'insight'} onclick={() => chat.view = 'insight'}>Resúmenes</button>
                </div>
                <span class="grow"></span>
                {#if chat.estado === 'hablando'}<button class="icon" onclick={callar} aria-label="Silenciar" title="Silenciar"><VolumeX size={16} /></button>{/if}
                {#if lectura}<button class="icon" class:leyendo={chat.leer} aria-pressed={chat.leer} onclick={() => setLeer(!chat.leer)} aria-label="Leer respuestas en voz alta" title="Leer respuestas en voz alta"><Volume2 size={16} /></button>{/if}
                <button class="icon" onclick={expand} aria-label="Abrir en pantalla completa" title="Pantalla completa"><Maximize2 size={16} /></button>
                <button class="icon" onclick={() => chat.open = false} aria-label="Cerrar asistente" title="Cerrar"><X size={18} /></button>
            </header>

            {#if chat.view === 'chat'}
                <div class="body" bind:this={list} aria-live="polite">
                    {#if !chat.messages.length}
                        <p class="empty muted">Pregunta algo o dicta tus gastos: «hoy compré una hamburguesa por 6.99». Se guardan al instante y puedes deshacerlos.</p>
                    {/if}
                    {#each chat.messages.slice(-30) as message (message)}<ChatMensaje {message} compact />{/each}
                    {#if chat.busy && chat.estado === 'pensando'}<p class="pensando" role="status">Casita está pensando…</p>{:else if chat.investigando}<p class="pensando" role="status">Investigando… te aviso cuando esté</p>{:else if ESTADOS[chat.estado]}<p class="pensando" role="status">{ESTADOS[chat.estado]}</p>{/if}
                </div>
                <div class="modes" role="radiogroup" aria-label="Modo de respuesta">
                    {#each MODES as item}<button type="button" role="radio" aria-checked={chat.mode === item.id} class:on={chat.mode === item.id} onclick={() => setModo(item.id)}><item.icon size={13} />{item.label}</button>{/each}
                    <small class="muted">{HINTS[chat.mode]}</small>
                </div>
                <form class="composer" class:escucha={listening} onsubmit={send}>
                    <textarea bind:this={input} bind:value={question} use:autosize={question} onkeydown={key} rows="1" maxlength="800" placeholder="Pregunta o anota un gasto…" aria-label="Pregunta para el asistente"></textarea>
                    {#if voice && !chat.busy}<button type="button" class="send voice" class:listening onclick={dictate} aria-label={listening ? 'Dejar de escuchar' : 'Dictar por voz'} title="Dictar por voz">{#if listening}<Square size={15} />{:else}<Mic size={19} />{/if}</button>{/if}
                    {#if chat.busy}<button type="button" class="send" onclick={stop} aria-label="Detener respuesta" title="Detener"><Square size={15} /></button>
                    {:else}<button class="send" disabled={!question.trim()} aria-label="Enviar" title="Enviar"><Send size={17} /></button>{/if}
                </form>
            {:else}
                <div class="body">
                    <div class="quick">
                        <button class="tile" onclick={() => summary('daily')} disabled={chat.insightBusy}><CalendarDays size={17} /><span><b>Hoy</b><small class="muted">Gastos, vencimientos y agenda</small></span></button>
                        <button class="tile" onclick={() => summary('weekly')} disabled={chat.insightBusy}><CalendarRange size={17} /><span><b>Esta semana</b><small class="muted">Comparada con la anterior</small></span></button>
                    </div>
                    {#if chat.insightTitle}<h3>{chat.insightTitle}</h3>{/if}
                    {#if chat.insightBusy}
                        <div class="orbe-grande" role="status" aria-label="Generando"><Orbe estado="pensando" /></div>
                        <button class="btn ghost small-btn" onclick={stopInsight}><Square size={13} />Detener</button>
                    {:else if chat.insightError}
                        <p class="error">{chat.insightError}</p>
                    {:else if chat.insight}
                        <ChatMensaje message={{ role: 'assistant', ...chat.insight }} compact />
                        <div class="meta"><small class="muted">Generado {created(chat.insight.created)}. Se guarda para no gastar llamadas.</small><button class="btn ghost small-btn" onclick={refreshInsight}><RefreshCw size={13} />Actualizar</button></div>
                    {:else}
                        <p class="empty muted">Elige un resumen, o usa "Analizar con IA" en cualquier sección.</p>
                    {/if}
                </div>
            {/if}
        </div>
{/if}

<style>
    .sheet { transform:translateY(var(--dy, 0px)); position:fixed; right:22px; bottom:22px; z-index:65; width:min(420px,calc(100vw - 44px)); height:min(640px,calc(100dvh - 44px)); display:flex; flex-direction:column; border:1px solid var(--line-2,var(--line)); border-radius:20px; overflow:hidden; backdrop-filter:blur(24px) saturate(1.3); -webkit-backdrop-filter:blur(24px) saturate(1.3); box-shadow:0 30px 70px -20px rgba(0,0,0,.6), 0 0 0 1px rgb(80 130 255 / .18); }
    .agarradera { display:none; place-items:center; padding:8px 0 0; touch-action:none; } .agarradera i { width:42px; height:5px; border-radius:99px; background:rgb(255 255 255 / .3); }
    header { display:flex; align-items:center; gap:8px; padding:11px 12px; border-bottom:1px solid var(--line); }
    .mark { width:44px; height:44px; margin:-6px -4px; display:block; flex:none; }
    .icon.leyendo { color:#fff; background:rgb(59 123 255 / .35); }
    .pensando { margin:0; font-size:13px; color:var(--accent-ink); animation:late 1.4s ease-in-out infinite; }
    @keyframes late { 50% { opacity:.45; } }
    .orbe-grande { width:110px; height:110px; align-self:center; }
    .send.voice { position:relative; background:linear-gradient(135deg,#2f6bff,#22c7ff); color:#fff; border:0; box-shadow:0 0 14px rgb(47 107 255 / .5); }
    .send.voice.listening::after { content:''; position:absolute; inset:-4px; border-radius:16px; border:2px solid rgb(70 200 255 / .8); animation:anillo 1.1s ease-out infinite; }
    @keyframes anillo { from { transform:scale(.92); opacity:1; } to { transform:scale(1.25); opacity:0; } }
    @media (prefers-reduced-motion: reduce) { .pensando, .send.voice.listening::after { animation:none; } }
    .seg { display:flex; padding:3px; border-radius:11px; background:var(--surface-2); border:1px solid var(--line); }
    .seg button { border:0; background:none; padding:5px 11px; border-radius:8px; font-size:13px; color:var(--ink-2); cursor:pointer; }
    .seg button.on { background:var(--surface); color:var(--ink); box-shadow:0 1px 3px rgba(0,0,0,.12); font-weight:600; }
    .icon { width:32px; height:32px; border-radius:10px; border:0; background:none; color:var(--ink-2); display:grid; place-items:center; cursor:pointer; }
    .icon:hover { background:var(--surface-2); color:var(--ink); }
    .body { flex:1; overflow-y:auto; overscroll-behavior:contain; padding:14px; display:flex; flex-direction:column; gap:12px; }
    .empty { margin:auto 0; text-align:center; font-size:14px; padding:0 10px; }
    h3 { margin:4px 0 0; font-size:15px; }
    .quick { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    .quick .tile { display:flex; gap:9px; align-items:flex-start; text-align:left; cursor:pointer; color:var(--ink); }
    .quick .tile span { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .quick .tile small { font-size:11.5px; }
    .quick .tile :global(svg) { flex:none; color:var(--accent-ink); margin-top:2px; }
    .meta { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .small-btn { display:inline-flex; align-items:center; gap:6px; padding:6px 10px; font-size:12.5px; width:max-content; }
    .error { color:var(--crit-ink); margin:0; }
    .modes { display:flex; align-items:center; gap:5px; flex-wrap:wrap; padding:9px 12px 0; border-top:1px solid var(--line); }
    .modes button { display:inline-flex; align-items:center; gap:4px; padding:5px 9px; border-radius:99px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink-2); font-size:12px; cursor:pointer; }
    .modes button.on { background:var(--accent-soft); color:var(--accent-ink); border-color:color-mix(in srgb,var(--accent) 40%,var(--line)); }
    .modes small { flex-basis:100%; font-size:11px; }
    .composer { display:flex; gap:8px; align-items:flex-end; margin:6px 10px calc(10px + env(safe-area-inset-bottom)); padding:7px; border-radius:22px; border:1px solid var(--line-2); background:rgb(255 255 255 / .06); backdrop-filter:blur(18px); -webkit-backdrop-filter:blur(18px); }
    .composer textarea { background:transparent; border-color:transparent; }
    .composer textarea { resize:none; min-height:42px; line-height:1.4; }
    .send { width:42px; height:42px; border-radius:13px; border:0; display:grid; place-items:center; cursor:pointer; flex:none; background:var(--brand-grad); color:var(--brand-ink); }
    .send:disabled { opacity:.4; cursor:default; }
    @media (width < 820px) {
        .agarradera { display:grid; }
        .sheet { inset:0; width:100%; height:100dvh; border-radius:0; border:0; padding-top:env(safe-area-inset-top); }
        .composer textarea { font-size:16px; } /* evita el zoom automático de iOS */
    }
    @media(width < 370px){ .mark { width:36px; height:36px; } header { gap:4px; padding-inline:6px; } }
    @media(width < 820px){ .modes button { min-height:44px; padding:8px 10px; } header .icon, .icon, .send { width:44px; height:44px; flex:none; } header .seg { width:auto; } header .seg button { min-height:44px; padding:4px 8px; } }
</style>
