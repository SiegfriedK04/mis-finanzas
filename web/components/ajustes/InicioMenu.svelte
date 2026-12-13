<script>
    // Ronda 5c: cada equipo (computadora o teléfono) puede tener su propia vista del menú y del Inicio.
    import {session,toast} from '../../lib/api.svelte.js';
    import {preferences,updatePrefs,cardNames,layoutOf,phoneLinked,copyLayout,linkLayouts,resetLayout,isPhone} from '../../lib/profile.svelte.js';
    import {Monitor,Smartphone,RotateCcw,Copy,Link2,Lock,Check,GripVertical,LayoutDashboard,CalendarDays,ShoppingCart,HousePlug,WalletCards,Clapperboard,Sparkles,Settings,ShieldCheck,Menu,X} from '@lucide/svelte';
    import {SECTIONS,TAB_LABELS,FIXED_SECTIONS,ADMIN_PAGES,bottomOf,bottomOptions,sidebarOf} from '../../lib/secciones.js';

    const ICON = { inicio: LayoutDashboard, agenda: CalendarDays, compras: ShoppingCart, hogar: HousePlug, finanzas: WalletCards, entretenimiento: Clapperboard, asistente: Sparkles, ajustes: Settings, administrador: ShieldCheck };
    const HINTS = { proximo:'El evento o pago que sigue', casa:'TV, aires y Echo', sonando:'Carátula y controles de Spotify', hoy:'Agenda y tareas del día',
        pagos:'Pagos fijos que vienen', semana:'Total y barras por día', lista:'Artículos pendientes', atender:'Lo que necesita tu atención',
        meta:'Avance de una meta', adguard:'Resumen de la red', equipo:'Equipos que piden entrar', biblioteca:'Lo que tienes para ver' };
    const titles={resumen:'Inicio',ingresos:'Ingresos',gastos:'Gastos',presupuesto:'Presupuesto',agenda:'Agenda',compras:'Listas de compra',proyectos:'Proyectos',dispositivos:'Dispositivos',redes:'Red y privacidad',asistente:'Casita',ajustes:'Ajustes'};

    let target = $state(isPhone() ? 'telefono' : 'computadora');
    const tel = $derived(target === 'telefono');
    // se recalcula cada vez que cambian las preferencias guardadas
    const view = $derived((preferences.values, layoutOf(target)));
    const linked = $derived((preferences.values, phoneLinked()));
    const prefs = $derived(preferences.values);
    const set = changes => updatePrefs(changes, true, target);

    const menuHidden = $derived(view.menuHidden || []), tabsHidden = $derived(view.tabsHidden || []);
    const secciones = $derived(SECTIONS.filter(s => session.admin || s.id !== 'administrador'));
    const tabsOf = section => section.pages.filter(p => p !== 'ajustes' && (session.admin || p !== 'redes') && (session.admin || !ADMIN_PAGES.includes(p)));
    const visibles = $derived(secciones.filter(s => FIXED_SECTIONS.includes(s.id) || !menuHidden.includes(s.id)).length);
    function toggleSection(id) { set({ menuHidden: menuHidden.includes(id) ? menuHidden.filter(x => x !== id) : [...menuHidden, id] }); }
    function toggleTab(section, page) {
        const shown = !tabsHidden.includes(page);
        if (shown && section.id !== 'ajustes' && tabsOf(section).filter(x => !tabsHidden.includes(x)).length <= 1) return toast('Cada sección necesita al menos una pestaña.', true);
        set({ tabsHidden: shown ? [...tabsHidden, page] : tabsHidden.filter(x => x !== page) });
    }

    // bloques del Inicio: interruptor y orden por arrastre (o con las flechas del teclado sobre el asa)
    const blocks = $derived(view.order.filter(k => session.admin || !['adguard','equipo'].includes(k)));
    const shownBlocks = $derived(blocks.filter(k => !view.hidden.includes(k)));
    function toggleBlock(key) {
        const shown = shownBlocks.includes(key);
        if (shown && shownBlocks.length === 1) return;
        set({ hidden: shown ? [...view.hidden, key] : view.hidden.filter(k => k !== key) });
    }
    function moveBlock(from, to) {
        if (from === null || from === to || to < 0 || to >= blocks.length) return;
        const list = blocks.slice(); const [item] = list.splice(from, 1); list.splice(to, 0, item);
        const rest = view.order.filter(k => !list.includes(k));
        set({ order: [...list, ...rest] });
    }
    let dragging = $state(null), over = $state(null);

    // favoritos de la barra inferior (solo el teléfono)
    const choices = $derived(bottomOptions({ admin: session.admin }));
    const bottom = $derived(bottomOf(prefs.bottom, { admin: session.admin }).map(s => s.id));
    let slot = $state(null);
    function changeSlot(index, id) {
        const next = bottom.slice(), other = next.indexOf(id);
        if (other >= 0) next[other] = next[index];
        next[index] = id; slot = null;
        updatePrefs({ bottom: next }, true);
    }
    const label = id => SECTIONS.find(s => s.id === id)?.label || id;

    const menuPreview = $derived(sidebarOf({ admin: session.admin, menuHidden, tabsHidden }));
    async function hacer(fn, texto) { try { await fn(); toast(texto); } catch (e) { toast(e.message, true); } }
