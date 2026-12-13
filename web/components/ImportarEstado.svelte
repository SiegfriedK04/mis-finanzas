<script>
    import { onMount } from 'svelte';
    import { ArrowRight, CircleCheck, FileUp, Landmark, X } from '@lucide/svelte';
    import { post } from '../lib/api.svelte.js';
    import { day, money } from '../lib/fmt.js';

    let { onclose, onimport } = $props();
    let dialog, input, name = '';
    let preview = $state.raw(null), marked = $state([]), busy = $state(''), error = $state('');
    const selected = $derived(preview ? preview.missing.filter((_, i) => marked[i]) : []);
    const total = items => money(items.reduce((sum, item) => sum + Math.round(item.amount * 100), 0) / 100);
    const controller = new AbortController();

    onMount(() => {
        dialog.showModal();
        return () => controller.abort();
    });

    function readPdf(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = () => reject(new Error('No pude abrir el PDF. Vuelve a elegirlo.'));
            reader.readAsDataURL(file);
        });
    }

    async function readText(file) {
        const bytes = await file.arrayBuffer();
        const text = new TextDecoder().decode(bytes);
        // Algunos archivos CSV exportados desde Excel usan la codificación de Windows.
        return text.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : text;
    }

    async function choose(event) {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file || busy) return;
        preview = null;
        error = '';
        name = file.name;
        if (/\.xls[xmb]?$/i.test(name)) { error = 'Guárdalo como CSV'; return; }
        if (!/\.(csv|txt|pdf)$/i.test(name)) { error = 'Elige un archivo CSV, TXT o PDF.'; return; }
        if (file.size > 5 * 1024 * 1024) { error = 'Elige un archivo de hasta 5 MB.'; return; }
        busy = 'preview';
        try {
            const body = /\.pdf$/i.test(name) ? { name, pdf: await readPdf(file) } : { name, text: await readText(file) };
            preview = await post('/api/bank/preview', body, { signal: controller.signal });
            marked = preview.missing.map(() => true);
        } catch (e) {
            error = e instanceof TypeError || e instanceof DOMException ? 'No pude leer el archivo. Vuelve a intentarlo.' : e.message;
        } finally { busy = ''; }
    }

    async function save() {
        if (busy || !selected.length) return;
        busy = 'save';
        error = '';
        try {
            const result = await post('/api/bank/import', { name, movements: selected });
            onimport(result);
        } catch (e) {
            error = e instanceof TypeError ? 'No pude agregar los gastos. Vuelve a intentarlo.' : e.message;
        } finally { busy = ''; }
    }
</script>

