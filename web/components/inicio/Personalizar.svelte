<script>
    import { onMount } from 'svelte';
    import { ArrowUp, ArrowDown, GripVertical, Clock, HousePlug, Music, CalendarDays, ReceiptText, WalletCards, ShoppingCart, Target, Network, Bot, Inbox, Film, ChevronRight, X } from '@lucide/svelte';
    import { session } from '../../lib/api.svelte.js';
    import { preferences, updatePrefs, cardNames } from '../../lib/profile.svelte.js';
    import { appearance } from '../../lib/appearance.svelte.js';
    import { WIDTHS, bottomOptions, bottomOf, sidebarOf, FIXED_SECTIONS } from '../../lib/secciones.js';

    let { icons, onclose } = $props();
    const blockIcons = { proximo:Clock, casa:HousePlug, sonando:Music, hoy:CalendarDays, pagos:ReceiptText, semana:WalletCards, lista:ShoppingCart, atender:Inbox, meta:Target, adguard:Network, equipo:Bot, biblioteca:Film };
    const prefs = $derived(preferences.values);
    const blocks = $derived(prefs.order.filter(k => k !== 'equipo' || session.admin));
    const visible = $derived(blocks.filter(k => !prefs.hidden.includes(k)));
    const choices = $derived(bottomOptions({admin:session.admin}));
    const bottom = $derived(bottomOf(prefs.bottom,{admin:session.admin}).map(s=>s.id));
    const sidebar = sidebarOf().filter(s => !FIXED_SECTIONS.includes(s.id));
    const toggle = (list,id) => list.includes(id) ? list.filter(k=>k!==id) : [...list,id];
    const save = changes => updatePrefs(changes,true);
    // Identificadores de las cuatro parejas ya definidas en Ajustes.
    const palettes = { '007aff34c759':'Apple', '5856d6ff2d55':'Índigo', 'af52deff9500':'Violeta', '0077b600b4d8':'Océano' };
    const palette = $derived(palettes[(appearance.primary.slice(1)+appearance.secondary.slice(1)).toLowerCase()] || 'Personalizada');

    let panel = $state(), dragging = $state(null), target = $state(null);
    onMount(() => panel.showModal());
    function move(key, index) {
        if (index<0 || index>=blocks.length || blocks[index]===key) return;
        const sorted=blocks.slice();
        sorted.splice(blocks.indexOf(key),1);
        sorted.splice(index,0,key);
        let i=0;
        save({order:prefs.order.map(k=>blocks.includes(k)?sorted[i++]:k)});
    }
    function start(e,key) {
        if (e.button!==0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging=target=key;
    }
    function drag(e) {
        if (!dragging) return;
        const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-block]');
        if (row) target=row.dataset.block;
        const rect=panel.getBoundingClientRect();
        if (e.clientY>rect.bottom-45) panel.scrollTop+=14;
        if (e.clientY<rect.top+105) panel.scrollTop-=14;
    }
    function finish(commit) {
        if (commit && dragging) move(dragging,blocks.indexOf(target));
        dragging=target=null;
    }
    function changeSlot(index,id) {
        const next=bottom.slice(), other=next.indexOf(id);
        if(other>=0) next[other]=next[index];
        next[index]=id;
        save({bottom:next});
    }
</script>

