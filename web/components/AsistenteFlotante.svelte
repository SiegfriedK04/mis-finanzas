<script>
    // Asistente disponible desde cualquier pantalla: chat con la misma memoria de la página Asistente,
    // resúmenes del día y de la semana, y los análisis pedidos con "Analizar con IA".
    import { tick } from 'svelte';
    import { ui, session } from '../lib/api.svelte.js';
    import { ledger } from '../lib/profile.svelte.js';
    import { chat, loadHistory, ask, stop, summary, refreshInsight, stopInsight, useProfile } from '../lib/chat.svelte.js';
    import ChatMensaje from './ChatMensaje.svelte';
    import { escuchar, vozDisponible } from '../lib/voz.js';
    import { autosize } from '../lib/autosize.js';
    import { toast } from '../lib/api.svelte.js';
    import { Sparkles, X, Send, Square, Mic, Maximize2, WandSparkles, Zap, Brain, CalendarDays, CalendarRange, RefreshCw } from '@lucide/svelte';

    const MODES = [{ id: 'auto', label: 'Auto', icon: WandSparkles }, { id: 'fast', label: 'Rápido', icon: Zap }, { id: 'deep', label: 'Profundo', icon: Brain }];
    const HINTS = { auto: 'La app elige la ruta según la pregunta.', fast: 'Solo preguntas generales salen a la ruta rápida.', deep: 'Análisis con tu suscripción.' };
    useProfile(session.id);
    let question = $state(''), list = $state(), input = $state(), listening = $state(null);
    const voice = vozDisponible();
    // Toca el micrófono, habla y, al terminar, se envía solo.
    function dictate() {
        if (listening) { listening.stop(); return; }
        listening = escuchar({ onText: text => question = text, onError: message => { listening = null; toast(message, true); },
            onDone: text => { listening = null; if (text.trim()) send(); } });
    }

    async function open(view = 'chat') {
        chat.open = true; chat.view = view; loadHistory();
        await tick(); scrollDown(); if (view === 'chat') input?.focus();
    }
    function scrollDown() { if (list) list.scrollTop = list.scrollHeight; }
    $effect(() => { chat.messages.length; chat.busy; if (chat.open) tick().then(scrollDown); });
    $effect(() => { if (chat.open) loadHistory(); });

    async function send(e) {
        e?.preventDefault();
        const text = question; question = '';
        await ask(text, { month: ledger.month, module: ui.tab === 'asistente' ? 'asistente' : ui.tab });
    }
    function key(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }
    function expand() { chat.open = false; location.hash = '#asistente'; }
    function onWindowKey(e) { if (e.key === 'Escape' && chat.open) chat.open = false; }
    const created = value => value ? new Date(value).toLocaleString('es-PA', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) : '';
</script>

<svelte:window onkeydown={onWindowKey} />

