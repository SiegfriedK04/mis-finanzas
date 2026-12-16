<script>
    import { Minus, Plus, SlidersHorizontal, Network, Thermometer, Wind, Snowflake, Droplet, Clock, Filter, Zap, Fan } from '@lucide/svelte';
    import { imagen, lectura, grados, modo, velocidad } from './Equipos.svelte';
    let { equipo, ocupado, confirmar } = $props();
    const ajustes = $derived(equipo.actions.filter(a=>a.control!=='button'));
    const temperatura = $derived(ajustes.find(a=>a.id==='temperature'));
    let cambios = $state({});
    const valor = a => cambios[a.id] ?? a.value;
    const pendientes = $derived(ajustes.filter(a=>valor(a)!==a.value).map(a=>({...a,value:valor(a)})));
    const nombres = { AIR_DRY:'Seco', DRY:'Seco', COOL:'Frío', FAN:'Ventilador', HEAT:'Calor', LOW:'Bajo', MID:'Medio', HIGH:'Alto', AUTO:'Auto', ON:'Sí', OFF:'No', VERTICAL:'Vertical', HORIZONTAL:'Horizontal', FIXED:'Fija' };
    const iconos = { Temperatura:Thermometer, 'Temperatura objetivo':Thermometer, Humedad:Droplet, Modo:Snowflake, Ventilador:Fan, Oscilación:Wind, 'Filtro restante':Filter, 'Horas restantes':Clock, Consumo:Zap };
    function ajustar(signo) {
        const {min,max,step} = temperatura;
        cambios.temperature = Math.max(min,Math.min(max,Number((Number(valor(temperatura))+signo*step).toFixed(2))));
    }
</script>

