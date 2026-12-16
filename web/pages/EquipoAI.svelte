<script>
    // Equipo AI: qué IA trabaja en qué, cuánto le queda a cada cuenta y cuándo se reinicia.
    import { onMount } from 'svelte';
    import { api, post, toast } from '../lib/api.svelte.js';
    import { quotaAlerts } from '../lib/cuota.js';
    import Head from '../components/Head.svelte';
    import { RefreshCw, Hourglass, Bot, Cpu, Zap, Sparkles, FileCode, Clock, RotateCcw, Info, CircleDot } from '@lucide/svelte';

    const STATUS = {
        trabajando: { label: 'Trabajando', tone: 'accent' }, disponible: { label: 'Disponible', tone: 'good' },
        'reserva-vencida': { label: 'Reserva vencida', tone: 'warn' }, limite: { label: 'Límite alcanzado', tone: 'crit' },
        'sin-datos': { label: 'Sin datos de uso', tone: 'muted' }, apagado: { label: 'Apagado', tone: 'muted' },
    };
    const ICONS = { claude: Sparkles, codex: Cpu, ollama: Bot, rapidos: Zap };
    let team = $state(null), resets = $state([]), busy = $state(false), error = $state(''), now = $state(Date.now());

    async function load(refresh = false) {
        busy = true; error = '';
        try {
            const result = await (refresh ? post('/api/ai/team', {}) : api('/api/ai/team'));
            team = result; resets = result.resets || [];
            if (refresh) toast('Uso actualizado');
        } catch (e) { error = e.message; }
        busy = false;
    }
    onMount(() => {
        load();
        const data = setInterval(() => { if (!document.hidden) load(); }, 60_000), clock = setInterval(() => now = Date.now(), 30_000);
        return () => { clearInterval(data); clearInterval(clock); };
    });

    const ms = value => value > 1e12 ? value : value * 1000;               // acepta segundos o milisegundos
    function until(value) {
        const minutes = Math.round((ms(value) - now) / 60000);
        if (minutes <= 0) return 'ya se reinició';
        const d = Math.floor(minutes / 1440), h = Math.floor(minutes % 1440 / 60), m = minutes % 60;
        return 'en ' + [d && `${d} d`, h && `${h} h`, !d && `${m} min`].filter(Boolean).join(' ');
    }
    const at = value => new Date(ms(value)).toLocaleString('es-PA', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    function ago(value) {
        if (!value) return '';
        const minutes = Math.round((now - ms(value)) / 60000);
        return minutes < 1 ? 'hace un momento' : minutes < 60 ? `hace ${minutes} min` : minutes < 1440 ? `hace ${Math.round(minutes / 60)} h` : `hace ${Math.round(minutes / 1440)} d`;
    }
    const alerts = $derived(quotaAlerts(team, team?.announced || {}, now));
    let editing = $state(null), when = $state('');
    const local = value => { const d = new Date(value), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
    function announce(agent) { editing = agent.id; when = team?.announced?.[agent.id] ? local(team.announced[agent.id]) : ''; }
    async function saveAnnounced(agent, clear = false) {
        try {
            const at = clear ? null : Date.parse(when);
            if (!clear && !Number.isFinite(at)) return toast('Elige la fecha y hora del reinicio', true);
            const result = await post('/api/ai/team/announced', { agent: agent.id, at });
            team = { ...team, announced: result.announced }; editing = null;
            toast(clear ? 'Reinicio anunciado quitado' : 'Reinicio anunciado guardado');
        } catch (e) { toast(e.message, true); }
    }
    const level = used => used >= 90 ? 'crit' : used >= 70 ? 'warn' : 'good';
</script>

<Head title="Equipo AI" eyebrow="AGENTES · USO DE CUENTAS · REINICIOS">
    <button class="btn primary" onclick={() => load(true)} disabled={busy}><RefreshCw size={15} class={busy ? 'spin' : ''} />Actualizar uso</button>
</Head>

{#if error}<p class="panel error">{error}</p>{/if}

{#if team}
    {#if alerts.length}
        <div class="alerts">{#each alerts as item (item.key)}<p class="alert {item.level}"><Hourglass size={15} />{item.text}</p>{/each}</div>
    {/if}
    <div class="grid">
        {#each team.agents as agent}
            {@const Icon = ICONS[agent.id] || Bot}
            {@const state = STATUS[agent.status] || STATUS['sin-datos']}
            <article class="panel agent">
                <header>
                    <span class="mark"><Icon size={19} /></span>
                    <div class="grow"><b>{agent.name}</b><small class="muted">{agent.plan}</small></div>
                    <span class="badge {state.tone}">{#if agent.running}<CircleDot size={11} />{/if}{state.label}</span>
                </header>

                {#if agent.windows?.length}
                    {#each agent.windows as w}
                        <div class="meter">
                            <div class="row"><span>{w.label || (w.id === '5h' ? 'Ventana de 5 h' : 'Semana')}</span><b class={level(w.usedPercent)}>{w.stale ? 'Renovada' : `Queda ${Math.max(0, Math.round(100 - w.usedPercent))} %`}</b></div>
                            <div class="bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(w.usedPercent)} aria-label="{w.label || w.id}: {Math.round(w.usedPercent)} % usado"><span class={level(w.usedPercent)} style:width="{Math.min(100, w.usedPercent)}%"></span></div>
                            <small class="muted">{Math.round(w.usedPercent)} % usado · {w.resetsAt ? `se reinicia ${until(w.resetsAt)} (${at(w.resetsAt)})` : 'sin hora de reinicio'}</small>
                        </div>
                    {/each}
                    {#if agent.id === 'codex' || agent.id === 'claude'}
                        {#if editing === agent.id}
                            <div class="announce">
                                <label class="field">Reinicio semanal anunciado<input type="datetime-local" bind:value={when} /></label>
                                <div class="row"><button class="btn primary" onclick={() => saveAnnounced(agent)}>Guardar</button>{#if team.announced?.[agent.id]}<button class="btn ghost danger" onclick={() => saveAnnounced(agent, true)}>Quitar</button>{/if}<button class="btn ghost" onclick={() => editing = null}>Cancelar</button></div>
                            </div>
                        {:else}
                            <button class="btn ghost small-btn" onclick={() => announce(agent)}><Hourglass size={13} />{team.announced?.[agent.id] ? `Reinicio anunciado: ${at(team.announced[agent.id])}` : 'Anotar un reinicio anunciado'}</button>
                        {/if}
                    {/if}
                    {#if agent.usageObservedAt}<small class="muted source"><Clock size={12} />Dato {ago(agent.usageObservedAt)}{agent.usageSource ? ` · ${agent.usageSource}` : ''}</small>{/if}
                {:else if agent.id === 'claude'}
                    <p class="hint"><Info size={14} />Claude Code informa su uso solo a través de la barra de estado, mientras hay una sesión abierta. Cuando Gabriel la active, aquí aparecerán la ventana de 5 h y la semanal.</p>
                {:else if agent.kind === 'asistente'}
                    <p class="muted small">{agent.id === 'ollama' ? 'Corre en esta PC: no tiene límites de uso.' : 'Las keys gratuitas tienen límites por minuto y por día; cada proveedor los muestra en su consola.'}</p>
                {:else}
                    <p class="muted small">Todavía no hay datos de uso.</p>
                {/if}

                {#if agent.reservation}
                    <div class="work" class:stale={agent.reservation.stale}>
                        <span class="eyebrow">{agent.reservation.stale ? 'Reserva vencida' : 'Trabajando en'}</span>
                        <p>{agent.reservation.task}</p>
                        {#if agent.reservation.files?.length}<div class="files">{#each agent.reservation.files.slice(0, 8) as file}<code><FileCode size={11} />{file}</code>{/each}{#if agent.reservation.files.length > 8}<small class="muted">+{agent.reservation.files.length - 8} más</small>{/if}</div>{/if}
                        <small class="muted">Desde {at(agent.reservation.since)} · última señal {ago(agent.reservation.lastSignal)}</small>
                    </div>
                {:else if agent.kind === 'agente'}
                    <p class="muted small free">Sin archivos reservados.</p>
                {/if}
            </article>
        {/each}
    </div>

    <section class="panel resets">
        <header><RotateCcw size={18} /><h2>Reinicios registrados</h2></header>
        {#if resets.length}
            <ul>{#each resets as item}<li><span>{item.text}</span><small class="muted">{at(item.resetAt || item.detected)}</small></li>{/each}</ul>
        {:else}<p class="muted small">Todavía no se ha registrado ningún reinicio. La app los detecta al comparar cada lectura con la anterior.</p>{/if}
    </section>

    <section class="panel how">
        <h2>¿Cómo se mide?</h2>
        <p class="muted small"><b>Codex</b>: del último límite que el servidor le informó en sus sesiones de esta PC. <b>Claude Code</b>: de su barra de estado. En ningún caso se leen credenciales. "Actualizar uso" vuelve a leer todo al instante. Las reservas salen de <code>docs/agentes/TABLERO.md</code>, y una reserva sin señal por 2 h se considera vencida.</p>
        <small class="muted">Última lectura {ago(team.checkedAt)}.</small>
    </section>
{:else if !error}
    <div class="panel muted">Cargando el equipo…</div>
{/if}

<style>
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:var(--gap); margin-bottom:var(--gap); }
    .agent { display:flex; flex-direction:column; gap:13px; min-width:0; }
    .agent header { display:flex; align-items:center; gap:10px; }
    .agent header div { display:flex; flex-direction:column; min-width:0; }
    .mark { width:36px; height:36px; border-radius:12px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }
    .badge { display:inline-flex; align-items:center; gap:5px; padding:4px 9px; border-radius:99px; font-size:11.5px; font-weight:600; white-space:nowrap; }
    .badge.good { background:color-mix(in srgb,var(--good) 14%,var(--surface)); color:var(--good-ink); }
    .badge.accent { background:var(--accent-soft); color:var(--accent-ink); }
    .badge.warn { background:color-mix(in srgb,var(--warn) 16%,var(--surface)); color:var(--warn-ink); }
    .badge.crit { background:color-mix(in srgb,var(--crit) 14%,var(--surface)); color:var(--crit-ink); }
    .badge.muted { background:var(--surface-2); color:var(--ink-3); }
    .meter { display:flex; flex-direction:column; gap:5px; }
    .meter .row { display:flex; justify-content:space-between; gap:8px; font-size:13.5px; }
    .meter b.good { color:var(--good-ink); } .meter b.warn { color:var(--warn-ink); } .meter b.crit { color:var(--crit-ink); }
    .bar { height:8px; border-radius:99px; background:var(--surface-2); border:1px solid var(--line); overflow:hidden; }
    .bar span { display:block; height:100%; border-radius:99px; transition:width .4s; }
    .bar span.good { background:var(--good); } .bar span.warn { background:var(--warn); } .bar span.crit { background:var(--crit); }
    .meter small, .source { font-size:12px; }
    .source { display:inline-flex; align-items:center; gap:5px; }
    .hint { display:flex; gap:7px; align-items:flex-start; margin:0; font-size:13px; color:var(--ink-2); }
    .hint :global(svg) { flex:none; margin-top:2px; color:var(--accent-ink); }
    .work { border-top:1px solid var(--line); padding-top:11px; display:flex; flex-direction:column; gap:6px; }
    .work p { margin:0; font-size:14px; }
    .work.stale .eyebrow { color:var(--warn-ink); }
    .files { display:flex; flex-wrap:wrap; gap:5px; }
    .files code { display:inline-flex; align-items:center; gap:4px; font-size:11.5px; padding:3px 7px; border-radius:7px; background:var(--surface-2); border:1px solid var(--line); overflow-wrap:anywhere; }
    .free { border-top:1px solid var(--line); padding-top:11px; margin:0; }
    .alerts { display:flex; flex-direction:column; gap:8px; margin-bottom:var(--gap); }
    .alert { display:flex; align-items:center; gap:9px; margin:0; padding:10px 13px; border-radius:12px; font-size:14px; border:1px solid color-mix(in srgb,var(--warn) 35%,var(--line)); background:color-mix(in srgb,var(--warn) 10%,var(--surface)); color:var(--warn-ink); }
    .alert.crit { border-color:color-mix(in srgb,var(--crit) 35%,var(--line)); background:color-mix(in srgb,var(--crit) 9%,var(--surface)); color:var(--crit-ink); }
    .alert :global(svg) { flex:none; }
    .announce { display:flex; flex-direction:column; gap:8px; }
    .announce .row { display:flex; gap:8px; flex-wrap:wrap; }
    .small-btn { align-self:flex-start; font-size:12.5px; padding:5px 9px; display:inline-flex; align-items:center; gap:6px; }
    .resets header { display:flex; align-items:center; gap:8px; }
    .resets h2, .how h2 { margin:0; }
    .resets ul { list-style:none; padding:0; margin:10px 0 0; display:flex; flex-direction:column; gap:8px; }
    .resets li { display:flex; justify-content:space-between; gap:12px; font-size:13.5px; border-bottom:1px solid var(--line); padding-bottom:7px; }
    .how { margin-top:var(--gap); display:flex; flex-direction:column; gap:8px; }
    .how p { margin:0; }
    .error { color:var(--crit-ink); }
    :global(.spin) { animation:spin 1s linear infinite; }
    @keyframes spin { to { transform:rotate(360deg); } }
    @media (max-width:600px) {
        .grid { grid-template-columns:1fr; }
        .resets li { flex-direction:column; gap:2px; }
    }
</style>