</script>

<section class="panel cabecera">
    <div class="fila">
        <div class="seg equipo" role="group" aria-label="Qué vista editas">
            <button class:on={!tel} aria-pressed={!tel} onclick={() => target = 'computadora'}><Monitor size={15}/>Computadora</button>
            <button class:on={tel} aria-pressed={tel} onclick={() => target = 'telefono'}><Smartphone size={15}/>Teléfono</button>
        </div>
        <p class="explica grow">
            Editas la vista {tel ? 'del' : 'de la'} <b>{tel ? 'teléfono' : 'computadora'}</b>: pantallas {tel ? 'de menos de 820 px' : 'de 820 px o más'}.
            {#if tel && linked} Hoy usa la misma que la computadora; al cambiar algo aquí, el teléfono tendrá la suya.{:else if tel} La computadora no cambia.{/if}
        </p>
        <button class="btn ghost restablecer" onclick={() => hacer(() => resetLayout(target), 'Vista restablecida')}><RotateCcw size={15}/>Restablecer</button>
    </div>
    <div class="acciones">
        <button class="btn ghost" onclick={() => hacer(() => copyLayout('computadora'), 'El teléfono ahora tiene la vista de la computadora')}><Copy size={15}/>Copiar la vista de la computadora al teléfono</button>
        <button class="btn ghost" disabled={linked} onclick={() => hacer(() => copyLayout('telefono'), 'La computadora ahora tiene la vista del teléfono')}><Copy size={15}/>Copiar la vista del teléfono a la computadora</button>
        <button class="btn ghost" disabled={linked} onclick={() => hacer(linkLayouts, 'Los dos equipos usan la misma vista')}><Link2 size={15}/>Usar la misma vista en los dos</button>
    </div>
    <div class="generales">
        <label class="field">Abrir al entrar{tel ? ' en el teléfono' : ''}<select value={view.start} onchange={e => set({ start: e.currentTarget.value })}>{#each Object.entries(titles).filter(([key]) => session.admin || key !== 'redes') as [key, title]}<option value={key}>{title}</option>{/each}</select></label>
        <label class="field">Vista para todas las secciones<select value={prefs.detailed ? 'full' : 'quick'} onchange={e => updatePrefs({ detailed: e.currentTarget.value === 'full', views: {} })}><option value="quick">Rápida</option><option value="full">Detallada</option></select></label>
        <p class="small muted">La vista rápida o detallada es la misma en los dos equipos. Elegir una general restablece las excepciones de cada sección.</p>
    </div>
</section>

<div class="columnas">
    <div class="col">
        <section class="panel">
            <header class="cab"><h2 class="grow">Secciones y pestañas{tel ? ' en el teléfono' : ''}</h2><small class="muted">{visibles} visibles</small></header>
            <ul class="secciones">
                {#each secciones as section (section.id)}
                    {@const fixed = FIXED_SECTIONS.includes(section.id)}
                    {@const oculta = !fixed && menuHidden.includes(section.id)}
                    {@const tabs = tabsOf(section)}
                    {@const Icon = ICON[section.id]}
                    <li class:oculta>
                        <div class="sec">
                            <span class="ico"><Icon size={17}/></span>
                            <span class="grow"><b>{section.label}</b><small class="muted">{oculta ? 'Oculta en el menú' : tabs.length > 1 ? tabs.length + ' pestañas' : 'Una sola página'}</small></span>
                            {#if fixed}<span class="siempre"><Lock size={13}/>Siempre</span>
                            {:else}<input class="switch" type="checkbox" role="switch" aria-label={'Mostrar ' + section.label} checked={!oculta} onchange={() => toggleSection(section.id)}/>{/if}
                        </div>
                        {#if tabs.length > 1 || (section.id === 'ajustes' && tabs.length)}
                            <div class="fichas">
                                {#each tabs as page (page)}
                                    {@const on = !tabsHidden.includes(page)}
                                    <button class="ficha" class:on aria-pressed={on} disabled={oculta} onclick={() => toggleTab(section, page)}>{#if on}<Check size={13}/>{/if}{TAB_LABELS[page]}</button>
                                {/each}
                            </div>
                        {/if}
                    </li>
                {/each}
            </ul>
        </section>
        {#if tel}
            <section class="panel">
                <header class="cab"><h2 class="grow">Barra inferior · favoritos</h2><small class="muted">elige 4</small></header>
                <div class="barra">
                    {#each bottom as id, i (id)}
                        {@const Icon = ICON[id]}
                        <button class="fav" class:elegido={slot === i} onclick={() => slot = slot === i ? null : i}><Icon size={18}/><b>{label(id)}</b><small>{slot === i ? 'cambiando' : 'favorito'}</small></button>
                        {#if i === 1}<span class="fav fijo"><Sparkles size={18}/><b>Casita</b><small>fijo</small></span>{/if}
                    {/each}
                </div>
                {#if slot !== null}
                    <p class="small muted">Elige qué va en el lugar de {label(bottom[slot])}:</p>
                    <div class="fichas sin-sangria">{#each choices.filter(c => c.id !== bottom[slot]) as c (c.id)}<button class="ficha on" onclick={() => changeSlot(slot, c.id)}>{c.label}</button>{/each}</div>
                {:else}
                    <p class="small muted">Toca un favorito para cambiarlo. Casita va fija en el centro; lo demás está en el menú de arriba a la izquierda.</p>
                {/if}
            </section>
        {/if}
    </div>

    <div class="col">
        <section class="panel">
            <header class="cab"><h2 class="grow">{tel ? 'Así se verá en tu teléfono' : 'Así se verá tu menú'}</h2><small class="muted">se actualiza al cambiar</small></header>
            {#if tel}
                <div class="telefonos">
                    <div class="movil">
                        <div class="m-top"><Menu size={11}/><b>Casita Hub</b></div>
                        <div class="m-cuerpo">
                            {#each shownBlocks.slice(0, 6) as key (key)}<span class="m-bloque">{cardNames[key]}</span>{/each}
                            {#if shownBlocks.length > 6}<span class="m-mas">y {shownBlocks.length - 6} más</span>{/if}
                        </div>
                        <div class="m-barra">
                            {#each bottom as id, i (id)}{@const Icon = ICON[id]}<span><Icon size={11}/>{label(id)}</span>{#if i === 1}<span class="m-casita"><Sparkles size={12}/></span>{/if}{/each}
                        </div>
                    </div>
                    <div class="movil">
                        <div class="m-top"><b>Casita Hub</b><X size={11}/></div>
                        <ul class="m-menu">{#each menuPreview.filter(s => !['ajustes','administrador'].includes(s.id)) as s (s.id)}{@const Icon = ICON[s.id]}<li class:actual={s.id === 'inicio'}><Icon size={11}/>{s.label}</li>{/each}</ul>
                        <ul class="m-menu pie">{#each menuPreview.filter(s => ['ajustes','administrador'].includes(s.id)) as s (s.id)}{@const Icon = ICON[s.id]}<li><Icon size={11}/>{s.label}</li>{/each}</ul>
                    </div>
                </div>
                <div class="leyendas"><small>Inicio y barra</small><small>Menú abierto</small></div>
            {:else}
                <div class="pc">
                    <div class="lateral">
                        <div class="l-logo"><span></span><b>Casita Hub</b></div>
                        <ul>{#each menuPreview.filter(s => !['ajustes','administrador'].includes(s.id)) as s (s.id)}{@const Icon = ICON[s.id]}<li class:actual={s.id === 'inicio'}><Icon size={14}/>{s.label}</li>{/each}</ul>
                        <ul class="pie">{#each menuPreview.filter(s => ['ajustes','administrador'].includes(s.id)) as s (s.id)}{@const Icon = ICON[s.id]}<li><Icon size={14}/>{s.label}</li>{/each}</ul>
                    </div>
                    <p class="small muted">Se actualiza mientras cambias. Casita queda siempre a mano en la barra de arriba (Ctrl K).</p>
                </div>
            {/if}
        </section>
        <section class="panel">
            <header class="cab"><h2 class="grow">Bloques de Inicio</h2><small class="muted">arrastra para ordenar</small></header>
            <ul class="bloques">
                {#each blocks as key, i (key)}
                    {@const shown = shownBlocks.includes(key)}
                    <li class:apagado={!shown} class:sobre={over === i && dragging !== null && dragging !== i} draggable="true"
                        ondragstart={e => { dragging = i; e.dataTransfer.effectAllowed = 'move'; }}
                        ondragover={e => { e.preventDefault(); over = i; }}
                        ondrop={e => { e.preventDefault(); moveBlock(dragging, i); dragging = over = null; }}
                        ondragend={() => dragging = over = null}>
                        <button class="asa" aria-label={'Mover ' + cardNames[key] + ' (flechas arriba y abajo)'} title="Arrastra o usa las flechas"
                            onkeydown={e => { if (e.key === 'ArrowUp') { e.preventDefault(); moveBlock(i, i - 1); } if (e.key === 'ArrowDown') { e.preventDefault(); moveBlock(i, i + 1); } }}><GripVertical size={16}/></button>
                        <span class="grow"><b>{cardNames[key]}</b><small class="muted">{HINTS[key]}</small></span>
                        <input class="switch" type="checkbox" role="switch" aria-label={'Mostrar ' + cardNames[key]} checked={shown} disabled={shown && shownBlocks.length === 1} onchange={() => toggleBlock(key)}/>
                    </li>
                {/each}
            </ul>
        </section>
    </div>
</div>

<style>
    .cabecera { gap:12px; }
    .fila { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
    .equipo { width:auto; flex:none; }
    .equipo button { display:inline-flex; align-items:center; gap:7px; }
    .explica { margin:0; font-size:13.5px; color:var(--ink-2); min-width:220px; }
    .explica b { color:var(--ink); }
    .restablecer { flex:none; gap:7px; }
    .acciones { display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:10px; align-self:center; }
    .acciones .btn { gap:8px; }
    .generales { display:grid; grid-template-columns:repeat(2,minmax(0,240px)) minmax(0,1fr); gap:10px 14px; align-items:end; padding-top:12px; border-top:1px solid var(--line); }
    .generales p { margin:0; align-self:center; }
    .columnas { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--gap); align-items:start; margin-top:var(--gap); }
    .col { display:grid; gap:var(--gap); min-width:0; }
    .col > .panel { gap:10px; }
    .cab { display:flex; align-items:center; gap:10px; }
    .cab h2 { margin:0; font-size:16px; }
    .secciones, .bloques { list-style:none; margin:0; padding:0; display:grid; }
    .secciones li { display:grid; gap:12px; padding:16px 0; border-top:1px solid var(--line); }
    .secciones li:first-child { border-top:0; padding-top:6px; }
    .sec { display:flex; align-items:center; gap:12px; }
    .ico { width:36px; height:36px; border-radius:10px; display:grid; place-items:center; flex:none; background:var(--surface-3); color:var(--ink-2); }
    .sec .grow, .bloques .grow { display:grid; gap:2px; min-width:0; }
    .sec b, .bloques b { font-size:14.5px; } .sec small, .bloques small { font-size:12.5px; }
    .oculta .ico, .oculta .sec b { opacity:.5; }
    .siempre { display:inline-flex; align-items:center; gap:5px; font-size:12.5px; color:var(--ink-3); flex:none; }
    .fichas { display:flex; flex-wrap:wrap; gap:8px; padding-left:48px; }
    .fichas.sin-sangria { padding-left:0; }
    .ficha { display:inline-flex; align-items:center; gap:6px; min-height:34px; padding:0 12px; border-radius:10px; border:1px solid var(--line-2); background:transparent; color:var(--ink-3); font:inherit; font-size:13px; cursor:pointer; text-decoration:line-through; }
    .ficha.on { text-decoration:none; color:var(--accent-ink); background:var(--accent-soft); border-color:color-mix(in srgb,var(--accent) 50%,transparent); }
    .ficha:disabled { opacity:.45; cursor:default; }
    .switch { appearance:none; width:46px; height:28px; flex:none; border-radius:99px; background:var(--surface-4); position:relative; cursor:pointer; transition:background .15s; margin:0; }
    .switch::after { content:''; position:absolute; top:3px; left:3px; width:22px; height:22px; border-radius:50%; background:#fff; transition:transform .15s; }
    .switch:checked { background:var(--accent); }
    .switch:checked::after { transform:translateX(18px); }
    .switch:disabled { opacity:.45; cursor:default; }
    .bloques li { display:flex; align-items:center; gap:10px; padding:10px 0; border-top:1px solid var(--line); background:var(--surface); }
    .bloques li:first-child { border-top:0; }
    .bloques li.apagado b { color:var(--ink-3); }
    .bloques li.sobre { box-shadow:inset 0 2px 0 var(--accent); }
    .asa { width:32px; height:40px; flex:none; display:grid; place-items:center; border:0; border-radius:8px; background:none; color:var(--ink-3); cursor:grab; }
    .asa:hover, .asa:focus-visible { color:var(--ink); background:var(--surface-3); }
    .barra { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:8px; }
    .fav { display:grid; justify-items:center; gap:3px; padding:10px 4px; border-radius:12px; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink); font:inherit; cursor:pointer; min-width:0; }
    .fav b { font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:100%; } .fav small { font-size:11px; color:var(--ink-3); }
    .fav.elegido { border-color:var(--accent); background:var(--accent-soft); }
    .fav.fijo { background:var(--brand-grad); color:var(--brand-ink); border-color:transparent; cursor:default; }
    .fav.fijo small { color:inherit; opacity:.8; }
    .col p { margin:0; }
    .telefonos { display:grid; grid-template-columns:repeat(2,minmax(0,190px)); justify-content:center; gap:18px; }
    .movil { aspect-ratio:9 / 17; border-radius:24px; border:5px solid var(--surface-4); background:var(--bg); display:flex; flex-direction:column; overflow:hidden; font-size:9px; }
    .m-top { display:flex; align-items:center; gap:5px; padding:10px 9px 6px; } .m-top b { flex:1; font-size:9.5px; }
    .m-cuerpo { flex:1; display:grid; grid-template-columns:1fr 1fr; align-content:start; gap:5px; padding:4px 8px; }
    .m-bloque { padding:9px 6px; border-radius:7px; background:var(--surface-2); border:1px solid var(--line); color:var(--ink-2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .m-bloque:first-child { grid-column:1 / -1; background:color-mix(in srgb,var(--accent) 16%,var(--surface-2)); color:var(--ink); }
    .m-mas { grid-column:1 / -1; color:var(--ink-3); text-align:center; }
    .m-barra { display:flex; justify-content:space-around; align-items:center; padding:6px 4px 9px; border-top:1px solid var(--line); background:var(--surface); }
    .m-barra span { display:grid; justify-items:center; gap:1px; font-size:7px; color:var(--ink-3); max-width:20%; overflow:hidden; }
    .m-barra span:first-child { color:var(--accent-ink); }
    .m-barra .m-casita { width:22px; height:22px; border-radius:50%; background:var(--brand-grad); color:var(--brand-ink); place-items:center; }
    .m-menu { list-style:none; margin:0; padding:4px 6px; display:grid; gap:2px; }
    .m-menu li { display:flex; align-items:center; gap:6px; padding:6px; border-radius:6px; color:var(--ink-2); }
    .m-menu li.actual { background:var(--accent-soft); color:var(--accent-ink); }
    .m-menu.pie { margin-top:auto; border-top:1px solid var(--line); padding-bottom:10px; }
    .leyendas { display:grid; grid-template-columns:repeat(2,minmax(0,190px)); justify-content:center; gap:18px; text-align:center; } .leyendas small { font-size:12px; color:var(--ink-3); }
    .pc { display:grid; grid-template-columns:minmax(0,200px) minmax(0,1fr); gap:16px; align-items:start; }
    .lateral { border:1px solid var(--line-2); border-radius:14px; background:var(--bg); padding:10px; display:grid; gap:8px; font-size:13px; }
    .l-logo { display:flex; align-items:center; gap:8px; padding:4px 6px 8px; } .l-logo span { width:20px; height:20px; border-radius:6px; background:var(--brand-grad); }
    .lateral ul { list-style:none; margin:0; padding:0; display:grid; gap:2px; }
    .lateral li { display:flex; align-items:center; gap:9px; padding:7px 8px; border-radius:8px; color:var(--ink-2); }
    .lateral li.actual { background:var(--accent-soft); color:var(--accent-ink); }
    .lateral .pie { padding-top:8px; border-top:1px solid var(--line); }
    @media (width < 1180px) { .acciones { grid-auto-flow:row; } .generales { grid-template-columns:repeat(2,minmax(0,1fr)); } .generales p { grid-column:1 / -1; } }
    @media (width < 1000px) { .columnas { grid-template-columns:minmax(0,1fr); } }
    @media (width < 820px) {
        .fila { gap:10px; }
        .equipo { flex:1 1 100%; } .equipo button { flex:1; justify-content:center; min-height:44px; }
        .acciones { justify-self:center; }
        .acciones .btn { min-height:44px; }
        .generales { grid-template-columns:minmax(0,1fr); }
        .fichas { padding-left:0; }
        .ficha { min-height:40px; }
        .secciones li { padding:18px 0; gap:14px; }
        .asa { width:40px; height:44px; }
        .telefonos, .leyendas { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
        .pc { grid-template-columns:minmax(0,1fr); }
        .barra { gap:6px; } .fav { padding:8px 2px; } .fav b { font-size:11px; }
        .m-bloque { white-space:normal; overflow-wrap:anywhere; padding:6px 5px; }
    }
</style>
