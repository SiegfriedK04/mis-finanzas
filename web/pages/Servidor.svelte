<script>
    import { onMount } from 'svelte';
    import { Cpu, Monitor, Thermometer, MemoryStick, HardDrive, Battery, Laptop, RotateCw } from '@lucide/svelte';
    import Head from '../components/Head.svelte';
    import { api, post, toast } from '../lib/api.svelte.js';

    let { secciones } = $props();
    let data = $state(), error = $state(''), reiniciando = $state('');
    // Respaldo de la base, reinicio y espera hasta que la app vuelve a responder; después se recarga la página.
    async function reiniciar() {
        if (!confirm('¿Reiniciar Casita? Primero se hace un respaldo de la base. La app no responde por unos 15 segundos, también en el otro teléfono.')) return;
        reiniciando = 'Haciendo el respaldo…';
        try { await post('/api/sistema/reiniciar', { confirmed: true }); }
        catch (e) { reiniciando = ''; return toast(e.message, true); }
        reiniciando = 'Reiniciando… vuelve en unos segundos.';
        await new Promise(r => setTimeout(r, 6000));
        for (let i = 0; i < 40; i++) {
            const ok = await fetch('/api/auth/state', { cache: 'no-store' }).then(r => r.ok).catch(() => false);
            if (ok) return location.reload();
            await new Promise(r => setTimeout(r, 1500));
        }
        reiniciando = 'La app tarda en volver. Si no responde en unos minutos, hay que abrirla en la laptop.';
    }
    const gb = bytes => (bytes / 1024**3).toFixed(1) + ' GB';
    const value = (n, unit=' %') => n == null ? '—' : n + unit;
    const date = ts => new Date(ts).toLocaleString('es-PA',{timeZone:'America/Panama',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});   // «13 dic, 2:19 p. m.»
    const elapsed = seconds => Math.floor(seconds/3600)+' h '+Math.floor(seconds/60%60)+' min';
    const color = n => n == null ? 'var(--ink-3)' : n < 70 ? 'var(--good-ink)' : n < 85 ? 'var(--warn-ink)' : 'var(--crit-ink)';
    function trace(key) {
        let previous;
        return data.history.map(p => {
            if (p[key] == null) return '';
            const cmd = previous != null && p.ts-previous < 60000 ? 'L' : 'M';
            previous = p.ts;
            return cmd + (240-(data.ts-p.ts)/30000) + ' ' + (102-p[key]);
        }).join(' ');
    }
    onMount(() => {
        async function load() {
            if (document.hidden) return;
            try { data = await api('/api/sistema'); error = ''; }
            catch { error = 'No se pudo actualizar el equipo.'; }
        }
        load();
        const timer = setInterval(load,30000);
        document.addEventListener('visibilitychange',load);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange',load); };
    });
</script>

