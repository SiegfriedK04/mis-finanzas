<script>
    // Un mensaje del asistente: pregunta, respuesta con su ruta, evidencia, recomendaciones y acción por confirmar.
    import { money } from '../lib/fmt.js';
    import { blocks } from '../lib/formato.js';
    import { chat, execute, catalog, ask, ROUTE_LABELS } from '../lib/chat.svelte.js';
    import { Bot, Database, Lightbulb, Lock, Cloud, Globe, X } from '@lucide/svelte';
    let { message, compact = false } = $props();
    const total = items => Math.round(items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100) / 100;
    const remove = index => { message.action.items.splice(index, 1); };
    // los botones solo sirven en la última respuesta: después de elegir, desaparecen
    const isLast = $derived(chat.messages.at(-1) === message);
    function choose(choice) { message.chosen = choice.label; ask(choice.text, { month: message.month }); }
</script>

{#if message.role === 'user'}<article class="bubble user">{message.text}</article>
{:else if message.role === 'error'}<article class="bubble error"><b>No se pudo responder</b><span>{message.text}</span></article>
{:else if message.role === 'stopped'}<article class="bubble stopped">{message.text}</article>
{:else}
    <article class="answer" class:compact>
        <header>
            <span class="mark"><Bot size={compact ? 14 : 17} /></span>
            <div class="grow"><b>Casita</b><small class="muted">{message.provider || message.model || ''}{message.month ? ` · ${message.month}` : ''}</small></div>
            {#if message.route}
                {@const cloud = message.route === 'cli'}
                <span class="route {message.route}" title={cloud ? 'Esta respuesta usó tu suscripción: la pregunta y los datos de la app salieron a Anthropic u OpenAI' : 'Ruta usada para esta respuesta'}>
                    {#if cloud}<Cloud size={12} />{:else if message.route === 'fast'}<Globe size={12} />{:else}<Lock size={12} />{/if}
                    {cloud ? 'Nube · Claude/Codex' : message.routeLabel || ROUTE_LABELS[message.route]}
                </span>
            {/if}
        </header>
        {#snippet text(parts)}{#each parts as part}{#if part.href}<a href={part.href} target="_blank" rel="noopener noreferrer" class="source">{part.text}</a>{:else if part.bold}<b>{part.text}</b>{:else}{part.text}{/if}{/each}{/snippet}
        <div class="body">
            {#each blocks(message.answer) as block}
                {#if block.type === 'list'}
                    <svelte:element this={block.ordered ? 'ol' : 'ul'} class="points" class:ordered={block.ordered}>{#each block.items as item}<li>{@render text(item)}</li>{/each}</svelte:element>
                {:else if block.type === 'heading'}<h4>{@render text(block.parts)}</h4>
                {:else if block.type === 'summary'}<p class="summary"><b>Resumen</b>{@render text(block.parts)}</p>
                {:else}<p>{@render text(block.parts)}</p>{/if}
            {/each}
        </div>
        {#if message.evidence?.length}<div class="list"><span class="eyebrow">Datos utilizados</span><ul>{#each message.evidence as item}<li><Database size={14} />{item}</li>{/each}</ul></div>{/if}
        {#if message.recommendations?.length}<div class="list"><span class="eyebrow">Recomendaciones</span><ul>{#each message.recommendations as item}<li><Lightbulb size={14} />{item}</li>{/each}</ul></div>{/if}
        {#if message.choices?.length && !message.chosen && isLast}
            <div class="choices">{#each message.choices as c (c.text)}<button class="btn {c.primary ? 'primary' : 'ghost'}" disabled={chat.busy} onclick={() => choose(c)}>{c.label}</button>{/each}</div>
        {:else if message.chosen}<small class="muted chosen">Elegiste: {message.chosen}</small>{/if}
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
                        <button class="btn ghost" onclick={() => message.discarded = true} disabled={chat.busy}><X size={15} />Descartar</button>
                        <button class="btn primary" onclick={() => execute(message)} disabled={chat.busy || !message.action.items.length}>Guardar</button>
                    </div>
                </div>
            </div>
        {:else if message.action?.done && !message.executed}
            <div class="action-box saved"><div><b>Guardado</b><small>{message.action.summary}</small></div><button class="btn" onclick={() => execute(message)} disabled={chat.busy}>Deshacer</button></div>
        {:else if message.action && !message.executed}
            <div class="action-box"><div><b>{message.action.label || `Registrar ${message.action.count} ${message.action.count === 1 ? 'pago' : 'pagos'}`}</b><small>{message.action.summary || `${money(message.action.total)} en total · ${message.action.date}`}</small></div><button class="btn primary" onclick={() => execute(message)} disabled={chat.busy}>Confirmar</button></div>
        {/if}
        {#if message.caveat}<p class="caveat">{message.caveat}</p>{/if}
    </article>
{/if}

<style>
    .choices { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; } .choices .btn { min-height:42px; min-width:110px; }
    .chosen { display:block; margin-top:8px; }
    .bubble { max-width:82%; padding:10px 13px; border-radius:15px; overflow-wrap:anywhere; }
    .bubble.user { align-self:flex-end; background:var(--accent-soft); border:1px solid color-mix(in srgb,var(--accent) 25%,transparent); }
    .bubble.error { display:flex; flex-direction:column; color:var(--crit-ink); background:color-mix(in srgb,var(--crit) 8%,var(--surface-2)); }
    .bubble.stopped { align-self:center; font-size:13px; color:var(--ink-3); background:var(--surface-2); border:1px dashed var(--line); }
    .answer { border:1px solid var(--line); border-radius:15px; padding:15px; display:flex; flex-direction:column; gap:12px; background:var(--surface-2); overflow-wrap:anywhere; }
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
    .row-edit:has(.icon) { padding-right:30px; }
    .row-edit .icon { position:absolute; right:0; top:6px; border:0; background:none; color:var(--ink-3); cursor:pointer; padding:4px; border-radius:8px; display:grid; place-items:center; }
    .draft-foot { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .action-box.saved { background:color-mix(in srgb,var(--good) 9%,var(--surface)); border-color:color-mix(in srgb,var(--good) 25%,var(--line)); }
    .action-box div { display:flex; flex-direction:column; gap:3px; min-width:0; }
    .action-box small { color:var(--ink-3); }
</style>
