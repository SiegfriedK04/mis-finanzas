<script>
    import { onMount } from 'svelte';
    import { Cpu, Monitor, Thermometer, MemoryStick, HardDrive, Battery, Laptop, RotateCw, ChartLine, CalendarClock, Layers, TrendingUp, RefreshCw, Gauge, BookOpenCheck } from '@lucide/svelte';
    import Head from '../components/Head.svelte';
    import ConfirmDialog from '../components/ConfirmDialog.svelte';
    import Linea from '../components/graficas/Linea.svelte';
    import MapaHoras from '../components/graficas/MapaHoras.svelte';
    import { api, post, toast, session } from '../lib/api.svelte.js';

    let { secciones } = $props();
    let data = $state(), error = $state(''), reiniciando = $state('');
    // confirmaciones con el diálogo de Casita, no con la ventana del navegador
    let confirmarReinicio = $state(false), confirmarOptimizar = $state('');
    let rango = $state('vivo'), hist = $state(null), cargandoHist = $state(false), patronDe = $state('cpu');
    const RANGOS = [['vivo', '2 h'], ['24h', '24 h'], ['7d', '7 días'], ['30d', '30 días']];
    // Respaldo de la base, reinicio y espera hasta que la app vuelve a responder; después se recarga la página.
    async function reiniciar() {
        confirmarReinicio = false;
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
    // Probar Casita (solo administrador): «comprobar» solo lee; «equipos» manda órdenes reversibles a los equipos reales.
    let prueba = $state({ corriendo: false, resultado: null, error: '', confirmando: false });
    async function probarCasita(modo) {
        if (prueba.corriendo) return;
        prueba = { corriendo: true, resultado: null, error: '', confirmando: false };
        try { prueba.resultado = await post('/api/asistente/probar', { modo }); }
        catch (e) { prueba.error = e.message || 'No se pudo probar a Casita.'; }
        prueba.corriendo = false;
    }
    const marcaPaso = ok => ok === true ? '✓' : ok === false ? '✗' : '—';
    // total y libre pueden venir en bytes o en MB: un total de más de un millón solo cabe en bytes.
    const aMB = v => (v > 1e6 ? v / 1048576 : v);
    const memLibreGB = $derived(mem ? aMB(mem.libre) / 1024 : 0), memTotalGB = $derived(mem ? aMB(mem.total) / 1024 : 0);
    const gbTxt = v => v.toLocaleString('es-PA', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' GB';
    // Optimizar memoria (solo administrador). Sin sondeo: se lee al abrir y con el botón de recargar. Si la ruta da 404/403, no se muestra.
    const MARCADAS = ['spotify-overlay', 'xbox-gamebar', 'widgets'];
    let mem = $state(null), cargandoMem = $state(false), optimizando = $state(false), marcadas = $state([]), apagarVoz = $state(false);
    async function cargarMem(manual = false) {
        if (!session.admin) return;
        cargandoMem = true;
        try {
            mem = await api('/api/sistema/memoria');
            const ids = (mem.apps || []).filter(a => a.cerrable !== false).map(a => a.id);
            marcadas = marcadas.length && manual ? marcadas.filter(id => ids.includes(id)) : ids.filter(id => MARCADAS.includes(id));
        } catch { if (manual && mem) toast('No se pudo leer la memoria.', true); else mem = null; }
        cargandoMem = false;
    }
    function alternar(id, on) { marcadas = on ? [...marcadas.filter(x => x !== id), id] : marcadas.filter(x => x !== id); }
    function pedirOptimizar() {
        const nombres = (mem?.apps || []).filter(a => marcadas.includes(a.id)).map(a => a.nombre);
        const frase = nombres.length ? 'Se cerrarán: ' + nombres.join(', ') + (apagarVoz ? ' y la voz se apagará hasta que se use' : '') + '. ¿Seguir?'
            : 'La voz se apagará hasta que se use. ¿Seguir?';
        if (!nombres.length && !apagarVoz) return toast('Marca algo para cerrar.', true);
        confirmarOptimizar = frase;
    }
    async function optimizar() {
        confirmarOptimizar = '';
        optimizando = true;
        try {
            const r = await post('/api/sistema/optimizar', { apps: marcadas, voz: apagarVoz });
            const mbLiberados = Math.max(0, Math.round(aMB(r.libreDespues ?? 0) - aMB(r.libreAntes ?? 0)));
            toast('Se liberaron ' + mbLiberados.toLocaleString('es-PA') + ' MB' + (r.errores?.length ? ' · ' + r.errores.length + ' no se pudieron cerrar' : '') + '.', !!r.errores?.length && !mbLiberados);
            await cargarMem(false);
        } catch (e) { toast(e.message || 'No se pudo optimizar.', true); }
        optimizando = false;
    }
    // Cobertura del vocabulario (solo administrador). Sin sondeo: al abrir y con el botón. Si la ruta da 404/403, no se muestra.
    let cob = $state(null), cargandoCob = $state(false);
    async function cargarCobertura(manual = false) {
        if (!session.admin) return;
        cargandoCob = true;
        try { cob = await api('/api/asistente/cobertura'); }
        catch { if (manual && cob) toast('No se pudo leer la cobertura.', true); else cob = null; }
        cargandoCob = false;
    }
    const pct = v => Math.round(Number(v) || 0).toLocaleString('es-PA');
    const gb = bytes =>(bytes / 1024**3).toFixed(1) + ' GB';
    const value = (n, unit=' %') => n == null ? '—' : n + unit;
    const date = ts => new Date(ts).toLocaleString('es-PA',{timeZone:'America/Panama',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});   // «13 dic, 2:19 p. m.»
    const elapsed = seconds => Math.floor(seconds/3600)+' h '+Math.floor(seconds/60%60)+' min';
    const color = n => n == null ? 'var(--ink-3)' : n < 70 ? 'var(--good-ink)' : n < 85 ? 'var(--warn-ink)' : 'var(--crit-ink)';
    const num = v => v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('es-PA');

    // «2 h» sale de la memoria del servidor (una lectura cada 30 s); los demás periodos, de la base (cada 5 min).
    const vivo = $derived(data ? { desde: data.ts - 7200000, hasta: data.ts, paso: 120000,
        puntos: data.history.map(p => ({ ts: p.ts, cpu: p.cpu, memory: p.memory, gpu: p.gpu, temp: p.temperatura })) } : null);
    const serie = $derived(rango === 'vivo' ? vivo : hist?.rango === rango ? hist : null);
    function resumenDe(key) {
        if (rango !== 'vivo') return serie?.resumen?.[key];
        const vs = (vivo?.puntos || []).map(p => p[key]).filter(v => v != null);
        return vs.length ? { prom: vs.reduce((a, b) => a + b, 0) / vs.length, max: Math.max(...vs), min: Math.min(...vs) } : null;
    }
    const tiene = key => (serie?.puntos || []).some(p => p[key] != null);
    const GRAFICAS = [
        { id: 'uso', titulo: 'Procesador y memoria', icono: Cpu, unidad: ' %', max: 100,
          series: [{ key: 'cpu', nombre: 'Procesador', color: 'var(--serie-1)', banda: 'cpuMax' }, { key: 'memory', nombre: 'Memoria', color: 'var(--serie-2)' }] },
        { id: 'temp', titulo: 'Temperatura', icono: Thermometer, unidad: ' °C',
          series: [{ key: 'temp', nombre: 'Procesador', color: 'var(--serie-1)', banda: 'tempMax' }, { key: 'gpu_temp', nombre: 'Tarjeta gráfica', color: 'var(--serie-2)' }] },
        { id: 'gpu', titulo: 'Tarjeta gráfica', icono: Monitor, unidad: ' %', max: 100, series: [{ key: 'gpu', nombre: 'Uso', color: 'var(--serie-1)', banda: 'gpuMax' }] },
        { id: 'app', titulo: 'Memoria que usa Casita', icono: MemoryStick, unidad: ' MB', soloBase: true, series: [{ key: 'app_mb', nombre: 'Casita', color: 'var(--serie-1)', banda: 'app_mbMax' }] },
        { id: 'disco', titulo: 'Espacio libre', icono: HardDrive, unidad: ' GB', soloBase: true, series: [{ key: 'disk_free', nombre: 'Libre', color: 'var(--serie-1)' }] },
        { id: 'bateria', titulo: 'Batería', icono: Battery, unidad: ' %', max: 100, soloBase: true, series: [{ key: 'battery', nombre: 'Carga', color: 'var(--serie-1)' }] },
    ];
    const visibles = $derived(GRAFICAS.filter(g => !(g.soloBase && rango === 'vivo')).map(g => ({ ...g, series: g.series.filter(s => tiene(s.key)) }))
        .filter(g => g.series.length || g.id === 'uso'));
    const PATRONES = [['cpu', 'Procesador', ' %'], ['memory', 'Memoria', ' %'], ['temp', 'Temperatura', ' °C']];
    // el patrón sale de las últimas 2 semanas, sin importar el periodo elegido
    let patron = $state(null);

    async function cargarHist(r = rango) {
        if (r === 'vivo' && patron) return;
        cargandoHist = true;
        try {
            const h = await api('/api/sistema/historial?rango=' + (r === 'vivo' ? '24h' : r));
            patron = h.patron;
            if (r !== 'vivo') hist = h;
        } catch { if (r !== 'vivo') toast('No se pudo leer el historial.', true); }
        finally { cargandoHist = false; }
    }
    function elegir(r) { rango = r; cargarHist(r); cargarProcesos(); }

    // Memoria por programa (muestra cada 5 min). Un programa que crece mucho en el periodo puede tener una fuga.
    let procs = $state(null), cargandoProcs = $state(false);
    async function cargarProcesos(fresco = false) {
        cargandoProcs = true;
        try { procs = await api('/api/sistema/procesos?rango=' + (rango === 'vivo' ? '24h' : rango) + (fresco ? '&fresco=1' : '')); }
        catch { if (fresco) toast('No se pudo leer la memoria de los programas.', true); }
        finally { cargandoProcs = false; }
    }
    const serieDe = nombre => procs?.series?.find(x => x.nombre === nombre)?.puntos || [];
    function mini(puntos) {
        const vs = puntos.map(p => p.mb), max = Math.max(...vs), min = Math.min(...vs), t0 = puntos[0]?.ts, t1 = puntos.at(-1)?.ts;
        if (puntos.length < 2 || t1 === t0) return '';
        return puntos.map((p, i) => (i ? 'L' : 'M') + (2 + 116 * (p.ts - t0) / (t1 - t0)).toFixed(1) + ' ' + (26 - 22 * (max > min ? (p.mb - min) / (max - min) : .5)).toFixed(1)).join(' ');
    }
    function crecio(puntos) {
        if (puntos.length < 4) return null;
        const a = puntos[0].mb, b = puntos.at(-1).mb;
        return b - a > 250 && b > a * 1.3 ? Math.round(b - a) : null;
    }
    const mbTxt = mb => mb >= 1024 ? (mb / 1024).toLocaleString('es-PA', { maximumFractionDigits: 1 }) + ' GB' : Math.round(mb) + ' MB';
    onMount(() => {
        async function load() {
            if (document.hidden) return;
            try { data = await api('/api/sistema'); error = ''; }
            catch { error = 'No se pudo actualizar el equipo.'; }
        }
        load();
        cargarMem();
        cargarCobertura();
        cargarHist();
        cargarProcesos();
        const timer = setInterval(load,30000);
        const lento = setInterval(() => { if (document.hidden) return; if (rango !== 'vivo') cargarHist(); cargarProcesos(); }, 300000);
        document.addEventListener('visibilitychange',load);
        return () => { clearInterval(timer); clearInterval(lento); document.removeEventListener('visibilitychange',load); };
    });
</script>

<Head title="Servidor" eyebrow={data ? data.system.name+' · '+date(data.ts) : 'ESTADO'}>{@render secciones()}</Head>
{#if error}<p role="alert">{error}</p>{/if}
<!-- siempre visible, aunque la lectura del equipo tarde o falle: es la forma de reiniciar desde el teléfono -->
<section class="panel reinicio" class:pendiente={data?.pendiente}>
    <span class="grow"><b>{data?.pendiente ? 'Hay cambios del servidor sin aplicar' : (data ? 'Casita está al día' : 'Reiniciar Casita')}</b>
        <small>{reiniciando || (data?.pendiente ? 'Se aplican al reiniciar. Antes se hace un respaldo de la base.' : 'Reiniciar solo hace falta si algo deja de responder o hay cambios nuevos.')}</small></span>
    <button class="btn" class:primary={data?.pendiente} disabled={!!reiniciando} onclick={() => { confirmarReinicio = true; }}><RotateCw size={16}/>Reiniciar Casita</button>
</section>
{#if session.admin}
    <section class="panel prueba" aria-labelledby="prueba-t">
        <span class="grow"><b id="prueba-t">Probar Casita</b>
            <small>Revisa Alexa, Spotify, LG, la TV y la voz sin cambiar nada.</small></span>
        <div class="botones">
            <button class="btn" disabled={prueba.corriendo} onclick={() => probarCasita('comprobar')}>Comprobar</button>
            <button class="btn" disabled={prueba.corriendo} onclick={() => prueba.confirmando = true}>Probar equipos reales</button>
        </div>
        {#if prueba.corriendo}<p class="muted small" role="status">Probando… hasta 1 minuto</p>{/if}
        {#if prueba.error}<p role="alert" class="small">{prueba.error}</p>{/if}
        {#if prueba.resultado}
            <ul class="pasos" aria-label="Resultado de la prueba">
                {#each prueba.resultado.pasos ?? [] as paso (paso.id)}
                    <li class:mal={paso.ok === false}><span class="marca" aria-label={paso.ok === true ? 'Bien' : paso.ok === false ? 'Falló' : 'No aplica'}>{marcaPaso(paso.ok)}</span>
                        <span class="det"><b>{paso.nombre}</b> <small class="muted">{paso.ms ?? 0} ms</small>{#if paso.detalle}<small class="muted">{paso.detalle}</small>{/if}</span></li>
                {/each}
            </ul>
            {#if prueba.resultado.foto}<p class="muted small">Foto de la casa actualizada</p>{/if}
        {/if}
    </section>
    {#if prueba.confirmando}
        <ConfirmDialog title="Probar equipos reales" text="Casita va a cambiar el ventilador de Ultron, el volumen de la TV y de la Echo, y pausar la música un momento. Todo vuelve a como estaba." confirmLabel="Probar" onclose={() => { prueba.confirmando = false; }} onconfirm={() => probarCasita('equipos')} />
    {/if}
{/if}
{#if data?.recuperado}
    <p class="panel recuperado" role="status"><b>Se recuperó sola el {date(data.recuperado)}.</b> Casita se había apagado (por ejemplo, porque la laptop se quedó sin memoria) y el vigilante la volvió a abrir.</p>
{/if}
{#if data}
    {@const {cpu,gpu,memory,battery,system} = data}
    <div class="equipment">
        <section class="panel">
            <h2><Cpu size={19}/> Procesador</h2>
            <strong>{value(cpu.usage)}</strong>
            <span>{cpu.model}</span><small>{cpu.cores} núcleos lógicos · {cpu.speed} MHz</small>
        </section>
        <section class="panel">
            <h2><Monitor size={19}/> Tarjeta gráfica</h2>
            <strong>{value(gpu.usage)}</strong>
            <span>{gpu.name || 'Gráficos de Windows'}</span>
            {#if gpu.name}<small>{gpu.used ?? '—'} de {gpu.total ?? '—'} MB · {value(gpu.temperature,' °C')} · {value(gpu.watts,' W')}</small>{/if}
        </section>
        <section class="panel">
            <h2><MemoryStick size={19}/> Memoria</h2>
            <strong>{Math.round(memory.used/memory.total*100)} %</strong>
            <span>{gb(memory.used)} de {gb(memory.total)}</span><small>{gb(memory.free)} libres</small>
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

    {#if session.admin && mem}
        <section class="panel hist optimizar" aria-labelledby="opt-t">
            <div class="cab">
                <h2 id="opt-t"><Gauge size={19}/> Optimizar memoria</h2>
                <button class="btn ghost" disabled={cargandoMem || optimizando} onclick={() => cargarMem(true)}><RefreshCw size={15}/>{cargandoMem ? 'Leyendo…' : 'Recargar'}</button>
            </div>
            <div class="libre">
                <b>{gbTxt(memLibreGB)} libres de {gbTxt(memTotalGB)}</b>
                <progress aria-label="Memoria libre" max={memTotalGB || 1} value={memLibreGB}
                    style:accent-color={memLibreGB < 1.5 ? 'var(--warn)' : 'var(--accent)'}></progress>
                {#if memLibreGB < 1.5}<small style="color:var(--warn-ink)">Queda poca memoria libre. Cerrar algo de la lista ayuda.</small>{/if}
            </div>
            {#if mem.casita?.length}
                <div><h3>Casita usa</h3>
                    {#each mem.casita as c (c.id)}<div class="line fila"><span>{c.nombre}</span><b>{mbTxt(c.mb)}</b></div>{/each}</div>
            {/if}
            <div><h3>Se pueden cerrar</h3>
                {#each mem.apps || [] as a (a.id)}
                    <label class="casilla" class:off={a.cerrable === false}>
                        <input type="checkbox" checked={marcadas.includes(a.id)} disabled={a.cerrable === false || optimizando} onchange={(e) => alternar(a.id, e.currentTarget.checked)} />
                        <span><b>{a.nombre}</b> · {mbTxt(a.mb)}{#if a.nota}<small>{a.nota}</small>{/if}</span>
                    </label>
                {:else}<p class="muted nota">Ninguno de estos programas está abierto.</p>{/each}
                <label class="casilla">
                    <input type="checkbox" bind:checked={apagarVoz} disabled={optimizando} />
                    <span><b>Apagar la voz hasta que se use</b><small>Se vuelve a abrir sola la próxima vez que se dicte o se hable.</small></span>
                </label>
            </div>
            <button class="btn primary" disabled={optimizando || (!marcadas.length && !apagarVoz)} onclick={pedirOptimizar}><Gauge size={16}/>{optimizando ? 'Optimizando…' : 'Optimizar'}</button>
            {#if mem.otros?.length}
                <details><summary>Otros programas</summary>
                    <p class="muted otros">{#each mem.otros as o, i}{o.nombre} {mbTxt(o.mb)}{i < mem.otros.length - 1 ? ' · ' : ''}{/each}</p>
                    <small>Solo informativo: Casita no los cierra.</small>
                </details>
            {/if}
        </section>
    {/if}

    {#if session.admin && cob}
        <section class="panel hist cobertura" aria-labelledby="cob-t">
            <div class="cab">
                <h2 id="cob-t"><BookOpenCheck size={19}/> Cobertura del vocabulario</h2>
                <button class="btn ghost" disabled={cargandoCob} onclick={() => cargarCobertura(true)}><RefreshCw size={15}/>{cargandoCob ? 'Leyendo…' : 'Recargar'}</button>
            </div>
            <div class="libre">
                <b>Casita entiende el {pct(cob.porcentaje)} % de las frases de prueba</b>
                <progress aria-label="Frases de prueba que Casita entiende" max="100" value={Number(cob.porcentaje) || 0}></progress>
                <small>{cob.acertadas ?? 0} de {cob.total ?? 0} frases</small>
            </div>
            {#if cob.semana}
                <p class="nota">Esta semana: Reglas {cob.semana.reglas ?? 0} · Clasificador {cob.semana.clasificador ?? 0} · Otro modelo {cob.semana.respaldo ?? 0}</p>
            {/if}
            {#if cob.porIntencion?.length}
                <details><summary>Por intención</summary>
                    {#each cob.porIntencion as i (i.intencion)}
                        <div class="cobfila">
                            <span>{i.nombre || i.intencion}</span>
                            <progress aria-label={'Aciertos en ' + (i.nombre || i.intencion)} max={i.total || 1} value={i.acertadas ?? 0}></progress>
                            <b>{i.acertadas ?? 0}/{i.total ?? 0}</b>
                        </div>
                    {/each}
                </details>
            {/if}
        </section>
    {/if}

    <section class="panel hist">
        <div class="cab">
            <h2><ChartLine size={19}/> Historial</h2>
            <div class="seg" role="group" aria-label="Periodo de las gráficas">
                {#each RANGOS as [id, nombre]}<button class:on={rango === id} aria-pressed={rango === id} onclick={() => elegir(id)}>{nombre}</button>{/each}
            </div>
        </div>
        <p class="muted nota">{rango === 'vivo' ? 'Una lectura cada 2 minutos siempre, y cada 30 segundos mientras alguien mira esta página. Los tramos punteados son ratos sin lecturas (la PC apagada o suspendida).' : 'Promedios guardados cada 5 minutos, con la página abierta o no. La franja clara marca el máximo de cada tramo.'}
            {#if serie && rango !== 'vivo'} · {serie.muestras} muestras{/if}</p>
        {#if !serie}
            <p class="muted">{cargandoHist ? 'Cargando el historial…' : 'Sin historial todavía.'}</p>
        {:else}
            <div class="graficas">
                {#each visibles as g (g.id)}
                    {@const Icono = g.icono}
                    <article class:ancha={g.id === 'uso'}>
                        <h3><Icono size={16}/> {g.titulo}</h3>
                        <div class="cifras">
                            {#each g.series as s}
                                {@const r = resumenDe(s.key)}
                                {#if r}<span><i style:background={s.color}></i>{g.series.length > 1 ? s.nombre + ' · ' : ''}promedio <b>{num(r.prom)}{g.unidad}</b> · mín. <b>{num(r.min)}</b> · máx. <b>{num(r.max)}{g.unidad}</b></span>{/if}
                            {/each}
                        </div>
                        <Linea puntos={serie.puntos} series={g.series} desde={serie.desde} hasta={serie.hasta} paso={serie.paso}
                            unidad={g.unidad} max={g.max ?? null} leyenda={false} alto={g.id === 'uso' ? 220 : 170} etiqueta={g.titulo + ' en el periodo elegido'} />
                    </article>
                {/each}
            </div>
        {/if}
    </section>

    <section class="panel hist">
        <div class="cab">
            <h2><Layers size={19}/> Memoria por programa</h2>
            <button class="btn ghost" disabled={cargandoProcs} onclick={() => cargarProcesos(true)}><RefreshCw size={15}/>{cargandoProcs ? 'Leyendo…' : 'Actualizar'}</button>
        </div>
        <p class="muted nota">Cuánta RAM usa cada programa (los procesos se agrupan). La línea muestra el periodo elegido arriba{rango === 'vivo' ? ' (24 h)' : ''}; si algo crece sin parar, puede tener una fuga.
            {#if procs?.ts} · Medido {date(procs.ts)}{/if}</p>
        {#if procs?.ahora?.length}
            {@const total = data.memory.total / 1048576}
            <div class="procs">
                {#each procs.ahora.slice(0, 14) as g (g.nombre)}
                    {@const pts = serieDe(g.nombre)}
                    {@const subio = crecio(pts)}
                    <div class="proc">
                        <span class="pn"><b>{g.nombre}</b>{#if g.n}<small>{g.n} {g.n === 1 ? 'proceso' : 'procesos'}</small>{/if}</span>
                        <span class="pb"><i style:width={Math.min(100, g.mb / total * 100) + '%'}></i></span>
                        <b class="pm">{mbTxt(g.mb)}</b>
                        <svg class="spark" viewBox="0 0 120 28" aria-hidden="true">{#if pts.length > 1}<path d={mini(pts)} fill="none" stroke="var(--serie-1)" stroke-width="1.5" />{/if}</svg>
                        {#if subio}<small class="sube"><TrendingUp size={13}/> Creció {mbTxt(subio)}</small>{/if}
                    </div>
                {/each}
            </div>
        {:else}<p class="muted">{cargandoProcs ? 'Leyendo los programas…' : 'Sin datos todavía.'}</p>{/if}
    </section>

    <section class="panel hist">
        <div class="cab">
            <h2><CalendarClock size={19}/> Patrón por hora · últimas 2 semanas</h2>
            <div class="seg" role="group" aria-label="Qué patrón ver">
                {#each PATRONES as [id, nombre]}<button class:on={patronDe === id} aria-pressed={patronDe === id} onclick={() => patronDe = id}>{nombre}</button>{/each}
            </div>
        </div>
        <p class="muted nota">Promedio de cada hora según el día de la semana. Sirve para ver a qué horas la laptop trabaja más o se calienta.</p>
        {#if patron}
            {@const [, nombre, unidad] = PATRONES.find(x => x[0] === patronDe)}
            <MapaHoras dias={patron[patronDe].dias} {unidad} etiqueta={'Patrón semanal de ' + nombre.toLowerCase()} />
        {:else}<p class="muted">{cargandoHist ? 'Cargando…' : 'Sin datos todavía.'}</p>{/if}
    </section>
{:else if !error}<p class="muted">Leyendo el equipo…</p>{/if}

{#if confirmarReinicio}
    <ConfirmDialog title="Reiniciar Casita" text="Primero se hace un respaldo de la base. La app no responde por unos 15 segundos, también en el otro teléfono." confirmLabel="Reiniciar" onclose={() => { confirmarReinicio = false; }} onconfirm={reiniciar} />
{/if}
{#if confirmarOptimizar}
    <ConfirmDialog title="Optimizar memoria" text={confirmarOptimizar} confirmLabel="Optimizar" onclose={() => { confirmarOptimizar = ''; }} onconfirm={optimizar} />
{/if}

<style>
    /* las dos tarjetas de arriba: texto centrado y botones en una fila centrada (el .panel global va en columna) */
    .reinicio{display:flex;align-items:center;gap:14px;margin:0 0 16px;text-align:center}
    .reinicio .grow{display:grid;gap:2px;justify-items:center;width:100%}
    .recuperado{font-size:13px;color:var(--ink-2);border-color:color-mix(in srgb,var(--warn) 30%,transparent)}
    .reinicio.pendiente{border-color:color-mix(in srgb,var(--warn) 45%,transparent)}
    .reinicio .btn{min-height:44px;gap:8px}
    .prueba{display:flex;align-items:center;gap:14px;margin:0 0 16px;text-align:center}
    .prueba .grow{display:grid;gap:2px;justify-items:center;width:100%}
    .prueba .botones{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
    .prueba .btn{min-height:44px}
    .prueba p{margin:0}
    .pasos{margin:0;align-self:stretch;text-align:left}
    .pasos{list-style:none;padding:0;display:grid;gap:6px}
    .pasos li{display:flex;gap:10px;align-items:flex-start;font-size:13.5px}
    .pasos .marca{width:20px;flex:none;text-align:center;font-weight:700;color:var(--good-ink)}
    .pasos .mal .marca{color:var(--crit-ink)}
    .pasos .det{display:grid;gap:1px;min-width:0;overflow-wrap:anywhere}
    @media(max-width:700px){.prueba .botones{width:100%;flex-direction:column}.prueba .btn{width:100%;justify-content:center}}
    @media(max-width:700px){.reinicio .btn{width:100%;justify-content:center}}
    .equipment{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
    .equipment section{display:flex;flex-direction:column;gap:10px;margin:0;overflow-wrap:anywhere}
    h2,.line{display:flex;align-items:center;gap:8px}
    h2{font-size:1rem;margin:0 0 6px}
    h2 :global(svg){color:var(--accent-ink)}
    strong{font-size:2rem;line-height:1.15;font-variant-numeric:tabular-nums}
    small,summary{color:var(--ink-2);line-height:1.5}
    .line{justify-content:space-between;font-size:.9rem}
    progress{width:100%;height:9px}
    @media(max-width:1100px){.equipment{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:700px){.equipment{grid-template-columns:1fr}}
    .hist{margin:16px 0 0;display:grid;gap:12px}
    .cab{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .cab h2{margin:0}
    .nota{margin:0;font-size:13px}
    .graficas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
    .graficas article{display:grid;gap:8px;min-width:0;padding:14px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line)}
    .graficas .ancha{grid-column:1/-1}
    h3{display:flex;align-items:center;gap:8px;font-size:.92rem;margin:0}
    h3 :global(svg){color:var(--accent-ink)}
    .cifras{display:grid;gap:2px;font-size:12.5px;color:var(--ink-2)}
    .cifras span{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .cifras b{color:var(--ink);font-variant-numeric:tabular-nums}
    .cifras i{width:10px;height:10px;border-radius:50%;flex:none}
    @media(max-width:900px){.graficas{grid-template-columns:minmax(0,1fr)}}
    .libre{display:grid;gap:6px}
    .optimizar h3{margin:0 0 4px}
    .fila{justify-content:space-between;padding:4px 0;border-top:1px solid var(--line)}
    .casilla{display:flex;align-items:flex-start;gap:12px;min-height:44px;padding:8px 0;cursor:pointer;border-top:1px solid var(--line)}
    .casilla.off{opacity:.65;cursor:default}
    .casilla input{width:20px;height:20px;accent-color:var(--accent);flex:none;margin-top:1px}
    .casilla span{display:grid;gap:2px;min-width:0;overflow-wrap:anywhere}
    .optimizar > .btn{min-height:44px;justify-self:start;gap:8px}
    .optimizar summary{min-height:44px;display:flex;align-items:center;cursor:pointer}
    .otros{font-size:12px;margin:0 0 4px}
    @media(max-width:700px){.optimizar > .btn{width:100%;justify-content:center}}
    .cobertura > .cab .btn{min-height:44px}
    .cobertura summary{min-height:44px;display:flex;align-items:center;cursor:pointer}
    .cobfila{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(60px,1fr) 52px;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--line);font-size:13px;overflow-wrap:anywhere}
    .cobfila b{text-align:right;font-variant-numeric:tabular-nums}
    .procs{display:grid}
    .proc{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(60px,1fr) 70px 120px;align-items:center;gap:12px;padding:9px 0;border-top:1px solid var(--line)}
    .pn{display:grid;min-width:0}.pn b{font-weight:500;font-size:13.5px;overflow-wrap:anywhere}.pn small{color:var(--ink-3);font-size:11.5px}
    .pb{height:8px;border-radius:4px;background:var(--surface-3);overflow:hidden}.pb i{display:block;height:100%;border-radius:4px;background:var(--serie-1)}
    .pm{text-align:right;font-variant-numeric:tabular-nums;font-size:13.5px}
    .spark{width:120px;height:28px}
    .sube{grid-column:1/-1;display:flex;align-items:center;gap:5px;color:var(--warn-ink);font-size:12px;margin-top:-4px}
    @media(max-width:600px){.proc{grid-template-columns:minmax(0,1fr) 64px;row-gap:6px}.pb{grid-column:1/-1;grid-row:2}.spark{display:none}}
</style>