<Head title="Servidor" eyebrow={data ? data.system.name+' · '+date(data.ts) : 'ESTADO'}>{@render secciones()}</Head>
{#if error}<p role="alert">{error}</p>{/if}
<!-- siempre visible, aunque la lectura del equipo tarde o falle: es la forma de reiniciar desde el teléfono -->
<section class="panel reinicio" class:pendiente={data?.pendiente}>
    <span class="grow"><b>{data?.pendiente ? 'Hay cambios del servidor sin aplicar' : (data ? 'Casita está al día' : 'Reiniciar Casita')}</b>
        <small>{reiniciando || (data?.pendiente ? 'Se aplican al reiniciar. Antes se hace un respaldo de la base.' : 'Reiniciar solo hace falta si algo deja de responder o hay cambios nuevos.')}</small></span>
    <button class="btn" class:primary={data?.pendiente} disabled={!!reiniciando} onclick={reiniciar}><RotateCw size={16}/>Reiniciar Casita</button>
</section>
{#snippet chart(key)}
    <div class="trend">
        <svg viewBox="0 0 241 104" preserveAspectRatio="none" aria-hidden="true">
            <path d={trace(key)} fill="none" stroke="var(--accent-ink)" stroke-width="2" vector-effect="non-scaling-stroke"/>
            {#if data.history.at(-1)?.[key] != null}<circle cx="239" cy={102-data.history.at(-1)[key]} r="2" fill="var(--accent-ink)"/>{/if}
        </svg>
        <small>Hace 2 h</small><small>Ahora</small>
    </div>
{/snippet}
{#if data}
    {@const {cpu,gpu,memory,battery,system} = data}
    <div class="equipment">
        <section class="panel">
            <h2><Cpu size={19}/> Procesador</h2>
            <strong>{value(cpu.usage)}</strong>
            <span>{cpu.model}</span><small>{cpu.cores} núcleos lógicos · {cpu.speed} MHz</small>
            {@render chart('cpu')}
        </section>
        <section class="panel">
            <h2><Monitor size={19}/> Tarjeta gráfica</h2>
            <strong>{value(gpu.usage)}</strong>
            <span>{gpu.name || 'Gráficos de Windows'}</span>
            {#if gpu.name}<small>{gpu.used ?? '—'} de {gpu.total ?? '—'} MB · {value(gpu.temperature,' °C')} · {value(gpu.watts,' W')}</small>{/if}
            {@render chart('gpu')}
        </section>
        <section class="panel">
            <h2><MemoryStick size={19}/> Memoria</h2>
            <strong>{Math.round(memory.used/memory.total*100)} %</strong>
            <span>{gb(memory.used)} de {gb(memory.total)}</span><small>{gb(memory.free)} libres</small>
            {@render chart('memory')}
        </section>
        <section class="panel">
            <h2><Thermometer size={19}/> Temperatura</h2>
            {#each [[data.sensors[0]?.Name==='ACPI'?'Zona térmica del equipo':'Procesador',data.temperatura],['Tarjeta gráfica',gpu.temperature]] as [name,temp]}
                <div class="line">{name}<b style:color={color(temp)}>{value(temp,' °C')}</b></div>
            {/each}
            {#if data.note}<small>{data.note}</small>{/if}
            {#if data.sensors.length>1}
                <details><summary>Ver sensores</summary>
                    {#each data.sensors as sensor,i}<div class="line">Sensor {i+1}<b style:color={color(sensor.Value)}>{sensor.Value} °C</b></div>{/each}
                </details>
            {/if}
        </section>
        <section class="panel">
            <h2><HardDrive size={19}/> Almacenamiento</h2>
            {#each data.disks as d}
                <div class="line"><b>{d.drive.slice(0,2)}</b>{d.error || gb(d.free)+' libres de '+gb(d.total)}</div>
                {#if !d.error}
                    <progress aria-label={'Espacio usado en '+d.drive} max={d.total} value={d.total-d.free}
                        style:accent-color={d.stopped?'var(--crit)':d.low?'var(--warn)':'var(--accent)'}></progress>
                    {#if d.low}<small style:color={d.stopped?'var(--crit-ink)':'var(--warn-ink)'}>{d.stopped?'Menos de 15 GB. Descargas en pausa.':'Menos de 30 GB. Las descargas se pausan al bajar de 15 GB.'}</small>{/if}
                {/if}
            {/each}
        </section>
        <section class="panel">
            <h2><Battery size={19}/> Batería</h2>
            <strong>{value(battery?.percent)}</strong>
            <span>{battery?.plugged == null ? 'Corriente sin datos' : battery.plugged ? 'Enchufada' : 'Usando la batería'}</span>
            {#if battery?.minutes != null}<small>Quedan {elapsed(battery.minutes*60)}</small>{/if}
        </section>
        <section class="panel">
            <h2><Laptop size={19}/> Sistema</h2>
            <b>{system.windows} · {system.version}</b>
            <span>Encendido desde {date(system.boot)} · {elapsed(system.uptime)}</span>
            <span>App desde {date(system.started)} · {elapsed(system.app)}</span>
            <small>Memoria de la app · {Math.round(system.rss/1024**2)} MB</small>
        </section>
    </div>
{:else if !error}<p class="muted">Leyendo el equipo…</p>{/if}

<style>
    .reinicio{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:0 0 16px}
    .reinicio .grow{display:grid;gap:2px;min-width:min(100%,240px);flex:1}
    .reinicio.pendiente{border-color:color-mix(in srgb,var(--warn) 45%,transparent)}
    .reinicio .btn{min-height:44px;gap:8px}
    @media(max-width:700px){.reinicio .btn{width:100%;justify-content:center}}
    .equipment{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
    .equipment section{display:flex;flex-direction:column;gap:10px;margin:0;overflow-wrap:anywhere}
    h2,.line,.trend{display:flex;align-items:center;gap:8px}
    h2{font-size:1rem;margin:0 0 6px}
    h2 :global(svg){color:var(--accent-ink)}
    strong{font-size:2rem;line-height:1.15;font-variant-numeric:tabular-nums}
    small,summary{color:var(--ink-2);line-height:1.5}
    .line,.trend{justify-content:space-between;font-size:.9rem}
    .trend{margin-top:auto;flex-wrap:wrap}
    .trend svg{width:100%;height:50px;border-bottom:1px solid var(--line-2)}
    progress{width:100%;height:9px}
    @media(max-width:1100px){.equipment{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:700px){.equipment{grid-template-columns:1fr}}
</style>