<div class="aire">
    <section class="panel principal">
        <div class="visual">
            {#if imagen(equipo)}<img src={imagen(equipo)} alt={equipo.type_name} width="300" height="164" loading="lazy" decoding="async"/>{/if}
            <div class="row">
                {#if lectura(equipo,'Modo')}<span class="chip"><Snowflake size={15}/>{modo(lectura(equipo,'Modo'))}</span>{/if}
                {#if lectura(equipo,'Ventilador')}<span class="chip"><Fan size={15}/>Ventilador {velocidad(lectura(equipo,'Ventilador')).toLowerCase()}</span>{/if}
                {#if equipo.model}<span class="muted small">{equipo.model}</span>{/if}
            </div>
        </div>
        <div class="valor">
            {#if temperatura}
                <div class="ajuste">
                    <button class="btn" aria-label="Bajar temperatura" disabled={ocupado || valor(temperatura)<=temperatura.min} onclick={()=>ajustar(-1)}><Minus/></button>
                    <strong aria-live="polite">{valor(temperatura)}<small>°C</small></strong>
                    <button class="btn" aria-label="Subir temperatura" disabled={ocupado || valor(temperatura)>=temperatura.max} onclick={()=>ajustar(1)}><Plus/></button>
                </div>
            {:else}<b>{equipo.type_name} · {equipo.state}</b>{/if}
            {#if lectura(equipo,'Temperatura')}<small class="muted">Adentro {grados(lectura(equipo,'Temperatura'))}</small>{/if}
        </div>
        {#if ajustes.length}
            <button class="btn primary aplicar" disabled={ocupado || !pendientes.length} onclick={()=>confirmar(equipo,pendientes)}>Aplicar</button>
        {/if}
    </section>
    {#if equipo.actions.some(a=>a.id!=='temperature' && a.id!=='power')}
        <section class="panel opciones">
            <header><SlidersHorizontal size={19}/><div><h2>Modo y ventilador</h2><small class="muted">Se aplican al tocar Aplicar</small></div></header>
            {#each equipo.actions.filter(a=>a.id!=='temperature' && a.id!=='power') as a}
                {#if a.control==='button'}
                    <button class="btn" disabled={ocupado} onclick={()=>confirmar(equipo,[a])}>{a.label}</button>
                {:else if a.control==='number'}
                    <label class="field">{a.label}<input type="number" min={a.min} max={a.max} step={a.step} value={valor(a)} onchange={e=>{if(e.currentTarget.reportValidity()) cambios[a.id]=e.currentTarget.valueAsNumber}} required/></label>
                {:else}
                    <div>
                        <div class="eyebrow">{a.label}</div>
                        <div class="seg">
                            {#each a.options as opcion}
                                <button class:on={valor(a)===opcion} aria-pressed={valor(a)===opcion} disabled={ocupado} onclick={()=>cambios[a.id]=opcion}>
                                    {nombres[opcion] || String(opcion).replaceAll('_',' ')}
                                </button>
                            {/each}
                        </div>
                    </div>
                {/if}
            {/each}
        </section>
    {/if}
    <section class="panel lecturas">
        <header><Network size={18}/><h2>Todo lo que reporta ThinQ</h2></header>
        <div class="datos">
            {#each equipo.readings as dato}
                {@const Icon = iconos[dato.label] || Network}
                <div class="tile"><Icon size={17}/><div><small class="muted">{dato.label==='Temperatura'?'Adentro':dato.label==='Temperatura objetivo'?'Objetivo':dato.label}</small><b>{dato.label.startsWith('Temperatura') ? grados(dato.value) : dato.label==='Modo'?modo(dato.value):dato.label==='Ventilador'?velocidad(dato.value):dato.value}</b></div></div>
            {:else}<p class="muted">No hay lecturas disponibles.</p>{/each}
        </div>
    </section>
</div>

<style>
    .aire { display:grid; gap:16px; grid-template-columns:minmax(0,2.05fr) minmax(0,1fr); overflow-wrap:anywhere; }
    .principal { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-content:center; gap:14px 28px; background:linear-gradient(155deg,var(--accent-soft),transparent 60%),var(--surface); border-color:color-mix(in srgb,var(--accent) 50%,var(--line)); }
    .principal:only-of-type,.principal:not(:has(+ .opciones)),.lecturas { grid-column:1/-1; }
    .visual { grid-row:span 2; align-self:center; }
    img { width:100%; height:164px; object-fit:contain; }
    .valor { text-align:center; align-self:end; container-type:inline-size; }
    .ajuste { display:flex; align-items:center; justify-content:space-between; gap:4px; }
    .ajuste button { width:clamp(44px,18cqw,54px); height:clamp(44px,18cqw,54px); padding:0; }
    strong { font-size:min(22cqw,72px); letter-spacing:-.05em; line-height:1.2; }
    strong small { font-size:.42em; margin-left:4px; color:var(--ink-2); }
    .aplicar { min-height:46px; align-self:start; }
    .seg { margin-top:5px; width:100%; flex-wrap:wrap; border-radius:20px; }
    .opciones .seg button { flex:1 1 auto; padding-inline:7px; white-space:normal; overflow-wrap:normal; font-size:13.5px; }
    .panel { border-radius:20px; border-color:var(--line-2); }
    .chip { padding:7px 12px; font-size:13px; }
    .opciones .seg .on { font-weight:600; }
    .opciones header :global(svg),.lecturas header :global(svg) { width:34px; height:34px; padding:8px; border-radius:10px; background:var(--accent-soft); }
    .opciones header :global(svg) { color:var(--good-ink); background:color-mix(in srgb,var(--good) 15%,transparent); }
    .datos { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr)); gap:8px; }
    .tile { display:flex; align-items:center; gap:10px; padding:10px 12px; }
    .tile b { display:block; }
    .tile :global(svg),header :global(svg) { color:var(--accent-ink); flex:none; }
    @media(width < 1190px) {
        .aire { grid-template-columns:minmax(0,1fr); }
    }
    @media(width < 820px) {
        .aire { background:var(--surface); border-radius:var(--radius); gap:0; }
        .visual { border-radius:var(--radius) var(--radius) 0 0; }
        .principal { display:contents; }
        .visual,.valor { padding:12px 16px; }
        .visual { background:linear-gradient(155deg,var(--accent-soft),transparent); }
        .visual .row,.opciones header { display:none; }
        img { height:142px; display:block; }
        .valor { padding-block:0 6px; }
        .ajuste { padding-inline:14px; }
        strong { font-size:min(20cqw,56px); }
        .opciones .seg button { padding-inline:4px; }
        .lecturas header { padding-block:14px 4px; border-top:1px solid var(--line); }
        .lecturas .tile { line-height:1.25; min-height:63px; }
        .opciones { border:0; }
        .aplicar { order:2; margin:0 16px 16px; }
        .lecturas { order:3; padding:16px 0; background:var(--bg); border:0; border-radius:0; }
        .datos { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .tile { padding:10px; }
    }
</style>
