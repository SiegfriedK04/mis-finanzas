<script>
    // Un mensaje del asistente: pregunta, respuesta con su ruta, evidencia, recomendaciones y acción por confirmar.
    import { money } from '../lib/fmt.js';
    import { blocks, breve } from '../lib/formato.js';
    import { onDestroy } from 'svelte';
    import { cargar } from '../lib/cargar.js';
    import { musica } from '../lib/musica.svelte.js';
    import { chat, execute, cancel, descartar, catalog, ask, opinar, elegirIntencion, ROUTE_LABELS, ESCRITURA_MS } from '../lib/chat.svelte.js';
    import { Bot, Music, ChevronRight, Database, Lightbulb, Lock, Cloud, Globe, X, ThumbsUp, ThumbsDown, Search, ShieldCheck, ClipboardList } from '@lucide/svelte';
    // enfoque: la respuesta como subtítulo (sin cabecera, datos ni opinión); `recortar` limita el texto a unas líneas
    // soloOpciones: en Enfoque, dibuja únicamente los botones de `choices` (fuera de la zona que se desplaza)
    // ancho: pantalla ancha (computadora): respuesta completa y tarjetas en cuadrícula, sin barras internas
    let { message, compact = false, enfoque = false, recortar = false, soloOpciones = false, ancho = false } = $props();
    // La respuesta recién llegada se «escribe» en ~1,5 s sin importar el largo; el historial cargado sale completo.
    let avance = $state(1), raf = 0;
    function arrancarEscritura() {
        if (message.role !== 'assistant' || !message.escribe || Date.now() - message.escribe >= ESCRITURA_MS - 100 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const t0 = message.escribe;
        avance = Math.min(1, (Date.now() - t0) / ESCRITURA_MS);
        const paso = () => { avance = Math.min(1, (Date.now() - t0) / ESCRITURA_MS); if (avance < 1) raf = requestAnimationFrame(paso); };
        raf = requestAnimationFrame(paso);
    }
    arrancarEscritura();
    // Carátula de la canción que Casita puso: abre el reproductor en pantalla completa, igual que en Música.
    let verCancion = $state(false);
    const tema = $derived(!enfoque && message.cancion?.title ? message.cancion : null);
    function abrirTema() {
        if (musica.actual?.serial && !musica.spotify?.title) { location.hash = '#dispositivos?echo=' + encodeURIComponent(musica.actual.serial); return; }
        verCancion = true;
    }
    onDestroy(() => cancelAnimationFrame(raf));
    // En Enfoque, si hay resumen corto (resumenVoz) ese es el subtítulo; la respuesta larga se ve en la hoja
    // Bajo el orbe va texto corto (2 frases como máximo); lo demás se ve con «Respuesta completa»
    const visible = $derived(enfoque && !ancho && message.resumenVoz ? message.resumenVoz
        : enfoque && recortar && message.role === 'assistant' ? breve(message.answer).texto : message.answer);
    const escrito = $derived(avance >= 1 ? visible : String(visible ?? '').slice(0, Math.ceil(String(visible ?? '').length * avance)));
    const total = items => Math.round(items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100) / 100;
    const remove = index => { message.action.items.splice(index, 1); };
    // los botones solo sirven en la última respuesta: después de elegir, desaparecen
    const isLast = $derived(chat.messages.at(-1) === message);
    // Un botón con href lleva a una sección de la app («Abrir Agenda»); los demás mandan su texto al chat.
    function choose(choice) {
        if (choice.href) { location.hash = choice.href; return; }
        message.chosen = choice.label;
        // «¿Quisiste decir…?»: además de preguntar, se guarda la frase original con la intención elegida
        if (message.quisiste && choice.intent) {
            const i = chat.messages.indexOf(message);
            const original = chat.messages.slice(0, i).reverse().find(m => m.role === 'user')?.text;
            elegirIntencion(original, choice.intent);
        }
        ask(choice.text, { month: message.month });
    }
    // Opinión: 👍 se guarda al instante; 👎 abre «¿Qué esperabas?» (opcional)
    // El comentario de 👎 se guarda también al salir del campo o al cerrarlo, no solo con «Enviar»
    let preguntando = $state(false), esperaba = $state(''), gracias = $state(''), guardadoTxt = $state(''), guardando = false;
    $effect(() => { if (message.esperaba && !guardadoTxt) { guardadoTxt = message.esperaba; esperaba = message.esperaba; } });
    const puedeOpinar = $derived(!compact && !!(message.id ?? message.messageId) && !message.guia);
    async function bien() { if (await opinar(message, 'bien')) { preguntando = false; gracias = '¡Gracias!'; } }
    async function guardarComentario() {
        const texto = esperaba.trim();
        if (!texto || texto === guardadoTxt || guardando) return;
        guardando = true;
        const ok = await opinar(message, 'mal', texto);
        guardando = false;
        if (ok) { guardadoTxt = texto; gracias = 'Comentario guardado ✓'; }
    }
    // 👎 se guarda al tocarlo; el comentario es un añadido que reemplaza esa misma opinión
    async function mal() {
        if (preguntando) { await guardarComentario(); preguntando = false; return; }
        preguntando = true;
        if (message.feedback !== 'mal' && await opinar(message, 'mal')) gracias = 'Gracias, así aprendo.';
    }
    async function enviarMal() { await guardarComentario(); preguntando = false; }
    async function ahoraNo() { await guardarComentario(); preguntando = false; }
    // si la hoja se cierra con el comentario a medias, no se pierde
    onDestroy(() => { const t = esperaba.trim(); if (preguntando && t && t !== guardadoTxt && !guardando) opinar(message, 'mal', t); });
    // Guía y plan
    const guia = $derived(message.guia);
    const plan = $derived(message.plan);
    const ficha = $derived(message.ficha);
    const TITULO_FICHA = { viaje: 'Voy a buscar en internet · viaje', compra: 'Voy a buscar en internet · compra', recomendacion: 'Voy a buscar en internet · recomendación' };
    // los botones de la ficha vienen en `choices`; si faltaran, se arman con el id
    const botonesFicha = $derived(message.choices?.length ? message.choices : ficha?.estado === 'borrador' && ficha.id
        ? [{ label: 'Buscar', text: `buscar ficha ${ficha.id}`, primary: true }, { label: 'Cambiar', text: `cambiar ficha ${ficha.id}` }] : []);
    const verPlan = () => { chat.plan = plan; };
    const mes = n => ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][Number(n) - 1] || n;
    // «Campo · valor» → ficha en cuadrícula; «Investigar» va aparte, con comas y espacios normales
    const datosFicha = $derived((ficha?.lineas ?? []).map(l => { const i = String(l).indexOf(' · '); return i < 0 ? { k: '', v: String(l) } : { k: String(l).slice(0, i), v: String(l).slice(i + 3) }; }));
    const esInvestigar = d => /^investigar/i.test(d.k);
    const lista = v => { const t = String(v).split(/\s*,\s*/).filter(Boolean).join(', '); return t.charAt(0).toUpperCase() + t.slice(1); };
    const buscando = $derived(message.investigacion?.estado === 'buscando' && !!chat.investigando);
