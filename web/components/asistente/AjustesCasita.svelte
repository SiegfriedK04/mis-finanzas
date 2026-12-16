<script>
    // Ajustes de Casita (hoja ⚙): voz, respuestas, qué botones se ven, conversación y, para el administrador,
    // aprendizaje y modelo local. Todo lo suyo vive aquí; se carga al abrir la hoja.
    import { api, post, del, toast, session } from '../../lib/api.svelte.js';
    import { chat, clearHistory, setLeer, setModo, setVista, probarVoz, voz, elegirVoz, cargarVozEstado, hayLectura, listarPlanes, abrirPlanGuardado } from '../../lib/chat.svelte.js';
    import { preferences, updatePrefs } from '../../lib/profile.svelte.js';
    import { ShieldCheck, RefreshCw, Zap, Brain, WandSparkles, Cloud, Trash2, X, Volume2, ClipboardList } from '@lucide/svelte';

    const lectura = hayLectura();
    const ready = $derived(!!preferences.values.aiReady);

    // ── voz de la PC (Dalia) o la del aparato, y su velocidad: la elige el administrador para toda la casa ──
    let vozPC = $state({ voces: [], modelo: 'navegador', velocidad: 1, cargada: false });
    async function cargarVocesPC() {
        if (!session.admin || vozPC.cargada) return;
        try { const r = await api('/api/voz/voces'); vozPC = { voces: r.voces || [], modelo: r.modelo || 'navegador', velocidad: Number(r.velocidad) || 1, cargada: true }; }
        catch { vozPC.cargada = true; }
    }
    async function guardarVozPC(cambio) {
        const antes = { ...vozPC };
        Object.assign(vozPC, cambio);
        try { await api('/api/voz/ajustes', { method: 'PUT', body: { modelo: vozPC.modelo, velocidad: vozPC.velocidad } }); await cargarVozEstado(true); }
        catch (error) { Object.assign(vozPC, antes); toast(error.message || 'No se pudo cambiar la voz.', true); }
    }
    $effect(() => { if (session.admin) cargarVocesPC(); });

    // ── Mis planes: los planes guardados; al abrir uno se ve en la hoja del plan ──
    let planes = $state({ lista: null, abierto: false, cargando: false, error: '' });
    async function alternarPlanes() {
        planes.abierto = !planes.abierto;
        if (!planes.abierto || planes.cargando) return;
        planes.cargando = true; planes.error = '';
        try { planes.lista = await listarPlanes(); } catch (e) { planes.error = e.message || 'No se pudieron cargar los planes.'; }
        planes.cargando = false;
    }
    async function abrirPlan(id) { try { await abrirPlanGuardado(id); } catch (e) { toast(e.message || 'No se pudo abrir el plan.', true); } }
    const TIPOS = { viaje: 'Viaje', compra: 'Compra', recomendacion: 'Recomendación' };
    const diaCorto = f => { const d = new Date(f); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-PA', { day: 'numeric', month: 'short', year: 'numeric' }); };

    // ── modos de respuesta ──
    const MODES = [
        { id: 'auto', label: 'Auto', icon: WandSparkles, hint: 'Auto: los datos de la casa se quedan en esta PC. Las preguntas generales van por la ruta rápida.' },
        { id: 'fast', label: 'Rápido', icon: Zap, hint: 'Rápido: ruta externa solo si la pregunta no tiene datos de la casa; si los tiene, responde en esta PC.' },
        { id: 'deep', label: 'Profundo', icon: Brain, hint: 'Profundo: análisis con tu suscripción (Claude o Codex) cuando esté conectada.' },
    ];

    // ── administración ──
    let status = $state(null), juego = $state(null), desconocidas = $state([]);
    // arrancar Ollama cambia algo en la PC: va por POST (SEC-9); consultar el estado es GET
    async function loadStatus(start = false) { status = await (start ? post('/api/assistant/start', {}) : api('/api/assistant/status')).catch(error => ({ ok: false, detail: error.message, models: [] })); }
    async function choose(model) { try { status = await post('/api/assistant/model', { model }); toast('Modelo de Ollama actualizado'); } catch (error) { toast(error.message, true); } }
    async function setJuego(modo) { try { juego = await post('/api/assistant/game-mode', { modo }); toast('Modo juego actualizado'); } catch (e) { toast(e.message, true); } }
    let dias = $state(30), apr = $state(null), aprError = $state('');
    async function cargarAprendizaje() {
        aprError = '';
        try { apr = await api(`/api/assistant/aprendizaje?dias=${dias}`); } catch (e) { apr = null; aprError = e.message || 'No se pudo cargar el aprendizaje.'; }
    }
    async function loadAdmin() {
        if (!session.admin) return;
        loadStatus();
        juego = await api('/api/assistant/game-mode').catch(() => null);
        desconocidas = await api('/api/assistant/unknown?limit=20').catch(() => []);
        cargarAprendizaje();
    }
    loadAdmin();
    // «Aprendidas»: frases que Casita aprendió sola, del perfil que pregunta. Si la ruta da 404 (servidor viejo), la sección no aparece.
    const ORIGEN_APRENDIDA = { ia: 'Aprendida con IA', eleccion: 'Elegida a mano', musica: 'Música elegida', like: '👍' };
    let aprendidas = $state({ lista: [], disponible: false }), olvidando = $state({});
    async function cargarAprendidas() {
        try { const r = await api('/api/asistente/aprendidas'); aprendidas = { lista: Array.isArray(r) ? r : (r?.aprendidas || []), disponible: true }; }
        catch { aprendidas = { lista: [], disponible: false }; }
    }
    cargarAprendidas();
    async function olvidar(a) {
        if (olvidando[a.id]) return;
        olvidando[a.id] = true;
        try { await del(`/api/asistente/aprendidas/${encodeURIComponent(a.id)}`); aprendidas.lista = aprendidas.lista.filter(x => x.id !== a.id); toast('Casita olvidó esa frase'); }
        catch (e) { toast(e.message || 'No se pudo olvidar.', true); }
        olvidando[a.id] = false;
    }
    // «Preguntas que no entendí» juntas: las del panel de aprendizaje y las de la lista simple, sin repetir
    const noEntendidas = $derived.by(() => {
        const mapa = new Map();
        for (const n of apr?.noEntendidas ?? []) mapa.set(n.texto, { texto: n.texto, veces: n.veces || 1 });
        for (const d of desconocidas) { const x = mapa.get(d.text); mapa.set(d.text, { texto: d.text, veces: Math.max(x?.veces || 0, d.veces || 1) }); }
        return [...mapa.values()];
    });
    async function quitarNoEntendida(texto) {
        try {
            await del(`/api/assistant/aprendizaje/no-entendida?texto=${encodeURIComponent(texto)}`);
            if (apr) apr.noEntendidas = apr.noEntendidas.filter(n => n.texto !== texto);
            desconocidas = desconocidas.filter(d => d.text !== texto);
        } catch (e) { toast(e.message, true); }
    }
    async function vaciarNoEntendidas() { try { await del('/api/assistant/unknown'); desconocidas = []; if (apr) apr.noEntendidas = []; } catch (e) { toast(e.message, true); } }
    // «Preparar revisión»: guarda en un archivo aparte las consultas para revisarlas con Claude
    let revision = $state({ busy: false, texto: '', error: false });
    async function prepararRevision() {
        revision = { busy: true, texto: 'Preparando…', error: false };
        try {
            const r = await post('/api/assistant/revision', {});
            revision = { busy: false, error: false, texto: !r?.total ? 'No hay consultas para revisar en los últimos 14 días.'
                : `Listo: ${r.total} ${r.total === 1 ? 'consulta' : 'consultas'} en ${r.archivo}. Revísalo, borra lo que no quieras compartir y dile a Claude «revisa el archivo».` };
        } catch { revision = { busy: false, error: true, texto: 'Todavía no se pudo preparar la revisión. Intenta de nuevo más tarde.' }; }
    }
    const PROVEEDORES = [['motor', 'Casita', 'var(--serie-1)'], ['local', 'Ollama', 'var(--good)'], ['cli', 'Claude/Codex', 'var(--serie-2)'], ['fast', 'Rápido', 'var(--warn)']];
    const fechaCorta = f => { const d = new Date(f); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-PA', { day: 'numeric', month: 'short' }); };

    // qué botones se ven en Casita
    const BOTONES = [
        ['btnHistorial', 'Historial', 'El botón para ver la conversación.'],
        ['btnTeclado', 'Teclado', 'El botón para escribir en vez de hablar.'],
        ['btnBocina', 'Bocina', 'Leer en voz alta o silenciar, arriba a la derecha.'],
        ['btnMini', 'Mini reproductor', 'Lo que suena, con pausa y siguiente.'],
        ['btnControles', 'Botones según la respuesta', 'Pausa, volumen u otras opciones que acompañan a una respuesta.'],
        ['btnMicro', 'Botón de micrófono', 'Además del orbe, un botón grande para hablar.']
    ];
</script>

{#snippet interruptor(titulo, detalle, activo, alCambiar)}
    <label class="direct"><input type="checkbox" role="switch" checked={activo} onchange={(e) => alCambiar(e.currentTarget.checked)} />
        <span><b>{titulo}</b>{#if detalle}<small class="muted">{detalle}</small>{/if}</span></label>
{/snippet}

{#if lectura}
<section class="caja">
    <h3 class="grupo">Voz</h3>
    {@render interruptor('Leer respuestas en voz alta', '', chat.leer, on => setLeer(on))}
    {#if session.admin && vozPC.voces.length > 1}
        <label>Voz de Casita
            <select value={vozPC.modelo} onchange={(e) => guardarVozPC({ modelo: e.currentTarget.value })}>
                {#each vozPC.voces as v (v.modelo)}<option value={v.modelo}>{v.nombre}</option>{/each}
            </select></label>
        {#if vozPC.modelo !== 'navegador'}
            <label>Velocidad · {vozPC.velocidad.toFixed(2).replace(/\.?0+$/, '')}×
                <input type="range" min="0.5" max="2" step="0.1" value={vozPC.velocidad}
                    onchange={(e) => guardarVozPC({ velocidad: Number(e.currentTarget.value) })} /></label>
        {/if}
    {:else if voz.voz}<p class="muted small">Casita habla con su voz de esta PC{voz.nombreVoz ? ' (' + voz.nombreVoz + ')' : ''}.</p>{/if}
    {#if !voz.voz}
        <label>Voz del aparato
            <select value={voz.elegida} onchange={(e) => elegirVoz(e.currentTarget.value)}>
                <option value="">Automática (la más natural)</option>
                {#each voz.catalogo as v (v.name + v.lang)}<option value={v.name}>{v.name} · {v.lang}</option>{/each}
            </select></label>
    {/if}
    <button class="btn ghost" type="button" onclick={probarVoz}><Volume2 size={15} />Probar voz</button>
    {#if !voz.voz}<p class="muted small">Si el iPhone está en silencio, puede no sonar. En el iPhone puedes bajar una voz Mejorada en Ajustes › Accesibilidad › Contenido leído › Voces › Español.</p>{/if}
</section>
{/if}

<section class="caja">
    <h3 class="grupo">Respuestas</h3>
    <div class="modes" role="radiogroup" aria-label="Modo de respuesta">
        {#each MODES as item}<button type="button" role="radio" aria-checked={chat.mode === item.id} class:active={chat.mode === item.id} title={item.hint} onclick={() => setModo(item.id)}><item.icon size={16} />{item.label}</button>{/each}
    </div>
    <p class="hint">{MODES.find(item => item.id === chat.mode).hint}</p>
    {#if ready}
        {@render interruptor('Guardar gastos dictados sin preguntar', 'Si está apagado, te muestro el gasto para corregirlo antes de guardarlo.', !!preferences.values.directExpenses, on => updatePrefs({ directExpenses: on }, true))}
    {/if}
    {@render interruptor('Mostrar detalles de cada respuesta', 'Los datos usados y de dónde vino: esta PC, suscripción o rápida.', chat.detalles, on => setVista('detalles', on))}
    <details class="rutas"><summary>¿Por dónde va cada respuesta?</summary>
        <div class="ruta"><span class="ficha local"><ShieldCheck size={12} />Casita · al instante</span><p>Lo cotidiano (gastos, pagos, agenda, compras, red, acciones) lo responde Casita con sus propios cálculos, sin modelo y sin usar la tarjeta gráfica.</p></div>
        <div class="ruta"><span class="ficha local"><ShieldCheck size={12} />Privado · esta PC</span><p>Lo que Casita no entiende lo contesta Ollama en esta PC. Cada respuesta se revisa: si trae cifras que no están en tus datos, no se muestra.</p></div>
        <div class="ruta"><span class="ficha nube"><Cloud size={12} />Nube · Claude/Codex</span><p>Claude o Codex con tu suscripción, para análisis (modo Profundo). Mientras juegas, lo que Casita no entiende va a Claude solo con totales.</p></div>
        <div class="ruta"><span class="ficha rapido"><Zap size={12} />Rápido · Groq</span><p>Solo preguntas generales, sin nombres ni datos de la casa. Groq primero y OpenRouter de respaldo.</p></div>
        <p class="muted small">Antes de cambiar algo, Casita te muestra qué va a cambiar. La conversación se guarda en tu perfil y nunca guarda contraseñas.</p>
    </details>
</section>

<section class="caja">
    <h3 class="grupo">Personalización · qué botones se ven</h3>
    {#each BOTONES as [clave, titulo, detalle] (clave)}
        {@render interruptor(titulo, detalle, chat[clave], on => setVista(clave, on))}
    {/each}
</section>

{#if aprendidas.disponible}
<section class="caja">
    <h3 class="grupo">Aprendidas{aprendidas.lista.length ? ` (${aprendidas.lista.length})` : ''}</h3>
    <p class="muted small">Casita aprende sola las frases que funcionaron. Si alguna está mal, olvídala.</p>
    {#if !aprendidas.lista.length}<p class="muted small">Todavía no aprendió ninguna frase.</p>
    {:else}
        <ul class="propuestas">{#each aprendidas.lista as a (a.id)}
            <li>
                <b class="texto">{a.frase}</b>
                <small class="muted">Entendió: {a.entendio} · {ORIGEN_APRENDIDA[a.origen] || 'Aprendida'}</small>
                <div class="acciones"><button class="btn ghost" type="button" disabled={olvidando[a.id]} aria-label={'Olvidar: ' + a.frase} onclick={() => olvidar(a)}><Trash2 size={16} />Olvidar</button></div>
            </li>
        {/each}</ul>
    {/if}
</section>
{/if}

<section class="caja">
    <h3 class="grupo">Conversación</h3>
    <button class="btn ghost borrar" type="button" aria-expanded={planes.abierto} onclick={alternarPlanes}><ClipboardList size={15} />Mis planes</button>
    {#if planes.abierto}
        {#if planes.cargando}<p class="muted small">Cargando…</p>
        {:else if planes.error}<p class="muted small">{planes.error}</p>
        {:else if !planes.lista?.length}<p class="muted small">Todavía no hay planes guardados.</p>
        {:else}
            <ul class="planes">{#each planes.lista as p (p.id)}
                <li><button type="button" onclick={() => abrirPlan(p.id)}><b>{p.titulo}</b>
                    <small class="muted">{TIPOS[p.tipo] || p.tipo || 'Plan'}{p.investigado ? ` · investigado ${diaCorto(p.investigado)}` : p.actualizado ? ` · ${diaCorto(p.actualizado)}` : ''}</small></button></li>
            {/each}</ul>
        {/if}
    {/if}
    <button class="btn ghost borrar" disabled={chat.busy || !chat.messages.length} onclick={clearHistory}><Trash2 size={15} />Borrar historial</button>
</section>

{#if session.admin}
    <h3 class="grupo suelto">Administración</h3>
    <section class="caja aprendizaje">
        <header class="caja-top"><h3>Aprendizaje</h3>
            <select aria-label="Periodo" bind:value={dias} onchange={cargarAprendizaje}><option value={7}>7 días</option><option value={30}>30 días</option><option value={90}>90 días</option></select></header>
        {#if aprError}<p class="muted small">{aprError}</p>
        {:else if !apr}<p class="muted small">Cargando…</p>
        {:else if !apr.total}<p class="muted small">Todavía no hay preguntas en este periodo.</p>
        {:else}
            <p class="cifra"><b>{Math.round(apr.porcentajeMotor ?? 0)}%</b><span>lo respondió Casita sin modelo ({apr.motor} de {apr.total})</span></p>
            <div class="apilada" role="img" aria-label="Reparto por proveedor">
                {#each PROVEEDORES as [k, , color]}{#if apr.porProveedor?.[k]}<i style="flex:{apr.porProveedor[k]};background:{color}"></i>{/if}{/each}
            </div>
            <ul class="leyenda">{#each PROVEEDORES as [k, nombre, color]}<li><i style="background:{color}"></i>{nombre}<b>{apr.porProveedor?.[k] ?? 0}</b></li>{/each}</ul>
            {#if apr.ejemplos != null}<p class="muted small">{apr.ejemplos} ejemplos aprendidos.</p>{/if}
        {/if}
        <details open={!!noEntendidas.length}><summary>Preguntas que no entendí ({noEntendidas.length})</summary>
            {#if noEntendidas.length}
                <ul class="desconocidas">{#each noEntendidas as n (n.texto)}<li><span>{n.texto}{#if n.veces > 1} <small class="muted">×{n.veces}</small>{/if}</span><button class="quitar" aria-label="Quitar de la lista" title="Quitar" onclick={() => quitarNoEntendida(n.texto)}><X size={14} /></button></li>{/each}</ul>
                <p class="muted small">Sirven para enseñarle a Casita a responderlas al instante.</p>
                <button class="btn ghost" onclick={vaciarNoEntendidas}><Trash2 size={15} />Vaciar lista</button>
            {:else}<p class="muted small">Todavía nada: todo lo que le preguntaron lo entendió.</p>{/if}
        </details>
        {#if apr}
            <details open={!!apr.malas?.length}><summary>Con 👎 ({apr.malas?.length ?? 0})</summary>
                <ul class="desconocidas">{#each apr.malas ?? [] as m}<li class="col"><span>{m.pregunta}</span>{#if m.esperaba}<small class="muted">Esperaba: {m.esperaba}</small>{/if}<small class="muted">{fechaCorta(m.fecha)}</small></li>{/each}</ul></details>
            <details><summary>Deshechas ({apr.deshechas?.length ?? 0})</summary>
                <ul class="desconocidas">{#each apr.deshechas ?? [] as d}<li><span>{d.texto}</span><small class="muted">{fechaCorta(d.fecha)}</small></li>{/each}</ul></details>
            <details><summary>Las contestó otro ({apr.respondioOtro?.length ?? 0})</summary>
                <ul class="desconocidas">{#each apr.respondioOtro ?? [] as r}<li class="col"><span>{r.texto}</span><small class="muted">{r.respondio} · {fechaCorta(r.fecha)}</small></li>{/each}</ul></details>
        {/if}
        <div class="revision">
            <button class="btn ghost" type="button" disabled={revision.busy} onclick={prepararRevision}>{revision.busy ? 'Preparando…' : 'Preparar revisión'}</button>
            {#if revision.texto && !revision.busy}<p class:muted={!revision.error} role="status">{revision.texto}</p>{/if}
            <p class="muted small">Guarda en un archivo aparte las consultas con 👎, las que no entendió y las que respondió otro modelo, para revisarlas con Claude.</p>
        </div>
    </section>
    <section class="caja">
        <header class="caja-top"><h3>Modelo local</h3>
            <span class="state" class:ok={status?.ok} title={status?.detail || ''}><i></i>{!status ? 'Comprobando…' : status.ok ? 'Ollama listo' : 'Ollama apagado'}</span></header>
        {#if status?.models?.length}
            <label>Modelo de Ollama<select value={status.model} onchange={(e) => choose(e.currentTarget.value)}>{#each status.models as model}<option value={model}>{model}</option>{/each}</select></label>
        {/if}
        {#if !status?.ok}<button class="btn ghost" onclick={() => loadStatus(session.integrations)}><RefreshCw size={15} />{session.integrations ? 'Iniciar Ollama' : 'Comprobar'}</button>{/if}
        {#if juego}
            <label>Modo juego: cuándo se activa<select value={juego.modo} onchange={(e) => setJuego(e.currentTarget.value)}>
                <option value="auto">Automático (si la tarjeta gráfica está en uso)</option><option value="on">Siempre activo</option><option value="off">Nunca</option></select></label>
            <p class="muted small">{juego.estado?.ocupada ? 'Ahora: tarjeta ocupada. El modelo local no se carga; lo abierto va a Claude solo con totales.' : juego.estado?.razon === 'sin-tarjeta' ? 'No se pudo leer la tarjeta gráfica.' : 'Ahora: tarjeta libre.'}</p>
        {/if}
    </section>
{/if}

<style>
    .caja { display:grid; gap:12px; padding:14px; border-radius:16px; border:1px solid var(--line-2); background:rgb(255 255 255 / .04); }
    .caja h3 { margin:0; font-size:15px; }
    .caja-top { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .caja label { display:grid; gap:6px; font-size:12px; color:var(--ink-3); }
    .caja p { margin:0; font-size:12.5px; line-height:1.45; color:var(--ink-2); }
    .grupo { margin:0; font-size:12px !important; letter-spacing:.06em; text-transform:uppercase; color:var(--accent-ink); }
    .grupo.suelto { padding:6px 4px 0; }
    .hint { color:var(--ink-3) !important; }
    .direct { display:flex !important; align-items:flex-start; gap:12px; cursor:pointer; color:var(--ink) !important; font-size:14px !important; min-height:44px; }
    .direct input { width:18px; height:18px; accent-color:var(--accent); flex:none; margin-top:2px; }
    .direct span { display:grid; gap:3px; } .direct small { font-size:12.5px; }
    .borrar { justify-self:start; }
    .planes { list-style:none; margin:0; padding:0; display:grid; gap:7px; }
    .planes button { width:100%; min-height:52px; display:grid; gap:2px; text-align:left; padding:9px 12px; border-radius:12px; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink); font:inherit; cursor:pointer; }
    .planes b { font-size:14px; overflow-wrap:anywhere; } .planes small { font-size:12px; }
    .modes { display:flex; gap:2px; padding:3px; border-radius:999px; border:1px solid var(--line); background:var(--surface-2); max-width:100%; }
    .modes button { flex:1; display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:44px; padding:7px 10px; border-radius:99px; border:0; background:none; color:var(--ink-2); font:inherit; font-size:13.5px; cursor:pointer; }
    .modes button.active { background:var(--surface-4); color:var(--ink); box-shadow:inset 0 0 0 1px var(--line-2); }
    .rutas summary, .aprendizaje summary { cursor:pointer; font-size:13px; color:var(--ink-2); min-height:36px; display:flex; align-items:center; }
    .rutas[open] { display:grid; gap:10px; }
    .ruta { display:grid; gap:6px; padding-bottom:10px; border-bottom:1px solid var(--line); }
    /* las fichas nunca se cortan: no se encogen y el texto de al lado se acomoda */
    .ficha { display:inline-flex; align-items:center; gap:5px; width:max-content; max-width:100%; flex:none; padding:4px 9px; border-radius:99px; font-size:11.5px; font-weight:600; line-height:1.3; }
    .ficha.local { background:color-mix(in srgb,var(--good) 14%,var(--surface)); color:var(--good-ink); }
    .ficha.nube { background:color-mix(in srgb,var(--accent) 14%,var(--surface)); color:var(--accent-ink); }
    .ficha.rapido { background:color-mix(in srgb,var(--warn) 14%,var(--surface)); color:var(--warn); }
    .desconocidas { list-style:none; margin:0; padding:0; display:grid; gap:6px; max-height:220px; overflow:auto; }
    .desconocidas li { display:flex; justify-content:space-between; gap:8px; font-size:13px; padding:6px 8px; border-radius:9px; background:var(--surface-2); }
    .desconocidas li.col { flex-direction:column; gap:2px; }
    .quitar { border:0; background:none; color:var(--ink-3); cursor:pointer; min-width:44px; min-height:44px; display:grid; place-items:center; border-radius:8px; flex:none; }
    .aprendizaje select { width:auto; font-size:13px; }
    .aprendizaje details { border-top:1px solid var(--line); padding-top:8px; display:grid; gap:8px; }
    .revision { border-top:1px solid var(--line); padding-top:10px; display:grid; gap:8px; justify-items:start; }
    .propuestas { list-style:none; margin:0; padding:0; display:grid; gap:10px; width:100%; }
    .propuestas li { display:grid; gap:8px; padding:10px; border-radius:12px; background:var(--surface-2); min-width:0; }
    .propuestas .texto { font-size:14px; overflow-wrap:anywhere; }
    .propuestas select { width:100%; min-height:44px; }
    .acciones { display:flex; gap:8px; }
    .acciones .btn { flex:1; min-height:44px; justify-content:center; gap:6px; }
    .cifra { display:flex; align-items:baseline; gap:8px; } .cifra b { font-size:26px; color:var(--ink) !important; }
    .apilada { display:flex; height:10px; border-radius:99px; overflow:hidden; gap:2px; background:var(--surface-2); } .apilada i { display:block; min-width:4px; }
    .leyenda { list-style:none; margin:0; padding:0; display:grid; grid-template-columns:1fr 1fr; gap:4px 10px; font-size:12.5px; }
    .leyenda li { display:flex; align-items:center; gap:6px; } .leyenda li i { width:9px; height:9px; border-radius:50%; flex:none; } .leyenda li b { margin-left:auto; }
    .state { display:inline-flex; align-items:center; gap:7px; font-size:13px; color:var(--warn-ink); padding:7px 12px; border-radius:999px; border:1px solid var(--line-2); white-space:nowrap; }
    .state i { width:7px; height:7px; border-radius:50%; background:currentColor; }
    .state.ok { color:var(--good-ink); }
</style>