{#if ui.tab !== 'asistente'}
    {#if !chat.open}
        <button class="fab" onclick={() => open()} aria-label="Abrir asistente" title="Asistente"><Sparkles size={22} /></button>
    {:else}
        <div class="sheet" role="dialog" aria-label="Asistente">
            <header>
                <span class="mark"><Sparkles size={16} /></span>
                <div class="seg" role="tablist" aria-label="Vista del asistente">
                    <button role="tab" aria-selected={chat.view === 'chat'} class:on={chat.view === 'chat'} onclick={() => open('chat')}>Chat</button>
                    <button role="tab" aria-selected={chat.view === 'insight'} class:on={chat.view === 'insight'} onclick={() => chat.view = 'insight'}>Resúmenes</button>
                </div>
                <span class="grow"></span>
                <button class="icon" onclick={expand} aria-label="Abrir en pantalla completa" title="Pantalla completa"><Maximize2 size={16} /></button>
                <button class="icon" onclick={() => chat.open = false} aria-label="Cerrar asistente" title="Cerrar"><X size={18} /></button>
            </header>

            {#if chat.view === 'chat'}
                <div class="body" bind:this={list}>
                    {#if !chat.messages.length}
                        <p class="empty muted">Pregunta algo o dicta tus gastos: «hoy compré una hamburguesa por 6.99». Se guardan al instante y puedes deshacerlos.</p>
                    {/if}
                    {#each chat.messages.slice(-30) as message}<ChatMensaje {message} compact />{/each}
                    {#if chat.busy}<div class="thinking" aria-label="Pensando"><span></span><span></span><span></span></div>{/if}
                </div>
                <div class="modes" role="radiogroup" aria-label="Modo de respuesta">
                    {#each MODES as item}<button type="button" role="radio" aria-checked={chat.mode === item.id} class:on={chat.mode === item.id} onclick={() => chat.mode = item.id}><item.icon size={13} />{item.label}</button>{/each}
                    <small class="muted">{HINTS[chat.mode]}</small>
                </div>
                <form class="composer" onsubmit={send}>
                    <textarea bind:this={input} bind:value={question} use:autosize={question} onkeydown={key} rows="1" maxlength="800" placeholder="Pregunta o anota un gasto…" aria-label="Pregunta para el asistente"></textarea>
                    {#if voice && !chat.busy}<button type="button" class="send voice" class:listening onclick={dictate} aria-label={listening ? 'Dejar de escuchar' : 'Dictar por voz'} title="Dictar por voz">{#if listening}<Square size={15} />{:else}<Mic size={17} />{/if}</button>{/if}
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
                        <div class="thinking" aria-label="Generando"><span></span><span></span><span></span></div>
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
{/if}

<style>
    .fab { position:fixed; right:max(22px,env(safe-area-inset-right)); bottom:calc(22px + var(--bottom-bar,0px) + env(safe-area-inset-bottom)); z-index:55; width:54px; height:54px; border-radius:18px; border:0; display:grid; place-items:center; cursor:pointer; background:var(--brand-grad); color:var(--brand-ink); box-shadow:0 14px 34px -10px rgba(0,0,0,.45); transition:transform .15s; }
    .fab:hover { transform:translateY(-2px); }
    .sheet { position:fixed; right:22px; bottom:22px; z-index:65; width:min(420px,calc(100vw - 44px)); height:min(640px,calc(100dvh - 44px)); display:flex; flex-direction:column; border:1px solid var(--line-2,var(--line)); border-radius:20px; overflow:hidden; background:color-mix(in srgb,var(--surface) 92%,transparent); backdrop-filter:blur(24px) saturate(1.3); -webkit-backdrop-filter:blur(24px) saturate(1.3); box-shadow:0 30px 70px -20px rgba(0,0,0,.5); }
    header { display:flex; align-items:center; gap:8px; padding:11px 12px; border-bottom:1px solid var(--line); }
    .mark { width:30px; height:30px; border-radius:10px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }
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
    .composer { display:flex; gap:8px; align-items:flex-end; padding:9px 12px calc(12px + env(safe-area-inset-bottom)); }
    .composer textarea { resize:none; min-height:42px; line-height:1.4; }
    .send { width:42px; height:42px; border-radius:13px; border:0; display:grid; place-items:center; cursor:pointer; flex:none; background:var(--brand-grad); color:var(--brand-ink); }
    .send:disabled { opacity:.4; cursor:default; }
    .send.voice { background:var(--surface-2); color:var(--ink-2); border:1px solid var(--line); }
    .send.voice.listening { background:var(--accent-soft); color:var(--accent-ink); border-color:color-mix(in srgb,var(--accent) 45%,var(--line)); }
    .thinking { display:flex; gap:5px; padding:6px 2px; }
    .thinking span { width:6px; height:6px; border-radius:50%; background:var(--ink-3); animation:pulse 1s infinite alternate; }
    .thinking span:nth-child(2) { animation-delay:.2s; } .thinking span:nth-child(3) { animation-delay:.4s; }
    @keyframes pulse { to { opacity:.2; } }
    @media (max-width:600px) {
        .fab { right:max(16px,env(safe-area-inset-right)); bottom:calc(14px + var(--bottom-bar,0px) + env(safe-area-inset-bottom)); width:46px; height:46px; border-radius:15px; }
        .sheet { inset:0; width:100%; height:100dvh; border-radius:0; border:0; padding-top:env(safe-area-inset-top); }
        .composer textarea { font-size:16px; } /* evita el zoom automático de iOS */
    }
    /* teléfono: nada cortado y botones de al menos 40 px para el dedo (informe de npm run capturas) */
    @media(max-width:600px){ .modes button { min-height:40px; padding:8px 12px; } header .icon, .icon { width:40px; height:40px; } }
</style>