</script>

{#if message.role === 'user'}<article class="bubble user">{message.text}</article>
{:else if message.role === 'error'}<article class="bubble error"><b>No se pudo responder</b><span>{message.text}</span></article>
{:else if message.role === 'stopped'}<article class="bubble stopped">{message.text}</article>
{:else if soloOpciones}
    {#if message.choices?.length && !message.chosen && isLast && !message.guia && !message.ficha}
        <div class="choices opciones-enfoque" role="group" aria-label="Opciones">{#each message.choices as c (c.label)}<button type="button" class="btn {c.primary ? 'primary' : 'ghost'}" disabled={chat.busy} onclick={() => choose(c)}>{c.label}</button>{/each}</div>
    {/if}
{:else}
    <article class="answer" class:compact class:enfoque class:ancho>
        {#if !enfoque}<header>
            <span class="mark"><Bot size={compact ? 14 : 17} /></span>
            <div class="grow"><b>Casita</b><small class="muted">{message.provider || message.model || ''}{message.month ? ` · ${message.month}` : ''}</small></div>
            {#if message.route && (chat.detalles || message.route === 'cli')}
                {@const cloud = message.route === 'cli'}
                <span class="route {message.route}" title={cloud ? 'Esta respuesta usó tu suscripción: la pregunta y los datos de la app salieron a Anthropic u OpenAI' : 'Ruta usada para esta respuesta'}>
                    {#if cloud}<Cloud size={12} />{:else if message.route === 'fast'}<Globe size={12} />{:else}<Lock size={12} />{/if}
                    {message.routeLabel || (cloud ? 'Nube · Claude/Codex' : ROUTE_LABELS[message.route])}
                </span>
            {/if}
        </header>{/if}
        {#snippet text(parts)}{#each parts as part}{#if part.href}<a href={part.href} target="_blank" rel="noopener noreferrer" class="source">{part.text}</a>{:else if part.bold}<b>{part.text}</b>{:else}{part.text}{/if}{/each}{/snippet}
        <div class="body" class:recortar>
            {#each blocks(escrito) as block}
                {#if block.type === 'list'}
                    <svelte:element this={block.ordered ? 'ol' : 'ul'} class="points" class:ordered={block.ordered}>{#each block.items as item}<li>{@render text(item)}</li>{/each}</svelte:element>
                {:else if block.type === 'heading'}<h4>{@render text(block.parts)}</h4>
                {:else if block.type === 'summary'}<p class="summary"><b>Resumen</b>{@render text(block.parts)}</p>
                {:else}<p>{@render text(block.parts)}</p>{/if}
            {/each}
        </div>
        {#if tema}
            <button type="button" class="portada" onclick={abrirTema} aria-label="Abrir el reproductor: {tema.title}">
                <span class="arte">{#if tema.image}<img src={tema.image} alt="" />{:else}<Music size={22} />{/if}</span>
                <span class="datos"><b>{tema.title}</b><small>{[tema.artist, tema.device].filter(Boolean).join(' · ')}</small></span>
                <ChevronRight size={18} />
            </button>
        {/if}
        {#if chat.detalles && !enfoque && message.evidence?.length}<div class="list"><span class="eyebrow">Datos utilizados</span><ul>{#each message.evidence as item}<li><Database size={14} />{item}</li>{/each}</ul></div>{/if}
        {#if !enfoque && message.recommendations?.length}<div class="list"><span class="eyebrow">Recomendaciones</span><ul>{#each message.recommendations as item}<li><Lightbulb size={14} />{item}</li>{/each}</ul></div>{/if}
        {#if guia}
            <section class="guia" aria-label="Plan en preparación">
                <div class="guia-top"><b>{guia.titulo}</b><small class="muted">Paso {guia.paso} de {guia.total}</small></div>
                <div class="barra" role="progressbar" aria-valuemin="0" aria-valuemax={guia.total} aria-valuenow={guia.paso}><i style="width:{Math.min(100, Math.round(guia.paso / Math.max(1, guia.total) * 100))}%"></i></div>
                {#if guia.resumen?.length}<div class="chips">{#each guia.resumen as r}<span class="chip"><small>{r.campo}</small>{r.valor}</span>{/each}</div>{/if}
                <p class="pregunta">{guia.pregunta}</p>
                {#if isLast && !message.chosen}
                    <div class="choices">
                        {#each guia.opciones ?? message.choices ?? [] as o (o.label)}<button class="btn ghost" disabled={chat.busy} onclick={() => choose(o)}>{o.label}</button>{/each}
                    </div>
                    {#if guia.puedeCancelar}<button class="btn ghost cancelar-plan" disabled={chat.busy} onclick={() => { message.chosen = 'Cancelar plan'; ask('cancela el plan', { month: message.month }); }}><X size={14} />Cancelar plan</button>{/if}
                {:else if message.chosen}<small class="muted chosen">Elegiste: {message.chosen}</small>{/if}
            </section>
        {/if}
        {#if ficha}
            <section class="ficha" class:ancho aria-label="Ficha de búsqueda">
                <header class="ficha-top"><Search size={15} /><b>{TITULO_FICHA[ficha.tipo] || 'Voy a buscar en internet'}</b></header>
                {#if ficha.lineas?.length && ancho}
                    <dl class="datos-ficha">{#each datosFicha.filter(d => !esInvestigar(d)) as d}<div><dt>{d.k}</dt><dd>{d.v}</dd></div>{/each}</dl>
                    {#each datosFicha.filter(esInvestigar) as d}<div class="investigar"><dt>Voy a investigar</dt><dd>{lista(d.v)}</dd></div>{/each}
                {:else if ficha.lineas?.length}<ul class="lineas">{#each ficha.lineas as l}<li>{l}</li>{/each}</ul>{/if}
                <p class="privada"><ShieldCheck size={13} />No envío nombres, finanzas ni datos de la casa</p>
                {#if botonesFicha.length && isLast && !message.chosen}
                    <div class="choices">{#each botonesFicha as c (c.label)}<button class="btn {c.primary ? 'primary' : 'ghost'}" disabled={chat.busy} onclick={() => choose(c)}>{c.label}</button>{/each}</div>
                {:else if message.chosen}<small class="muted chosen">Elegiste: {message.chosen}</small>{/if}
            </section>
        {/if}
        {#if buscando && !enfoque}<p class="investigando" role="status">Investigando… te aviso cuando esté</p>{/if}
        {#if plan && !enfoque}
            <section class="plan" aria-label="Plan: {plan.titulo}">
                <header class="plan-top"><b>{plan.titulo}</b>{#if plan.fechas}<small class="muted">{plan.fechas.mes ? mes(plan.fechas.mes) : ''}{plan.fechas.dias ? ` · ${plan.fechas.dias} días` : ''}</small>{/if}</header>
                {#if plan.costos?.total != null}<div class="total"><span>Total</span><b>{money(plan.costos.total)}</b></div>{/if}
                <button type="button" class="btn primary ver-plan" onclick={verPlan}><ClipboardList size={16} />Ver plan</button>
            </section>
        {/if}
        {#if message.choices?.length && !message.chosen && isLast && !guia && !ficha && !enfoque}
            <div class="choices">{#each message.choices as c (c.label)}<button class="btn {c.primary ? 'primary' : 'ghost'}" disabled={chat.busy} onclick={() => choose(c)}>{c.label}</button>{/each}</div>
        {:else if message.chosen && !ficha}<small class="muted chosen">Elegiste: {message.chosen}</small>{/if}
        {#if message.action?.type === 'create_expenses' && !message.executed && message.discarded}
            <small class="muted chosen">Descartado: no se guardó nada.</small>
        {:else if message.action?.type === 'create_expenses' && !message.executed}
            <div class="draft">
                {#each message.action.items as item, index}
                    <div class="row-edit">
                        <input class="vendor" bind:value={item.vendor} maxlength="120" aria-label="Descripción" />
                        <label class="amount"><span>$</span><input type="number" inputmode="decimal" step="0.01" min="0" bind:value={item.amount} aria-label="Monto" /></label>
                        <select bind:value={item.category_id} aria-label="Categoría">
                            {#if !catalog.categories.length}<option value={item.category_id}>Categoría</option>{/if}
                            {#each catalog.categories as category}<option value={category.id}>{category.name}</option>{/each}
                        </select>
                        <input type="date" bind:value={item.date} aria-label="Fecha" />
                        {#if message.action.items.length > 1}<button class="icon" onclick={() => remove(index)} aria-label="Quitar este gasto" title="Quitar"><X size={15} /></button>{/if}
                    </div>
                {/each}
                <div class="draft-foot">
                    <small class="muted">{message.action.items.length} {message.action.items.length === 1 ? 'gasto' : 'gastos'} · {money(total(message.action.items))}{message.action.person ? ` · a nombre de ${message.action.person}` : ''}</small>
                    <!-- los dos del mismo ancho, juntos; el principal se distingue solo por el color -->
                    <div class="pair">
                        <button class="btn ghost" onclick={() => descartar(message)} disabled={chat.busy}><X size={15} />Descartar</button>
                        <button class="btn primary" onclick={() => execute(message)} disabled={chat.busy || !message.action.items.length}>Guardar</button>
                    </div>
                </div>
            </div>
        {:else if message.action?.done && !message.executed}
            <div class="action-box saved"><div><b>{message.action.doneLabel || 'Guardado'}</b><small>{message.action.summary}</small></div><button class="btn" onclick={() => execute(message)} disabled={chat.busy}>{message.action.label === 'Deshacer' || !message.action.label ? 'Deshacer' : message.action.label}</button></div>
        {:else if message.action && !message.executed}
            <div class="action-box"><div><b>{message.action.label || `Registrar ${message.action.count} ${message.action.count === 1 ? 'pago' : 'pagos'}`}</b><small>{message.action.summary || `${money(message.action.total)} en total · ${message.action.date}`}</small></div><span class="botones"><button class="btn" onclick={() => cancel(message)} disabled={chat.busy}>Cancelar</button><button class="btn primary" onclick={() => execute(message)} disabled={chat.busy}>Confirmar</button></span></div>
        {/if}
        {#if message.caveat && !enfoque}<p class="caveat">{message.caveat}</p>{/if}
        {#if puedeOpinar && !enfoque}
            <div class="opinion">
                {#if gracias}<small class="muted">{gracias}</small>{/if}
                <button type="button" class="op" class:on={message.feedback === 'bien'} aria-pressed={message.feedback === 'bien'} aria-label="Buena respuesta" title="Buena respuesta" onclick={bien}><ThumbsUp size={14} /></button>
                <button type="button" class="op" class:on={message.feedback === 'mal'} aria-pressed={message.feedback === 'mal'} aria-label="Mala respuesta" title="Mala respuesta" onclick={mal}><ThumbsDown size={14} /></button>
            </div>
            {#if preguntando}
                <form class="que-esperaba" onsubmit={(e) => { e.preventDefault(); enviarMal(); }}>
                    <label>¿Qué esperabas?<textarea bind:value={esperaba} maxlength="300" rows="2" placeholder="Opcional" onblur={guardarComentario}></textarea></label>
                    <div class="pair"><button type="button" class="btn ghost" onclick={ahoraNo}>Ahora no</button><button class="btn primary">Enviar</button></div>
                </form>
            {:else if guardadoTxt}
                <p class="comentario"><small class="muted">«{guardadoTxt}»</small> <button type="button" class="editar" onclick={() => preguntando = true}>Editar</button></p>
            {/if}
        {/if}
    </article>
{/if}

{#if verCancion}
    {#await cargar(() => import('./PantallaCancion.svelte'), 'el reproductor', () => verCancion = false)}
    {:then module}
        <module.default onclose={() => verCancion = false} />
    {:catch}
    {/await}
{/if}

<style>
    .portada { display:flex; align-items:center; gap:12px; width:100%; min-height:64px; padding:8px 12px 8px 8px; border-radius:16px; border:1px solid var(--line-2); background:var(--surface-3); color:var(--ink); font:inherit; text-align:left; cursor:pointer; touch-action:manipulation; -webkit-tap-highlight-color:transparent; }
    .portada .arte { width:48px; height:48px; border-radius:10px; overflow:hidden; flex:none; display:grid; place-items:center; background:var(--surface-2); color:var(--ink-3); }
    .portada img { width:100%; height:100%; object-fit:cover; display:block; }
    .portada .datos { flex:1; min-width:0; display:grid; line-height:1.3; }
    .portada b, .portada small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .portada b { font-size:14.5px; font-weight:600; } .portada small { font-size:12.5px; color:var(--ink-3); }
    .portada :global(svg:last-child) { color:var(--ink-3); flex:none; }
    .choices { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; max-width:100%; min-width:0; }
    /* títulos largos (canciones, lugares): el botón se parte en líneas en vez de salirse de la pantalla */
    .choices .btn { min-height:44px; min-width:110px; max-width:100%; height:auto; padding-block:8px; white-space:normal; overflow-wrap:anywhere; text-align:center; line-height:1.3; }
    .chosen { display:block; margin-top:8px; }
    .bubble { max-width:82%; padding:10px 13px; border-radius:15px; overflow-wrap:anywhere; backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px); }
    .bubble.user { align-self:flex-end; background:var(--accent-soft); border:1px solid color-mix(in srgb,var(--accent) 25%,transparent); }
    .bubble.error { display:flex; flex-direction:column; color:var(--crit-ink); background:color-mix(in srgb,var(--crit) 8%,var(--surface-2)); }
    .bubble.stopped { align-self:center; font-size:13px; color:var(--ink-3); background:var(--surface-2); border:1px dashed var(--line); }
    .answer { border:1px solid var(--line); border-radius:15px; padding:15px; display:flex; flex-direction:column; gap:12px; background:var(--surface-2); overflow-wrap:anywhere; backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px); }
    .answer.enfoque { max-width:100%; min-width:0; background:none; border:0; padding:0; gap:10px; backdrop-filter:none; -webkit-backdrop-filter:none; text-align:center; align-items:center; }
    /* line-clamp no sirve con listas y párrafos dentro (en el iPhone las líneas se enciman): se corta por alto y se desvanece */
    .body.recortar { display:block; text-wrap:pretty; }
    .body.recortar :global(p) { margin:0; }
    .body.recortar :global(ul), .body.recortar :global(ol) { margin:2px 0; padding-left:1.2em; text-align:left; }
    .body.recortar :global(li) { display:list-item; }
    .enfoque .choices { justify-content:center; }
    .answer.compact { padding:12px; gap:9px; font-size:14px; }
    header { display:flex; align-items:center; gap:9px; flex-wrap:wrap; }
    header div { display:flex; flex-direction:column; min-width:0; }
    .mark { width:30px; height:30px; border-radius:10px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }
    .compact .mark { width:26px; height:26px; border-radius:9px; }
    p { margin:0; }
    .body { display:flex; flex-direction:column; gap:9px; line-height:1.5; }
    .body b { font-weight:650; }
    .body h4 { margin:4px 0 0; font-size:14px; font-weight:650; }
    .body .source { color:var(--accent-ink); text-decoration:underline; text-decoration-thickness:1px; text-underline-offset:2px; overflow-wrap:anywhere; }
    .body .points { margin:0; padding-left:20px; list-style:disc; display:flex; flex-direction:column; gap:5px; }
    .body .points.ordered { list-style:decimal; }
    .body .points li { display:list-item; color:inherit; font-size:inherit; }
    .body .points li::marker { color:var(--accent-ink); }
    .body .summary { display:flex; flex-direction:column; gap:2px; padding:9px 11px; border-radius:10px; background:color-mix(in srgb,var(--accent) 8%,var(--surface)); border-left:3px solid var(--accent); }
    .body .summary > b:first-child { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color:var(--accent-ink); }
    .pair { display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:8px; margin-left:auto; } .pair .btn { justify-content:center; padding-inline:16px; }
    header { flex-wrap:wrap; } .route { flex:none; }
    .route { display:inline-flex; align-items:center; gap:5px; padding:3px 8px; border-radius:99px; font-size:11px; font-weight:600; white-space:nowrap; background:color-mix(in srgb,var(--good) 12%,var(--surface)); color:var(--good-ink); }
    .route.cli { background:color-mix(in srgb,var(--warn) 12%,var(--surface)); color:var(--warn); }
    .route.fast { background:color-mix(in srgb,var(--accent) 12%,var(--surface)); color:var(--accent-ink); }
    .list { border-top:1px solid var(--line); padding-top:10px; }
    ul { list-style:none; padding:0; margin:7px 0 0; display:flex; flex-direction:column; gap:6px; }
    li { display:flex; gap:7px; align-items:flex-start; color:var(--ink-2); font-size:13px; }
    li :global(svg) { flex:none; margin-top:2px; }
    .caveat { color:var(--warn-ink); font-size:13px; }
    .action-box { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; padding:12px; border-radius:12px; background:color-mix(in srgb,var(--accent) 9%,var(--surface)); border:1px solid color-mix(in srgb,var(--accent) 25%,var(--line)); }
    .draft { display:flex; flex-direction:column; gap:8px; padding:10px; border-radius:12px; background:color-mix(in srgb,var(--accent) 7%,var(--surface)); border:1px solid color-mix(in srgb,var(--accent) 22%,var(--line)); }
    .row-edit { display:grid; grid-template-columns:minmax(0,1fr) 96px; gap:6px; align-items:center; padding-bottom:8px; border-bottom:1px solid var(--line); position:relative; }
    .row-edit:last-of-type { border-bottom:0; padding-bottom:0; }
    .row-edit input, .row-edit select { min-width:0; width:100%; font-size:16px; }
    .row-edit .vendor { font-weight:600; }
    .row-edit .amount { display:flex; align-items:center; gap:4px; }
    .row-edit .amount span { color:var(--ink-3); }
    .row-edit:has(.icon) { padding-right:36px; }
    .row-edit .icon { position:absolute; right:-8px; top:-6px; width:44px; height:44px; border:0; background:none; color:var(--ink-3); cursor:pointer; padding:0; border-radius:10px; display:grid; place-items:center; }
    .draft-foot { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .action-box.saved { background:color-mix(in srgb,var(--good) 9%,var(--surface)); border-color:color-mix(in srgb,var(--good) 25%,var(--line)); }
    .action-box div { display:flex; flex-direction:column; gap:3px; min-width:0; }
    .action-box small { color:var(--ink-3); }
    .action-box .botones { display:flex; gap:8px; }
    .opinion { display:flex; justify-content:flex-end; align-items:center; gap:4px; margin-top:-4px; }
    .op { width:44px; height:44px; border-radius:50%; display:grid; place-items:center; border:0; background:none; color:var(--ink-3); cursor:pointer; opacity:.6; }
    .op:hover, .op:focus-visible, .op.on { opacity:1; color:var(--accent-ink); background:var(--accent-soft); }
    .comentario { display:flex; justify-content:flex-end; align-items:center; gap:8px; flex-wrap:wrap; }
    .editar { border:0; background:none; color:var(--accent-ink); font:inherit; font-size:12.5px; text-decoration:underline; cursor:pointer; min-height:44px; min-width:44px; padding:0 8px; }
    .que-esperaba { display:grid; gap:8px; padding:10px; border-radius:12px; background:rgb(255 255 255 / .04); border:1px solid var(--line); }
    .que-esperaba label { display:grid; gap:5px; font-size:12.5px; color:var(--ink-2); }
    .que-esperaba textarea { resize:vertical; font-size:16px; width:100%; }
    .guia, .plan { display:grid; gap:10px; padding:13px; border-radius:14px; border:1px solid color-mix(in srgb,var(--accent) 30%,var(--line)); background:color-mix(in srgb,var(--accent) 8%,transparent); backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px); }
    .guia-top, .plan-top { display:flex; justify-content:space-between; align-items:baseline; gap:8px; flex-wrap:wrap; }
    .barra { height:6px; border-radius:99px; background:rgb(255 255 255 / .1); overflow:hidden; } .barra i { display:block; height:100%; border-radius:99px; background:var(--brand-grad); transition:width .4s; }
    .chips { display:flex; flex-wrap:wrap; gap:6px; }
    .chip { display:inline-flex; flex-direction:column; padding:5px 10px; border-radius:11px; background:var(--surface-2); border:1px solid var(--line-2); font-size:13px; line-height:1.25; } .chip small { color:var(--ink-3); font-size:11px; }
    .pregunta { font-weight:600; }
    .cancelar-plan { justify-self:start; min-height:40px; }
    .total { display:flex; justify-content:space-between; font-size:14px; }
    .ver-plan { min-height:46px; display:inline-flex; align-items:center; justify-content:center; gap:7px; }
    .ficha { display:grid; gap:9px; padding:13px; border-radius:14px; border:1px solid color-mix(in srgb,var(--accent) 35%,var(--line)); background:color-mix(in srgb,var(--accent) 8%,transparent); text-align:left; width:100%; box-sizing:border-box; }
    .ficha-top { display:flex; align-items:center; gap:7px; color:var(--accent-ink); } .ficha-top b { font-size:14.5px; color:var(--ink); }
    .lineas { margin:0; max-height:9.5em; overflow-y:auto; touch-action:pan-y; gap:4px; }
    .lineas li { display:list-item; list-style:disc; margin-left:18px; font-size:13.5px; color:var(--ink); overflow-wrap:anywhere; }
    .privada { display:flex; align-items:flex-start; gap:6px; font-size:12.5px; color:var(--ink-3); line-height:1.4; } .privada :global(svg) { flex:none; margin-top:1px; }
    .ficha .choices { margin-top:2px; } .ficha .choices .btn { flex:1; min-height:46px; }
    /* pantalla ancha: datos de la ficha en 3 columnas, botones en 2 */
    .answer.enfoque.ancho { align-items:stretch; text-align:left; }
    .ficha.ancho { padding:18px 20px; gap:14px; border-radius:16px; }
    .datos-ficha { margin:0; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px 20px; }
    .datos-ficha > div, .investigar { display:grid; gap:2px; min-width:0; }
    .datos-ficha dt, .investigar dt { font-size:12.5px; color:var(--ink-3); }
    .datos-ficha dd, .investigar dd { margin:0; font-size:15px; color:var(--ink); overflow-wrap:anywhere; }
    .investigar dd { line-height:1.5; }
    .ficha.ancho .choices, .enfoque.ancho .choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
    .ficha.ancho .choices .btn { flex:none; }
    .investigando { font-size:13px; color:var(--accent-ink); }
</style>