{#snippet toggleButton(name,checked,change,disabled=false)}
    <button class="switch" role="switch" aria-label={name} aria-checked={checked} onclick={change} {disabled}><i></i></button>
{/snippet}

<dialog bind:this={panel} aria-labelledby="personalizar" onclose={onclose}>
    <header>
        <h2 id="personalizar">Personalizar Inicio</h2>
        <button class="btn primary" onclick={()=>panel.close()}>Listo</button>
        <button class="desktop close" onclick={()=>panel.close()} aria-label="Cerrar"><X size={18}/></button>
    </header>
    <div class="body">
        <h3>Bloques · Arrastra para ordenar</h3>
        <div class="group">
            {#each blocks as key,i (key)}
                {@const title=cardNames[key]}
                {@const Icon=blockIcons[key]}
                {@const shown=!prefs.hidden.includes(key)}
                <div class="item" data-block={key} class:muted={!shown} class:target={target===key}>
                    <button class="handle" aria-label={'Mover '+title} title="Arrastra o usa las flechas del teclado"
                        onpointerdown={e=>start(e,key)} onpointermove={drag} onpointerup={()=>finish(true)} onpointercancel={()=>finish(false)}
                        onkeydown={e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();move(key,i+(e.key==='ArrowUp'?-1:1))}}}>
                        <GripVertical size={18}/>
                    </button>
                    <span class="symbol"><Icon size={16}/></span><span class="grow">{title}</span>
                    <button class="mobile" aria-label={'Subir '+title} disabled={!i} onclick={()=>move(key,i-1)}><ArrowUp size={16}/></button>
                    <button class="mobile" aria-label={'Bajar '+title} disabled={i===blocks.length-1} onclick={()=>move(key,i+1)}><ArrowDown size={16}/></button>
                    <select class="desktop" aria-label={'Ancho de '+title} value={prefs.widths?.[key]??WIDTHS[key]}
                        onchange={e=>save({widths:{...prefs.widths,[key]:Number(e.currentTarget.value)}})}>
                        {#each ['1/4','1/2','3/4','completo'] as value,n}<option value={n+1}>Ancho {value}</option>{/each}
                    </select>
                    {@render toggleButton(title,shown,()=>save({hidden:toggle(prefs.hidden,key)}),shown&&visible.length===1)}
                </div>
            {/each}
        </div>
        <p>Cada perfil guarda su propio Inicio. En el teléfono los bloques se apilan en el mismo orden.</p>
        <div class="columns">
            <div>
                <h3>Colores y espacio</h3>
                <div class="group">
                    <a class="item" href="#ajustes?grupo=apariencia" onclick={()=>panel.close()}>
                        <i class="palette"></i><span class="grow">{palette} · {appearance.mode==='dark'?'Oscuro':'Claro'}<small>Ajustes › Apariencia</small></span>
                        Ajustes <ChevronRight size={14}/>
                    </a>
                    <div class="space">Espacio entre bloques
                        <div class="seg">
                            {#each ['Cómodo','Compacto'] as label,i}
                                <button class:on={!!prefs.compact===!!i} aria-pressed={!!prefs.compact===!!i} onclick={()=>save({compact:!!i})}>{label}</button>
                            {/each}
                        </div>
                    </div>
                </div>
            </div>
            <div class="desktop">
                <h3>Menú lateral</h3>
                <div class="group">
                    {#each sidebar as s}
                        {@const Icon=icons[s.id]}
                        <div class="item">
                            <Icon size={17}/><span class="grow">{s.label}</span>
                            {@render toggleButton(s.label,!prefs.menuHidden.includes(s.id),()=>save({menuHidden:toggle(prefs.menuHidden,s.id)}))}
                        </div>
                    {/each}
                </div>
            </div>
            <div class="mobile">
                <h3>Barra inferior</h3>
                <div class="group">
                    {#each bottom as id,i}
                        {#if i===2}<div class="item">Asistente <small>Siempre en el centro</small></div>{/if}
                        <label class="item">Posición {i<2?i+1:i+2}
                            <select value={id} onchange={e=>changeSlot(i,e.currentTarget.value)}>
                                {#each choices as s}<option value={s.id}>{s.label}</option>{/each}
                            </select>
                        </label>
                    {/each}
                </div>
                <p>Si eliges una sección que ya está en la barra, se intercambian. Toca Casita Hub para ver todas.</p>
            </div>
        </div>
    </div>
</dialog>
<style>
    :global(body:has(dialog[aria-labelledby="personalizar"][open])) { overflow:hidden; }
    dialog { inset:0 0 0 auto; margin:0; width:min(760px,100%); max-width:100%; height:100dvh; max-height:100dvh; border-radius:0; border:0; border-left:1px solid var(--line-2); padding:0; background:var(--surface); overscroll-behavior:contain; }
    dialog::backdrop { background:color-mix(in srgb,var(--bg) 65%,transparent); }
    header,.item { display:flex; align-items:center; gap:10px; }
    header { position:sticky; top:0; background:var(--surface); z-index:1; padding:14px 24px; border-bottom:1px solid var(--line); }
    h2 { font-size:20px; font-weight:700; margin-right:auto; }
    h3 { font-size:11.5px; text-transform:uppercase; letter-spacing:.07em; color:var(--ink-3); margin:0 4px 9px; font-weight:600; }
    .body { padding:22px 24px 32px; }
    .group { border:1px solid var(--line-2); border-radius:var(--radius); overflow:hidden; }
    .item { min-height:45px; font-size:14px; padding:0 14px; font-weight:500; }
    .group > * + * { border-top:1px solid var(--line); }
    .target { background:var(--accent-soft); box-shadow:inset 0 2px var(--accent); }
    button:where(:not(.btn,.seg button)),.symbol { display:grid; place-items:center; background:none; border:0; padding:0; cursor:pointer; }
    .symbol { color:var(--accent-ink); background:var(--accent-soft); width:30px; height:30px; border-radius:10px; cursor:inherit; }
    .muted .symbol { background:var(--surface-3); color:var(--ink-3); }
    button:disabled { opacity:.4; cursor:default; }
    button.handle { color:var(--ink-3); width:32px; height:44px; margin:0 -6px 0 -10px; touch-action:none; cursor:grab; }
    button.close { width:40px; height:40px; border:1px solid var(--line-2); border-radius:50%; background:var(--surface-2); }
    select { width:auto; background:var(--surface); border-radius:20px; font-size:12px; padding:6px 8px; color:var(--ink-2); }
    .switch { width:46px; height:44px; flex:none; }
    .switch i { width:46px; background:var(--surface-4); padding:3px; border-radius:16px; box-shadow:inset 0 0 0 1px var(--line-2); }
    .switch i::before { content:''; display:block; border-radius:50%; width:22px; height:22px; background:var(--ink-3); }
    .switch[aria-checked=true] i { background:var(--accent); }
    .switch[aria-checked=true] i::before { margin-left:auto; background:var(--ink); }
    p,small { display:block; font-size:12.5px; font-weight:400; color:var(--ink-3); }
    p { margin:9px 4px 0; }
    .columns { display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-top:24px; }
    a.item { min-height:64px; text-decoration:none; }
    a .grow { color:var(--ink); }
    .palette { width:34px; height:34px; background:var(--brand-grad); border-radius:50%; flex:none; }
    .space { padding:12px 14px; font-size:13px; }
    .seg { width:100%; margin-top:8px; }
    .seg button { flex:1; }
    .mobile,button.mobile { display:none; }
    @media(width < 820px) {
        dialog { inset:auto 0 0; height:auto; max-height:calc(100dvh - max(28px,env(safe-area-inset-top))); border-radius:24px 24px 0 0; border:1px solid var(--line-2); }
        header { padding:18px 16px 8px; border:0; }
        header::before { content:''; position:absolute; top:7px; left:calc(50% - 20px); border-radius:4px; height:5px; width:40px; background:var(--line-3); }
        h2 { font-size:18px; }
        .body { padding:6px 15px calc(30px + env(safe-area-inset-bottom)); }
        .columns { grid-template-columns:minmax(0,1fr); gap:26px; }
        .item { min-height:55px; padding-inline:10px; gap:6px; }
        .mobile { display:block; }
        button.mobile,button.handle { display:grid; width:44px; height:44px; flex:none; margin:0; }
        .item[data-block] { gap:0; padding-left:0; }
        .symbol { margin-right:7px; }
        .desktop,button.desktop { display:none; }
        label,.mobile .item { justify-content:space-between; }
        select { max-width:65%; padding:6px; font-size:16px; }
        .seg button { min-height:44px; }
    }
    @media(width < 365px) { .symbol { display:none; } }
</style>
