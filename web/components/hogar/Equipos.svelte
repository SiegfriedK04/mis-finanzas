<script module>
    import aire from '../../assets/devices/air-conditioner.png';
    import tv from '../../assets/devices/webos-tv.png';
    import ua8000 from '../../assets/devices/webos-tv-ua8000.png';
    import echo from '../../assets/devices/echo-dot.png';

    export function imagen(d) {
        if (d.serial) return echo;
        if (d.type === 'DEVICE_AIR_CONDITIONER') return aire;
        if (d.type === 'DEVICE_TV') return d.model?.includes('UA8000') ? ua8000 : tv;
    }
    export const activo = d => d.online && !/apagad|sin conexión/i.test(d.state);
    // Priorizar equipos en uso. Conservar el orden de los demás.
    export const ordenar = equipos => [...equipos].sort((a,b)=>Number(activo(b))-Number(activo(a)));
    export const modo = v => ({Enfriar:'Frío',Secar:'Seco'}[v] || v);
    export const velocidad = v => ({Baja:'Bajo',Media:'Medio',Alta:'Alto',Automática:'Auto'}[v] || v);
    export const lectura = (d, label) => d.readings?.find(r => r.label === label)?.value;
    export const grados = v => /^-?[\d.]+$/.test(String(v)) ? v + ' °C' : v;
    function resumen(d) {
        if (!activo(d)) return d.state;
        const objetivo = d.target || lectura(d, 'Temperatura objetivo') || d.actions?.find(a=>a.id==='temperature')?.value;
        return d.app || [modo(d.mode || lectura(d,'Modo')), grados(objetivo)].filter(Boolean).join(' · ') || d.state;
    }
</script>

<script>
    import { HousePlug, Pause, Play, Power } from '@lucide/svelte';
    let { equipos, actual = null, despertar = null, tocar, encender, ocupado = false } = $props();
</script>

<div class="equipos" class:franja={actual != null}>
    {#each ordenar(equipos) as d (d.serial ? 'echo:'+d.serial : d.id)}
        {@const encendido = activo(d)}
        {@const seleccionado = actual === (d.serial || d.id)}
        <article class:encendido class:seleccionado>
            <a href={'#dispositivos?' + (d.serial ? 'echo=' : 'equipo=') + encodeURIComponent(d.serial || d.id)}
                aria-current={seleccionado ? 'page' : undefined}>
                {#if imagen(d)}<img src={imagen(d)} alt="" width="240" height="124" loading="lazy" decoding="async" />{:else}<HousePlug size={40}/>{/if}
                <span>
                    <b>{d.name}</b>
                    <small>{despertar===d.id ? 'Encendiendo…' : resumen(d)}</small>
                    {#if actual == null}
                        <small>{d.serial ? d.track || d.model || 'Amazon Alexa' : d.type==='DEVICE_TV' ? 'LG webOS' : lectura(d,'Temperatura') ? 'Adentro ' + grados(lectura(d,'Temperatura')) : d.model || d.type_name}</small>
                    {/if}
                </span>
            </a>
            {#if actual == null}
                {#if d.serial && d.online}
                    <button class="btn" disabled={ocupado} aria-label={(d.playing?'Pausar ':'Reproducir ')+d.name} onclick={()=>tocar(d)}>
                        {#if d.playing}<Pause size={18}/>{:else}<Play size={18}/>{/if}
                    </button>
                {:else if d.actions?.some(a=>a.id==='power') || (d.remote && (d.online || d.wake_available))}
                    <button class="btn" disabled={ocupado || despertar===d.id} onclick={()=>encender(d)} aria-label={(encendido?'Apagar ':'Encender ')+d.name}><Power size={18}/></button>
                {/if}
            {/if}
        </article>
    {/each}
</div>

<style>
    /* tarjetas del mismo ancho y centradas en su grupo: sin huecos vacíos a la derecha */
    .equipos { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),340px)); justify-content:center; gap:14px; }
    article { position:relative; min-width:0; background:var(--surface); border:1px solid var(--line-2); border-radius:var(--radius); }
    .encendido { background:linear-gradient(145deg,var(--accent-soft),transparent 75%),var(--surface); border-color:color-mix(in srgb,var(--accent) 45%,var(--line)); }
    /* el borde al pasar el cursor solo con ratón: en el teléfono se quedaba pegado al hacer scroll */
    .seleccionado { border-color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent); }
    @media (hover: hover) { article:hover { border-color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent); } }
    a { display:flex; flex-direction:column; gap:10px; padding:16px; color:inherit; text-decoration:none; height:100%; border-radius:inherit; overflow-wrap:anywhere; }
    img { width:100%; height:124px; object-fit:contain; }
    article:not(.encendido) img { opacity:.55; }
    b, small { display:block; }
    b { font-size:17px; }
    small { color:var(--ink-3); }
    .encendido small:first-of-type { color:var(--accent-ink); }
    button { position:absolute; top:10px; right:10px; width:44px; height:44px; padding:0; }
    .encendido button { background:var(--accent); color:var(--brand-ink); }
    .franja { grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr)); gap:10px; }
    .franja article { border-radius:15px; background:var(--surface); }
    .franja article:not(.seleccionado) { border-color:var(--line-2); }
    @media (hover: hover) { .franja article:hover:not(.seleccionado) { border-color:var(--accent); } }
    .franja a { flex-direction:row; align-items:center; padding:10px 13px; min-height:72px; }
    .franja img { width:36%; height:48px; }
    .franja b { font-size:14px; }
    .franja small::before { content:''; display:inline-block; width:6px; height:6px; margin:0 5px 2px 0; border-radius:50%; background:var(--ink-3); }
    .franja .encendido small::before { background:var(--good); }
    @media(width < 820px) {
        .franja { display:none; }
        .equipos { grid-template-columns:repeat(auto-fit,minmax(min(100%,158px),1fr)); gap:10px; }
        a { padding:12px; }
        img { margin-top:26px; height:94px; }
        b { font-size:15px; }
    }
</style>
