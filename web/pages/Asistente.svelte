<script>
    // Casita, el asistente de la casa: una sola pantalla, el recuadro azul con el orbe. El orbe es el micrófono;
    // la conversación completa vive en la hoja Historial y las opciones en la hoja de ajustes (⚙).
    import { flushSync, onDestroy } from 'svelte';
    import { toast, session, post } from '../lib/api.svelte.js';
    import { thisMonth } from '../lib/fmt.js';
    import ChatMensaje from '../components/ChatMensaje.svelte';
    import { autosize } from '../lib/autosize.js';
    import { cargar } from '../lib/cargar.js';
    import { breve } from '../lib/formato.js';
    import { grabar, puedeGrabar } from '../lib/grabar.js';
    import { fade } from 'svelte/transition';
    import Orbe from '../components/asistente/Orbe.svelte';
    import Hoja from '../components/asistente/Hoja.svelte';
    import AjustesCasita from '../components/asistente/AjustesCasita.svelte';
    import MiniReproductor from '../components/asistente/MiniReproductor.svelte';
    import { suscribirMusica, musica } from '../lib/musica.svelte.js';
    import { chat, loadHistory, ask as askChat, stop, useProfile, escuchando, setLeer, desbloquearVoz, voz, cargarVozEstado, callar, hayLectura, ESTADOS } from '../lib/chat.svelte.js';
    import { preferences, updatePrefs } from '../lib/profile.svelte.js';
    import { Send, Sparkles, Square, Mic, Settings, Menu, Volume2, VolumeX, Lock, MessagesSquare, Keyboard, Pause, Play, SkipForward, SkipBack, Volume1, ClipboardList, Maximize2, Music, ChevronRight } from '@lucide/svelte';

    const lectura = hayLectura();
    // Pantalla ancha (computadora): dos columnas, el orbe a la izquierda y la conversación a la derecha. En ventanas angostas y en el teléfono todo sigue en una columna.
    let ancho = $state(false), conv = $state();
    $effect(() => {
        const mq = matchMedia('(min-width: 1100px)');
        const poner = () => { ancho = mq.matches; };
        poner(); mq.addEventListener('change', poner);
        return () => mq.removeEventListener('change', poner);
    });
    const SUGERENCIAS = ['¿Cuánto gastamos este mes?', '¿Qué hay hoy en la agenda?', 'Pon algo de música'];
    let question = $state('');
    const month = thisMonth();
    cargarVozEstado();
    useProfile(session.id); loadHistory(true); chat.open = false;

    let setupName = $state(preferences.values.callMe || session.user || '');
    const ready = $derived(!!preferences.values.aiReady);
    const nombre = $derived((preferences.values.callMe || session.user || '').trim().split(/\s+/)[0]);
    async function finishSetup(e) {
        e.preventDefault(); const name = setupName.trim();
        if (!name) return toast('Escribe cómo quieres que te llame', true);
        await updatePrefs({ lang: 'es', callMe: name.slice(0, 32), aiReady: true }, true);
        toast(`Listo, ${name}.`);
    }
    async function ask(e) {
        e?.preventDefault();
        if (chat.busy || !question.trim()) return;          // Enter mientras responde: el texto se queda en la caja
        const text = question; question = '';
        const r = await askChat(text, { month, module: 'asistente' });
        if ((r === false || r === 'fallo') && !question) question = text;
    }
    let area = $state();

    // hoja abierta: 'completa' (la respuesta entera), 'historial' o 'ajustes'
    let hoja = $state(null);
    const ultimo = $derived(chat.messages.at(-1));
    const ultimaPregunta = $derived(chat.messages.findLast(m => m.role === 'user'));
    const respuesta = $derived(ultimo && ultimo.role !== 'user' ? ultimo : null);
    // mientras Casita piensa, la respuesta anterior se queda atenuada: sin ella la columna quedaba vacía y luego
    // la nueva entraba con un fundido, y cada paso del plan de viaje parecía recargar la página
    const previa = $derived(!respuesta && chat.busy ? chat.messages.findLast(m => m.role !== 'user') : null);
    const mostrada = $derived(respuesta || previa);
    const hayOpciones = $derived(respuesta?.role === 'assistant' && !!respuesta.choices?.length && !respuesta.chosen && !respuesta.guia && !respuesta.ficha && ultimo === respuesta);
    const TITULOS = { completa: 'Respuesta completa', historial: 'Historial', ajustes: 'Ajustes de Casita' };
    const completaDisponible = $derived(respuesta?.role === 'assistant');
    // Si bajo el orbe solo cabe un resumen, el botón lo dice con texto: «Respuesta completa»
    const hayMas = $derived(completaDisponible && !ancho && (respuesta.resumenVoz ? respuesta.resumenVoz.trim() !== String(respuesta.answer ?? '').trim() : breve(respuesta.answer).recortado));
    const abrirMenu = () => dispatchEvent(new CustomEvent('casita:menu'));

    // Versión A (15-dic): la respuesta se desvanece a los pocos segundos y queda solo el orbe.
    // No se va mientras Casita habla, escribe o espera algo de ti (botones, ficha, plan, «¿quisiste decir…?»).
    const ESPERA_MS = 6000;
    const pendiente = r => !!(r.plan || r.ficha || r.quisiste || r.investigacion?.estado === 'buscando'
        || (r.choices?.length && !r.chosen) || (r.action && !r.executed && !r.discarded));
    let oculta = $state(false), reloj = $state(0);
    const cuenta = $derived(!ancho && !!respuesta && !pendiente(respuesta) && !chat.busy && chat.estado === 'reposo' && !hoja && !teclado);
    // vuelve a mostrarse solo con una respuesta nueva o al tocar; hablarle al orbe no trae de vuelta la anterior
    $effect(() => { reloj; respuesta; oculta = false; });
    $effect(() => {
        if (!cuenta || oculta) return;
        const t = setTimeout(() => oculta = true, ESPERA_MS);
        return () => clearTimeout(t);
    });
    const reaparecer = () => reloj++;
    // en la columna de la conversación, una respuesta nueva se lee desde el principio
    $effect(() => { respuesta; ultimaPregunta; conv?.scrollTo?.({ top: 0 }); });
    // la última pregunta se quedó sin respuesta (se cortó la conexión o llegó desde Siri a medias): se dice y se ofrece repetir
    const huerfana = $derived(!chat.busy && ultimo?.role === 'user');
    // la pregunta sin respuesta se quita antes de enviarla otra vez, para que no quede duplicada
    async function repetir() {
        if (chat.busy || ultimo?.role !== 'user') return;
        const previa = ultimo;
        chat.messages = chat.messages.slice(0, -1);
        if ((await askChat(previa.text, { month, module: 'asistente' })) === false) chat.messages = [...chat.messages, previa];
    }

    // Mini reproductor: solo escucha la música mientras se vea
    $effect(() => { if (chat.btnMini) return suscribirMusica(); });
    let cancion = $state(false);
    function abrirCancion() {
        if (musica.actual?.serial && !musica.spotify?.title) { location.hash = '#dispositivos?echo=' + encodeURIComponent(musica.actual.serial); return; }
        cancion = true;
    }

    // Botones según la respuesta (contrato `controles`): al tocarlos se envía su `text` como pregunta nueva
    const ICONO = { pausa: Pause, seguir: Play, siguiente: SkipForward, anterior: SkipBack, subir: Volume2, bajar: Volume1 };
    // orden fijo: anterior · pausa/seguir · siguiente (la pausa al centro), luego volumen y el resto
    const ORDEN = { anterior: 0, pausa: 1, seguir: 1, siguiente: 2, bajar: 3, subir: 4 };
    const controles = $derived(chat.btnControles && respuesta?.controles?.length
        ? respuesta.controles.filter(c => c?.text && c?.label).map((c, i) => [c, ORDEN[c.tipo] ?? 10 + i]).sort((a, b) => a[1] - b[1]).map(([c]) => c) : []);
    // la canción que Casita acaba de poner (contrato `cancion`): carátula que abre el reproductor con letras
    const tema = $derived(respuesta?.cancion?.title ? respuesta.cancion : null);
    function abrirTema() {
        // la carátula abre el reproductor completo; solo una Echo sin datos de Spotify lleva a su panel
        const serial = tema?.serial || musica.actual?.serial;
        if (serial && !musica.spotify?.title) location.hash = '#dispositivos?echo=' + encodeURIComponent(serial); else cancion = true;
    }
    const enviarControl = c => askChat(c.text, { month, module: 'asistente' });

    // El orbe es el micrófono: un toque empieza y otro termina; mantenerlo presionado graba mientras se mantenga.
    // Si el servidor no sabe transcribir, tocarlo abre el teclado (el iPhone dicta con el micrófono del teclado).
    const grabable = $derived(voz.transcribir && puedeGrabar());
    let grabacion = null, grabando = $state(false), iniciando = false, transcribiendo = false, nTrans = 0, ctlTrans = null, tPulso = 0, yPulso = 0, modoToque = false, teclado = $state(false);
    const hablando = $derived(grabando || chat.estado === 'escuchando');
    // buscando en internet: el orbe «piensa» aunque la respuesta ya haya llegado
    const investigando = $derived(!!chat.investigando && !hablando && chat.estado !== 'hablando');
    const estadoOrbe = $derived(investigando && chat.estado === 'reposo' ? 'pensando' : chat.estado);
    const pista = $derived(hablando ? 'Te escucho… toca para enviar' : (chat.busy || chat.estado === 'pensando' || chat.estado === 'hablando') ? 'Toca para detener' : investigando && !chat.busy ? 'Investigando… te aviso cuando esté' : ESTADOS[chat.estado] || (chat.messages.length ? '' : grabable ? 'Toca el orbe para hablar' : 'Toca el orbe para escribir'));
    function abrirTeclado() {
        // sin await antes del focus: el iPhone solo abre el teclado si el foco se pide dentro del mismo toque
        flushSync(() => { teclado = true; });
        area?.focus();
    }
    async function empezarGrabar() {
        if (grabacion || iniciando || chat.busy || transcribiendo) return;   // mientras se transcribe no se empieza otra grabación
        if (chat.leer) desbloquearVoz();
        iniciando = true; escuchando(true); grabando = true;
        // mientras hablas, la PC va cargando Whisper y el modelo del asistente: así no se pierde tiempo al soltar (si no hace falta, no hacen nada)
        post('/api/voz/preparar').catch(() => {});
        post('/api/assistant/warm').catch(() => {});
        const g = await grabar({
            onNivel: n => { voz.nivel = n; },
            onError: m => toast(m, true),
            onFin: transcribirAudio,
            onCancelado: () => { grabacion = null; grabando = false; modoToque = false; escuchando(false); }
        });
        iniciando = false;
        if (!g) { grabando = false; modoToque = false; escuchando(false); return; }
        grabacion = g;
        if (!grabando) { g.cancelar(); grabacion = null; modoToque = false; escuchando(false); }   // se soltó antes de que abriera el micrófono
    }
    async function transcribirAudio(blob) {
        grabacion = null; grabando = false;
        if (blob.size < 1500) { escuchando(false); toast('No te escuché. Toca el orbe y habla.', true); return; }
        chat.estado = 'pensando';
        const mio = ++nTrans, ctl = ctlTrans = new AbortController();
        let vencida = false;
        transcribiendo = true;
        const plazo = setTimeout(() => { vencida = true; ctl.abort(); }, 50000);
        try {
            const r = await fetch('/api/voz/transcribir', { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm', ...(session.signedIn && session.id ? { 'X-Casita-Profile': session.id } : {}) }, body: blob, signal: ctl.signal });
            const j = await r.json().catch(() => null);
            if (!r.ok) throw Object.assign(new Error(j?.error || 'No se pudo transcribir lo que dijiste.'), { reintentable: r.status >= 500 });
            if (mio !== nTrans) return;                       // se canceló o ya hay otra grabación: esta respuesta no cuenta
            const texto = String(j?.texto || '').trim();
            escuchando(false); if (chat.estado === 'pensando' && !chat.busy) chat.estado = 'reposo';
            if (!texto) { toast('No te entendí. Intenta de nuevo.', true); return; }
            question = texto; ask();
        } catch (e) {
            if (mio !== nTrans) return;                       // la transcripción vieja no pisa una grabación nueva
            escuchando(false); chat.estado = 'reposo';
            // sin conexión o la PC tardó: el audio sigue en el teléfono unos segundos para reintentar sin repetirlo
            const red = e instanceof TypeError, lento = vencida || e?.name === 'TimeoutError', reintento = red || lento || e.reintentable;
            const texto = lento ? 'La PC tardó en transcribir. Intenta de nuevo.' : red ? 'Sin conexión con Casita. ¿Estás conectado a Tailscale?' : e.message || 'No se pudo transcribir.';
            toast(texto, true, reintento ? { action: { label: 'Reintentar', run: () => { if (!grabando && !iniciando && !transcribiendo && !chat.busy) transcribirAudio(blob); } } } : {});
        } finally {
            clearTimeout(plazo);
            if (mio === nTrans) { transcribiendo = false; ctlTrans = null; }
        }
    }
    function pararGrabar() { grabando = false; modoToque = false; if (grabacion) grabacion.parar(); else escuchando(false); }
    function descartarGrabacion() { grabando = false; modoToque = false; grabacion?.cancelar(); grabacion = null; escuchando(false); }
    // ocupada (pensando, respondiendo o hablando): tocar el orbe cancela y calla
    const ocupada = () => chat.busy || chat.estado === 'pensando' || chat.estado === 'respondiendo' || chat.estado === 'hablando';
    function cancelarTodo() {
        if (transcribiendo) { nTrans++; transcribiendo = false; ctlTrans?.abort(); ctlTrans = null; }   // corta la transcripción en curso
        stop(); callar();
    }
    function pulsoBajo(e) {
        if (ocupada() && !grabando && !iniciando) { e.preventDefault(); cancelarTodo(); return; }
        if (!grabable) { e.preventDefault(); return; }   // el teclado se abre al soltar: es el momento en que el iPhone lo permite
        e.preventDefault();
        if (grabacion && modoToque) { pararGrabar(); return; }       // segundo toque: terminar
        e.currentTarget.setPointerCapture?.(e.pointerId);
        tPulso = Date.now(); yPulso = e.clientY; empezarGrabar();
    }
    function pulsoAlto(e) {
        if (chat.leer && e.type === 'pointerup') desbloquearVoz();   // iOS cuenta el gesto al soltar, no solo al apoyar
        if (!grabable) { if (e.type === 'pointerup') abrirTeclado(); return; }
        if (!grabando) return;
        if (e.type === 'pointerup' && Math.abs(e.clientY - yPulso) > 40) { descartarGrabacion(); return; }   // fue un deslizamiento, no un toque
        if (Date.now() - tPulso >= 450) pararGrabar();               // se mantuvo presionado: soltar termina
        else modoToque = true;                                        // un toque corto: sigue grabando hasta el próximo toque
    }
    // con teclado (Enter o espacio sobre el orbe) también alterna
    function teclaOrbe(e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (!grabable) { abrirTeclado(); return; }
        if (ocupada() && !grabando && !iniciando) { cancelarTodo(); return; }
        if (grabando) pararGrabar(); else { modoToque = true; tPulso = Date.now(); empezarGrabar(); }
    }

    // al salir de la pestaña, una grabación en curso se descarta y la transcripción pendiente se corta
    onDestroy(() => { try { descartarGrabacion(); } catch { /* ya estaba cerrada */ } nTrans++; ctlTrans?.abort(); });
    function bocina() { if (chat.estado === 'hablando') callar(); else setLeer(!chat.leer); }
    const hayBocina = $derived(chat.btnBocina && (lectura || voz.voz));
</script>

{#snippet compositor()}
    <form class="composer" onsubmit={ask}>
        <textarea bind:this={area} bind:value={question} use:autosize={question} rows="1" maxlength="800" placeholder="Pregúntale a Casita o anota un gasto…" aria-label="Pregunta para el asistente" disabled={chat.busy}></textarea>
        {#if chat.busy}<button type="button" class="send" aria-label="Detener respuesta" title="Detener" onclick={stop}><Square size={17} /></button>
        {:else}<button class="send" aria-label="Enviar pregunta" title="Enviar" disabled={!question.trim()}><Send size={19} /></button>{/if}
    </form>
{/snippet}

{#if !ready}
    <form class="panel setup" onsubmit={finishSetup}>
        <span class="assistant-mark"><Sparkles size={22} /></span>
        <div class="grow"><b>Configura a Casita</b><p class="muted small">Dime cómo quieres que te llame. Se guarda solo en tu perfil.</p></div>
        <label>Llámame<input bind:value={setupName} maxlength="32" placeholder="Tu nombre" /></label>
        <button class="btn primary">Guardar</button>
    </form>
{/if}

<div class="casita">
    <section class="panel chat azul-profundo" class:completa={ready} class:ancho>
        <div class="barra">
            <button type="button" class="redondo menu-lat" onclick={abrirMenu} aria-label="Abrir menú" title="Menú"><Menu size={20} /></button>
            <span class="grow"></span>
            {#if hayBocina}
                <button type="button" class="redondo" class:on={chat.leer || chat.estado === 'hablando'} aria-pressed={chat.leer} onclick={bocina}
                    aria-label={chat.estado === 'hablando' ? 'Silenciar' : 'Leer en voz alta'} title={chat.estado === 'hablando' ? 'Silenciar' : 'Leer respuestas en voz alta'}>
                    {#if chat.estado === 'hablando'}<VolumeX size={20} />{:else}<Volume2 size={20} />{/if}
                </button>
            {/if}
            <button type="button" class="redondo" onclick={() => hoja = 'ajustes'} aria-label="Ajustes de Casita" title="Ajustes"><Settings size={20} /></button>
        </div>

        <div class="cab">
            <div class="orbe-caja" class:escucha={hablando} style:--n={voz.nivel} role="button" tabindex="0" aria-pressed={hablando}
                aria-label={ocupada() ? 'Toca para detener' : 'Toca para hablar'} onpointerdown={pulsoBajo} onpointerup={pulsoAlto} onpointercancel={pulsoAlto} onkeydown={teclaOrbe} oncontextmenu={(e) => e.preventDefault()}>
                <Orbe estado={estadoOrbe} nivel={voz.nivel} pausado={!!hoja} />
            </div>
            <small class="estado" role="status">{pista}</small>
        </div>

        <div class="conv" bind:this={conv}>
        <div class="foco" aria-live="polite">
            {#if !chat.messages.length}
                <div class="welcome">
                    <h2>Hola{nombre ? ', ' + nombre : ''}. Soy Casita, ¿en qué te ayudo?</h2>
                    {#if ancho}
                        <div class="sugerencias" role="group" aria-label="Sugerencias">
                            {#each SUGERENCIAS as s (s)}<button type="button" class="btn ghost" disabled={chat.busy} onclick={() => askChat(s, { month, module: 'asistente' })}>{s}</button>{/each}
                        </div>
                    {/if}
                </div>
            {:else}
                <div class="texto" class:oculta>
                    {#if ultimaPregunta}<p class="ultima-pregunta">{ultimaPregunta.text}</p>{/if}
                    {#if huerfana}
                        <div class="subtitulo"><p class="sin-respuesta">No me llegó la respuesta a esto.</p>
                            <button type="button" class="btn ghost repetir" onclick={repetir}>Volver a preguntar</button></div>
                    {/if}
                    {#if mostrada}
                        {#key mostrada}
                            <div class="subtitulo" class:esperando={!respuesta} inert={!respuesta} in:fade={{ duration: 180 }}>
                                <ChatMensaje message={mostrada} enfoque recortar={!ancho} {ancho} />
                                {#if mostrada.plan}<button type="button" class="btn primary ver-plan" onclick={() => chat.plan = mostrada.plan}><ClipboardList size={20} />Ver plan</button>{/if}
                            </div>
                        {/key}
                    {/if}
                    {#if cuenta && !oculta}{#key reloj + '|' + (respuesta?.id ?? '')}<i class="cuenta" style:--espera="{ESPERA_MS}ms" aria-hidden="true"></i>{/key}{/if}
                </div>
                {#if oculta}<button type="button" class="reaparecer" onclick={reaparecer} aria-label="Mostrar la última respuesta"></button>{/if}
            {/if}
            {#if tema && chat.btnMini}
                <button type="button" class="portada" onclick={abrirTema} aria-label="Abrir el reproductor con letras: {tema.title}">
                    <span class="arte">{#if tema.image}<img src={tema.image} alt="" />{:else}<Music size={24} />{/if}</span>
                    <span class="datos"><b>{tema.title}</b><small>{[tema.artist, tema.device].filter(Boolean).join(' · ')}</small></span>
                    <ChevronRight size={20} />
                </button>
            {/if}
            {#if controles.length}
                <div class="controles" role="group" aria-label="Acciones rápidas">
                    {#each controles as c, i (c.tipo + c.label + i)}
                        {@const Icono = ICONO[c.tipo]}
                        {#if Icono}
                            <button type="button" class="ctrl" disabled={chat.busy} aria-label={c.label} title={c.label} onclick={() => enviarControl(c)}><Icono size={22} /></button>
                        {:else}
                            <button type="button" class="ctrl chip" disabled={chat.busy} title={c.label} onclick={() => enviarControl(c)}>{c.label}</button>
                        {/if}
                    {/each}
                </div>
            {/if}
        </div>

        <!-- opciones de la respuesta («¿Cuál pongo?»): fuera de la zona que se desplaza, para que siempre se vean y se puedan tocar -->
        {#if hayOpciones}<div class="opciones"><ChatMensaje message={respuesta} enfoque soloOpciones {ancho} /></div>{/if}

        {#if chat.btnMini && !tema}<div class="mini-caja"><MiniReproductor onabrir={abrirCancion} /></div>{/if}
        </div>

        <div class="dock">
            {#if teclado}{@render compositor()}{/if}
            {#if chat.btnHistorial || chat.btnTeclado || chat.btnMicro || completaDisponible}
                <div class="mic-fila">
                    {#if chat.btnHistorial}<button type="button" class="lateral" onclick={() => hoja = 'historial'} disabled={!chat.messages.length} aria-label="Historial" title="Historial"><MessagesSquare size={22} /></button>{/if}
                    {#if completaDisponible}
                        <button type="button" class="lateral" class:pastilla={hayMas} onclick={() => hoja = 'completa'} aria-label="Ver respuesta completa" title="Ver respuesta completa">
                            <Maximize2 size={20} />{#if hayMas}<span>Respuesta completa</span>{/if}{#if respuesta.caveat}<i class="punto" aria-hidden="true"></i>{/if}
                        </button>
                    {/if}
                    {#if chat.btnMicro}
                        <button type="button" class="mic" class:grabando={hablando} aria-pressed={hablando} aria-label="Toca para hablar" disabled={chat.busy && !grabando}
                            onpointerdown={pulsoBajo} onpointerup={pulsoAlto} onpointercancel={pulsoAlto} oncontextmenu={(e) => e.preventDefault()}>
                            {#if hablando}<Square size={26} />{:else}<Mic size={32} />{/if}
                        </button>
                    {/if}
                    {#if chat.btnTeclado}<button type="button" class="lateral" class:on={teclado} onclick={() => teclado ? teclado = false : abrirTeclado()} aria-pressed={teclado} aria-label="Escribir con el teclado" title="Escribir"><Keyboard size={22} /></button>{/if}
                </div>
            {/if}
        </div>
    </section>
</div>

{#if hoja}
    <!-- con la hoja del plan encima, Escape y el fondo cierran solo esa -->
    <Hoja titulo={TITULOS[hoja]} onclose={() => { if (!chat.plan) hoja = null; }} abajo={hoja === 'historial'}>
        {#if hoja === 'ajustes'}<AjustesCasita />
        {:else if hoja === 'completa' && respuesta}{#if respuesta.caveat}<p class="nota" role="note"><Lock size={14} />{respuesta.caveat}</p>{/if}<ChatMensaje message={respuesta} />
        {:else if chat.messages.length}{#each chat.messages as message (message)}<ChatMensaje {message} />{/each}
        {:else}<p class="muted">Todavía no hay conversación.</p>{/if}
    </Hoja>
{/if}

{#if cancion}
    {#await cargar(() => import('../components/PantallaCancion.svelte'), 'el reproductor', () => cancion = false)}
    {:then module}
        <module.default onclose={() => cancion = false} />
    {:catch}
    {/await}
{/if}

<style>
    .casita { display:grid; grid-template-columns:minmax(0,720px); justify-content:center; align-items:start; }
    .assistant-mark { width:44px; height:44px; border-radius:14px; display:grid; place-items:center; background:var(--brand-grad); color:var(--brand-ink); flex:none; }
    .chat { position:relative; padding:0; overflow:hidden; min-height:calc(100dvh - 140px); display:flex; flex-direction:column; touch-action:none; }
    .chat :global(textarea) { touch-action:auto; }

    /* arriba, dentro del recuadro: ☰ a la izquierda; bocina y ⚙ a la derecha */
    .barra { position:absolute; z-index:4; top:12px; left:12px; right:12px; display:flex; align-items:center; gap:8px; pointer-events:none; }
    .barra > * { pointer-events:auto; } .barra .grow { pointer-events:none; }
    .redondo { width:44px; height:44px; border-radius:50%; border:1px solid var(--line-2); background:rgb(255 255 255 / .06); color:var(--ink-2); display:grid; place-items:center; cursor:pointer; flex:none; backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px); }
    .redondo.on { color:#fff; border-color:rgb(80 150 255 / .7); background:rgb(59 123 255 / .28); }
    @media (hover: hover) { .redondo:hover { color:var(--ink); background:rgb(255 255 255 / .12); } }
    .menu-lat { display:none; }

    /* el orbe es el micrófono: crece al escuchar y reacciona a la voz */
    .cab { display:flex; flex-direction:column; align-items:center; gap:4px; padding:60px 14px 0; position:relative; z-index:2; }
    .orbe-caja { width:min(88vw,440px); height:min(88vw,440px); flex:none; cursor:pointer; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; border-radius:50%;
        transform:scale(calc(1 + var(--n, 0) * 0.08)); transition:transform .5s cubic-bezier(.4,0,.2,1), filter .3s; outline-offset:4px; }
    .orbe-caja.escucha { transform:scale(calc(1.1 + var(--n, 0) * 0.1)); transition-duration:.12s; }
        .estado { color:var(--accent-ink); font-size:13.5px; min-height:1.3em; margin-top:-14px; text-align:center; }
    @media (prefers-reduced-motion: reduce) { .orbe-caja { transition:none; } .mic.grabando::after { animation:none; } }

    /* con una tarjeta alta (gastos) la respuesta se desplaza; el margen automático la deja abajo sin cortarla por arriba */
    .foco { position:relative; flex:1; min-height:0; overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y; display:flex; flex-direction:column; align-items:center; justify-content:flex-start; gap:12px; padding:6px 20px 10px; text-align:center; }
    .foco > :global(:first-child) { margin-top:auto; }
    .texto { display:flex; flex-direction:column; align-items:center; gap:6px; width:100%; min-width:0; max-width:100%; transition:opacity .9s ease; }
    .texto.oculta { opacity:0; pointer-events:none; }
    .sin-respuesta { margin:0; font-size:16px; color:var(--ink-2); }
    .repetir { min-height:44px; margin-top:8px; }
    .reaparecer { position:absolute; inset:0; z-index:1; background:none; border:0; padding:0; cursor:pointer; }
    /* rayita que marca cuánto falta para que la respuesta se vaya */
    .cuenta { display:block; width:48px; height:3px; margin-top:8px; border-radius:2px; background:rgb(255 255 255 / .12); overflow:hidden; position:relative; }
    .cuenta::after { content:''; position:absolute; inset:0; background:var(--accent, #6fa8ff); transform-origin:left; animation:cuenta var(--espera) linear forwards; }
    @keyframes cuenta { from { transform:scaleX(1); } to { transform:scaleX(0); } }
    @media (prefers-reduced-motion: reduce) { .texto { transition:none; } .cuenta::after { animation:none; } }
    .welcome { text-align:center; max-width:620px; margin:0 auto; padding:0; display:flex; align-items:center; flex-direction:column; gap:9px; }
    .welcome h2 { margin:6px 0 0; font-size:24px; line-height:1.25; letter-spacing:-.02em; }
    .ultima-pregunta { margin:0 0 4px; max-width:min(100%,520px); font:inherit; font-size:13.5px; line-height:1.3; color:var(--ink-3); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .subtitulo { display:grid; grid-template-columns:minmax(0,1fr); justify-items:center; gap:2px; max-width:min(100%,560px); width:100%; min-width:0; }
    .subtitulo :global(.body) { font:inherit; font-size:17.5px; font-weight:400; line-height:1.45; color:rgb(255 255 255 / .88); max-width:34ch; margin-inline:auto; }
    .foco :global(.answer) { max-width:560px; width:100%; font-size:16px; }
    .ver-plan { width:min(100%,320px); min-height:54px; margin-top:6px; font-size:17px; display:inline-flex; align-items:center; justify-content:center; gap:9px; }
    .nota { margin:0; display:flex; gap:8px; align-items:flex-start; padding:10px 12px; border-radius:12px; background:color-mix(in srgb,var(--warn) 10%,var(--surface)); font-size:13px; line-height:1.45; color:var(--warn-ink); } .nota :global(svg) { flex:none; margin-top:2px; }

    .controles { position:relative; z-index:2; display:flex; flex-wrap:wrap; justify-content:center; gap:10px; }
    /* carátula de lo que acaba de sonar: encima del botón invisible que trae de vuelta la respuesta */
    .portada { touch-action:manipulation; -webkit-tap-highlight-color:transparent; position:relative; z-index:2; display:flex; align-items:center; gap:12px; width:min(100%,360px); min-height:64px; padding:8px 12px 8px 8px; border-radius:18px; border:1px solid var(--line-2);
        background:rgb(255 255 255 / .06); color:var(--ink); font:inherit; text-align:left; cursor:pointer; backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px); }
    .portada .arte { width:52px; height:52px; border-radius:12px; overflow:hidden; flex:none; display:grid; place-items:center; background:var(--surface-3); color:var(--ink-3); }
    .portada img { width:100%; height:100%; object-fit:cover; display:block; }
    .portada .datos { flex:1; min-width:0; display:grid; line-height:1.3; }
    .portada b, .portada small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .portada b { font-size:15px; font-weight:600; } .portada small { font-size:12.5px; color:var(--ink-3); }
    .portada :global(svg:last-child) { color:var(--ink-3); flex:none; }
    .ctrl { width:48px; height:48px; border-radius:50%; border:1px solid var(--line-2); background:rgb(255 255 255 / .07); color:var(--ink); display:grid; place-items:center; cursor:pointer; font:inherit; }
    .ctrl.chip { width:auto; min-width:48px; padding:0 16px; border-radius:999px; font-size:14px; }
    .ctrl:disabled { opacity:.4; cursor:default; }
    @media (hover: hover) { .ctrl:hover:not(:disabled) { background:rgb(59 123 255 / .25); border-color:rgb(80 150 255 / .6); } }

    .subtitulo.esperando { opacity:.4; transition:opacity .2s; }
    .opciones { position:relative; z-index:2; padding:0 14px 8px; max-height:34dvh; overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y; }
    .opciones :global(.choices) { justify-content:center; margin-top:0; }
    .mini-caja { padding:0 14px 8px; }
    .mini-caja:empty { display:none; }

    .dock { padding:4px 14px 14px; display:grid; gap:8px; }
    .mic-fila { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:12px 26px; }
    .lateral { position:relative; width:54px; height:54px; border-radius:50%; border:1px solid var(--line-2); background:rgb(255 255 255 / .05); color:var(--ink-2); display:grid; place-items:center; cursor:pointer; }
.punto { position:absolute; top:7px; right:7px; width:9px; height:9px; border-radius:50%; background:var(--warn); box-shadow:0 0 0 2px var(--surface); }
    .lateral.pastilla { width:auto; border-radius:27px; padding:0 20px; display:flex; align-items:center; gap:8px; font:inherit; font-size:15px; color:var(--ink); }
    .lateral.on { color:#fff; background:rgb(59 123 255 / .3); } .lateral:disabled { opacity:.35; cursor:default; }
    .mic { width:72px; height:72px; border-radius:50%; border:0; display:grid; place-items:center; cursor:pointer; color:#fff; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none;
        background:linear-gradient(135deg,#2f6bff,#22c7ff); box-shadow:0 0 28px rgb(47 107 255 / .6); position:relative; transition:transform .15s; }
    .mic.grabando { transform:scale(1.08); } .mic.grabando::after { content:''; position:absolute; inset:-7px; border-radius:50%; border:2px solid rgb(70 200 255 / .8); animation:anillo 1.1s ease-out infinite; }
    .mic:disabled { opacity:.45; cursor:default; }
    @keyframes anillo { from { transform:scale(.9); opacity:1; } to { transform:scale(1.35); opacity:0; } }

    .composer { padding:8px; border-radius:24px; border:1px solid var(--line-2); display:flex; gap:9px; align-items:flex-end; background:rgb(255 255 255 / .06); backdrop-filter:blur(18px); -webkit-backdrop-filter:blur(18px); box-shadow:0 10px 30px -12px rgb(0 0 0 / .6), inset 0 0 0 1px rgb(255 255 255 / .03); }
    .composer textarea { background:transparent; border-color:transparent; resize:none; min-height:44px; line-height:1.4; font-size:16px; }
    .send { width:44px; height:44px; border-radius:13px; display:grid; place-items:center; cursor:pointer; flex:none; border:0; background:var(--brand-grad); color:var(--brand-ink); }
    .send:disabled { opacity:.4; cursor:default; }

    .setup { flex-direction:row; align-items:flex-end; flex-wrap:wrap; gap:12px; margin-bottom:var(--gap); }
    .setup .grow { min-width:220px; } .setup p { margin:2px 0 0; }
    .setup label { display:flex; flex-direction:column; gap:5px; color:var(--ink-3); font-size:12px; } .setup input { width:170px; }


    /* Pantalla ancha: el recuadro azul ocupa todo el área de contenido, en dos columnas (45 % el escenario · 55 % la conversación).
       Solo se mueve la acomodación: fondo, colores, halo y dibujo del orbe son los de siempre. */
    .conv { display:contents; }
    .sugerencias { display:flex; flex-wrap:wrap; gap:10px; margin-top:10px; }
    @media (width >= 1100px) {
        .casita { grid-template-columns:minmax(0,1fr); }
        .chat { height:calc(100dvh - 140px); min-height:560px; display:grid; grid-template-columns:minmax(0,45fr) minmax(0,55fr); grid-template-rows:minmax(0,1fr) auto; }
        .barra { left:auto; right:22px; top:18px; width:auto; }
        /* el orbe, centrado en todo el alto libre; los botones, abajo */
        .cab { grid-column:1; grid-row:1; align-self:center; justify-self:center; padding:72px 24px 8px; }
        .dock { grid-column:1; grid-row:2; align-self:end; padding:8px 24px 28px; gap:14px; }
        .orbe-caja { width:min(540px,34vw,calc(100dvh - 380px)); height:min(540px,34vw,calc(100dvh - 380px)); }
        .estado { margin-top:-6px; font-size:15px; }
        .mic-fila { gap:12px 22px; }
        .conv { display:flex; flex-direction:column; gap:16px; grid-column:2; grid-row:1 / span 2; min-width:0; min-height:0; overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y;
            padding:78px 34px 30px; border-left:1px solid var(--line); }
        .foco { flex:none; overflow:visible; touch-action:auto; align-items:stretch; text-align:left; padding:0; gap:16px; }
        .foco > :global(:first-child) { margin-top:0; }
        .texto { align-items:stretch; gap:14px; }
        .welcome { align-items:flex-start; text-align:left; max-width:none; margin:0; }
        .welcome h2 { font-size:24px; font-weight:500; line-height:1.35; margin:0; }
        /* lo que dijo la persona: burbuja a la derecha */
        .ultima-pregunta { align-self:flex-end; max-width:80%; margin:0; padding:10px 14px; border-radius:14px 14px 4px 14px; background:var(--surface-3); color:var(--ink); font-size:14.5px; line-height:1.4; white-space:normal; overflow:visible; text-overflow:clip; overflow-wrap:anywhere; }
        /* la respuesta de Casita, en texto grande */
        .subtitulo { justify-items:stretch; max-width:none; gap:14px; }
        .subtitulo :global(.body) { font-size:24px; font-weight:500; line-height:1.35; color:var(--ink); max-width:none; margin:0; }
        .foco :global(.answer) { max-width:none; font-size:inherit; }
        .ver-plan { width:auto; align-self:flex-start; padding-inline:22px; }
        .portada { width:min(100%,420px); align-self:flex-start; }
        .controles { justify-content:flex-start; }
        .opciones { max-height:none; overflow:visible; padding:0; touch-action:auto; }
        .opciones :global(.choices) { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); justify-content:stretch; }
        .opciones :global(.choices .btn) { width:100%; }
        .mini-caja { padding:0; }
    }

    @media(width < 820px) {
        .menu-lat { display:grid; }
        /* el recuadro ocupa la pantalla desde arriba (con la zona segura del iPhone) hasta la barra de abajo */
        .chat.completa { position:fixed; inset:0 0 calc(var(--bottom-bar) + env(safe-area-inset-bottom)) 0; z-index:50; min-height:0; border-radius:0; border:0; }
        .chat:not(.completa) { min-height:0; }
        .barra { top:calc(10px + env(safe-area-inset-top)); left:max(12px,env(safe-area-inset-left)); right:max(12px,env(safe-area-inset-right)); }
        .cab { padding-top:calc(54px + env(safe-area-inset-top)); }
        .orbe-caja { width:min(90vw,380px,46dvh); height:min(90vw,380px,46dvh); }
        .welcome h2 { font-size:21px; }
        .setup { flex-direction:column; align-items:stretch; } .setup input { width:100%; }
        .dock { padding-bottom:max(12px,env(safe-area-inset-bottom) - 20px); }
    }
    /* iPhone de 390 px o menos: «Respuesta completa» queda como ícono para que la fila no se parta */
    @media(width < 400px) {
        .mic-fila { gap:12px 16px; }
        .lateral.pastilla { width:54px; padding:0; display:grid; }
        .lateral.pastilla span { display:none; }
    }
</style>