<dialog bind:this={dialog} aria-labelledby="bank-title" onclose={onclose}
    oncancel={event => { if (busy === 'save') event.preventDefault(); }}>
    <header class="row">
        <Landmark size={20} />
        <h2 id="bank-title" class="grow">Importar estado de cuenta</h2>
        <button class="btn ghost close" aria-label="Cerrar" disabled={busy === 'save'} onclick={() => dialog.close()}><X size={19} /></button>
    </header>
    <input hidden type="file" accept=".csv,.txt,.pdf,.xls,.xlsx,.xlsm,.xlsb" bind:this={input} onchange={choose} />

    <div class="content">
        {#if !preview}
            <section class="panel choose">
                <FileUp size={32} />
                <strong>Elige el archivo del banco</strong>
                <span class="muted small">CSV, TXT o PDF con texto · Hasta 5 MB</span>
                <button class="btn primary" disabled={!!busy} onclick={() => input.click()}>
                    {busy ? 'Comparando movimientos…' : 'Elegir archivo'}
                </button>
            </section>
            <p class="muted small">Compararemos los movimientos con los gastos y borradores de la casa. Podrás elegir cuáles agregar.</p>
        {:else}
            <section class="panel summary" aria-label="Resumen del estado de cuenta" aria-live="polite">
                <div class="row">
                    <div class="grow"><span>Total que falta</span><strong class="num">{total(preview.missing)}</strong></div>
                    <button class="btn sm" disabled={!!busy} onclick={() => input.click()}>Cambiar archivo</button>
                </div>
                <div class="counts">
                    <div><b>{preview.movements.length}</b>Movimientos</div>
                    <div><b>{preview.matched.length}</b>Ya registrados</div>
                    <div><b>{preview.missing.length}</b>Faltantes</div>
                </div>
            </section>

            {#if preview.missing.length}
                {@const all = selected.length === preview.missing.length}
                <section>
                    <div class="row">
                        <h3 class="grow">Gastos que faltan</h3>
                        <button class="btn sm ghost" disabled={!!busy} onclick={() => marked = marked.map(() => !all)}>
                            {all ? 'Desmarcar todos' : 'Marcar todos'}
                        </button>
                    </div>
                    <p class="muted small">Puedes cambiar la categoría sugerida en Por revisar.</p>
                    {#each preview.missing as item, i (i)}
                        <label class="movement">
                            <input type="checkbox" bind:checked={marked[i]} disabled={!!busy} />
                            <span class="grow">
                                <b>{item.description}</b>
                                <small>{day(item.date)} · {item.category}</small>
                            </span>
                            <b class="num">{money(item.amount)}</b>
                        </label>
                    {/each}
                </section>
            {:else}
                <div class="row done" role="status"><CircleCheck size={20} /> No faltan gastos por agregar.</div>
            {/if}

            {#if preview.refunds.length}
                <details>
                    <summary>Devoluciones <span class="chip">{preview.refunds.length}</span></summary>
                    <p class="small muted">Las devoluciones se muestran aparte y no se agregan como gastos.</p>
                    {#each preview.refunds as item}
                        <div class="movement">
                            <span class="grow"><b>{item.description}</b><small>{day(item.date)}</small></span>
                            <b class="num">{money(item.amount)}</b>
                        </div>
                    {/each}
                </details>
            {/if}
            {#if preview.warnings.length}
                <details>
                    <summary>Advertencias <span class="chip warn">{preview.warnings.length}</span></summary>
                    <ul class="small">{#each preview.warnings as warning}<li>{warning}</li>{/each}</ul>
                </details>
            {/if}
            {#if preview.ignored.length}
                <p class="muted small">Pagos e intereses excluidos · {preview.ignored.length}</p>
            {/if}
        {/if}
    </div>
    {#if error}<p class="errline" role="alert">{error}</p>{/if}
    {#if preview?.missing.length}
        <footer class="row">
            <div class="grow small" aria-live="polite">Selección <b class="num">{total(selected)}</b></div>
            <button class="btn primary" disabled={!selected.length || !!busy} onclick={save}>
                {#if busy === 'save'}Agregando…{:else}Agregar {selected.length} a Por revisar <ArrowRight size={16} />{/if}
            </button>
        </footer>
    {/if}
</dialog>

<style>
    dialog { width: min(620px, 100vw - 24px); max-height: min(88dvh, 900px); padding: 0; overflow: hidden; }
    dialog[open] { display: flex; flex-direction: column; }
    header, footer { padding: 12px 20px; }
    header { border-bottom: 1px solid var(--line); color: var(--accent-ink); }
    h2 { font-size: 18px; color: var(--ink); }
    h3 { font-size: 16px; font-weight: 600; }
    p { margin: 0; }
    .close { padding: 0; width: 44px; height: 44px; }
    .content { display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; overflow-y: auto; overscroll-behavior: contain; }
    .content > * { flex-shrink: 0; }
    .choose { align-items: center; text-align: center; gap: 8px; padding: 26px 12px; }
    .choose :global(svg), .summary strong { color: var(--accent-ink); }
    .choose .btn { margin-top: 8px; min-width: 180px; }
    .summary { background: var(--accent-soft); font-size: 13px; color: var(--ink-2); }
    .summary strong { display: block; font-size: 25px; letter-spacing: -.03em; overflow-wrap: anywhere; }
    .counts { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line-2); padding-top: 10px; text-align: center; }
    .counts b { display: block; color: var(--ink); font-size: 18px; }
    .counts div + div { border-left: 1px solid var(--line-2); }
    section > p { margin: 4px 0 10px; }
    .movement { display: flex; align-items: center; gap: 12px; border-top: 1px solid var(--line); padding: 13px 0; overflow-wrap: anywhere; }
    .movement b { font-weight: 550; }
    .movement small { display: block; color: var(--ink-2); }
    .movement input { flex: none; width: 21px; height: 21px; margin: 0; }
    .movement .num { white-space: nowrap; }
    label, summary, input { cursor: pointer; }
    .done { color: var(--good-ink); }
    details { border-top: 1px solid var(--line); }
    summary { padding: 12px 0; font-weight: 500; }
    summary .chip { margin-left: 4px; }
    ul { padding-left: 20px; margin: 0; }
    .errline { padding: 0 20px 16px; }
    footer { border-top: 1px solid var(--line-2); background: var(--surface); }
    footer b { display: block; font-size: 16px; }
    @media (max-width: 520px) {
        header, footer, .content { padding: 12px 14px; }
        h2 { font-size: 16px; }
        .counts { font-size: 12px; }
        .movement { gap: 9px; }
        footer .grow { display: flex; justify-content: space-between; align-items: center; }
        footer .btn { width: 100%; }
    }
</style>
