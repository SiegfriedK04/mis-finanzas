<script>
    import { Activity, Copy, ExternalLink, HardDrive, Network, RefreshCw, ShieldAlert, Users } from '@lucide/svelte';
    import Head from '../components/Head.svelte';
    import PanelSeguridad from '../components/PanelSeguridad.svelte';
    import { api, post, session, toast } from '../lib/api.svelte.js';

    const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
    const services = [
        ['Jellyfin', 8096, 'Reproduce tu biblioteca de videos.'],
        ['Sonarr', 8989, 'Busca series y sigue sus episodios.'],
        ['Radarr', 7878, 'Busca y pide películas.'],
        ['Prowlarr', 9696, 'Gestiona las fuentes de búsqueda.'],
        ['Bazarr', 6767, 'Busca y descarga subtítulos.'],
        ['qBittorrent', 8080, 'Gestiona las descargas.'],
    ];
    // Servicios de fuera que se configuran en su propia página. key: id en /api/ai/keys, o un estado propio.
    const accounts = [
        { group: 'Inteligencia artificial', items: [
            { name: 'Groq', what: 'Asistente rápido y búsqueda web (plan gratis)', url: 'https://console.groq.com/keys', usage: 'https://console.groq.com/settings/limits', key: 'groq' },
            { name: 'OpenRouter', what: 'Respaldo del asistente rápido (modelos :free)', url: 'https://openrouter.ai/settings/keys', usage: 'https://openrouter.ai/activity', key: 'openrouter' },
            { name: 'Cerebras', what: 'Asistente rápido (prueba de 30 días)', url: 'https://cloud.cerebras.ai', key: 'cerebras' },
        ] },
        { group: 'Música y hogar', items: [
            { name: 'Spotify for Developers', what: 'App de Casita, dirección de retorno y usuarios permitidos (User Management)', url: 'https://developer.spotify.com/dashboard', key: 'spotify' },
            { name: 'Amazon Alexa', what: 'Aparatos, vinculación con Spotify y rutinas', url: 'https://alexa.amazon.com', key: 'alexa' },
        ] },
        { group: 'Acceso y correo', items: [
            { name: 'Tailscale', what: 'Acceso desde el teléfono fuera de casa y aparatos permitidos', url: 'https://login.tailscale.com/admin/machines' },
            { name: 'Contraseñas de aplicación de Google', what: 'La clave que usa Casita para leer los correos de compras', url: 'https://myaccount.google.com/apppasswords', key: 'gmail' },
        ] },
    ];
    let linked = $state({});
    async function loadAccounts() {
        const [keys, spotify, alexa, gmail] = await Promise.all([
            api('/api/ai/keys').catch(() => ({})),
            api('/api/spotify/status').catch(() => null),
            api('/api/alexa/status').catch(() => null),
            api('/api/settings').then(s => !!s?.gmail?.connected).catch(() => undefined),
        ]);
        linked = {
            groq: keys.groq?.configured, openrouter: keys.openrouter?.configured, cerebras: keys.cerebras?.configured,
            spotify: spotify ? spotify.configured !== false : undefined,
            alexa: alexa?.connected,
            gmail,
        };
    }
    $effect(() => { if (session.admin) loadAccounts(); });
    // espacio en disco y servicios: lo mide la vigilancia de cada 5 minutos
    let monitor = $state(null);
    const gb = b => Math.floor(b / 1024 ** 3) + ' GB';
    $effect(() => { if (session.admin) api('/api/monitor/status').then(v => { monitor = v; }).catch(() => { monitor = null; }); });

    const shortcuts = [
        ['equipo-ai', 'Equipo AI', Users],
        ['uso-ia', 'Uso de IA', Activity],
        ['redes', 'Red y privacidad', Network],
        ['entretenimiento?vista=descargas', 'Cuarentena de descargas', ShieldAlert],
    ];
    const commands = [
        ['npm run entretenimiento -- --revisar', 'Comprueba la instalación y las conexiones de los servicios.'],
        ['npm run entretenimiento:ajustar', 'Ajusta los servicios locales de Windows. Requiere permisos de administrador.'],
        ['npm run entretenimiento:recuperacion', 'Hace que Windows reinicie solo un servicio que se cae. Una vez, como administrador.'],
        ['npm run secreto', 'Guarda o cambia una clave con entrada oculta.'],
        ['npm run restaurar', 'Restaura una copia de seguridad con Casita cerrada.'],
        ['npm run capturas', 'Revisa las pantallas a 390 px en los temas claro y oscuro.'],
    ];

    let status = $state({}), checking = $state(false), error = $state('');
    async function refresh() {
        checking = true;
        error = '';
        try { status = (await api('/api/media/status')).services || {}; }
        catch (err) { status = {}; error = err.message; }
        finally { checking = false; }
    }
    async function copy(command) {
        try {
            await navigator.clipboard.writeText(command);
            toast('Comando copiado');
        } catch { toast('No se pudo copiar. Selecciona el comando y cópialo manualmente.', true); }
    }

    let backup = $state(null), backupBusy = $state(false), backupError = $state(''), mirrorDir = $state(''), mirrorEditing = $state(false);
    async function setMirror(dir) {
        backupBusy = true; backupError = '';
        try { backup = await post('/api/backups/mirror', { dir }); mirrorEditing = false; toast(dir ? 'Copia cifrada guardada en la otra carpeta' : 'Copia externa desactivada'); }
        catch (err) { backupError = err.message; }
        finally { backupBusy = false; }
    }
    let now = $state(Date.now());
    const zone = { timeZone: 'America/Panama' };
    const backupDay = new Intl.DateTimeFormat('es-PA', { ...zone, dateStyle: 'medium' });
    const backupTime = new Intl.DateTimeFormat('es-PA', { ...zone, hour: 'numeric', minute: '2-digit', hour12: true });
    function when(at) {
        const day = backupDay.format(at);
        const label = day === backupDay.format(now) ? 'hoy' : day === backupDay.format(now - 86400000) ? 'ayer' : day;
        return label + ' ' + backupTime.format(at);
    }
    function size(bytes) {
        const unit = bytes >= 1048576 ? 2 : bytes >= 1024 ? 1 : 0;
        return (bytes / 1024 ** unit).toLocaleString('es-PA', { maximumFractionDigits: 1 }) + ' ' + ['B', 'KB', 'MB'][unit];
    }
    async function updateBackup(run = false) {
        if (backupBusy) return;
        backupBusy = true;
        backupError = '';
        try {
            backup = await (run ? post('/api/backups/run') : api('/api/backups/status'));
            now = Date.now();
            if (run) {
                const failed = backup.failed || !backup.last;
                toast(failed ? 'No se pudo crear el respaldo.' : 'Respaldo creado.', !!failed);
            }
        } catch (err) {
            backupError = err.message;
            if (run) toast(err.message, true);
        } finally { backupBusy = false; }
    }

    if (session.admin) {
        refresh();
        updateBackup();
    }
</script>

{#if session.admin}
    <Head title="Administrador" eyebrow={session.user} />
    <div class="admin">
        {#if monitor?.disk && monitor.disk.free !== undefined}
            <section class="panel disk" class:low={monitor.disk.low} class:stop={monitor.disk.stopped}>
                <header><h2 class="grow">Espacio en disco</h2><span class="chip">{monitor.disk.drive.slice(0, 2)}</span></header>
                <div class="bar" role="meter" aria-valuemin="0" aria-valuemax={monitor.disk.total} aria-valuenow={monitor.disk.total - monitor.disk.free} aria-label="Disco usado"><i style:width={Math.round((1 - monitor.disk.free / monitor.disk.total) * 100) + '%'}></i></div>
                <p><b>{gb(monitor.disk.free)} libres</b> <span class="muted">de {gb(monitor.disk.total)}</span></p>
                <p class="small {monitor.disk.low ? 'warnline' : 'muted'}">{monitor.disk.stopped ? 'Descargas nuevas en pausa hasta liberar espacio (menos de 15 GB).' : monitor.disk.low ? 'Queda poco: con menos de 15 GB se pausan las descargas.' : 'Aviso con menos de 30 GB; con menos de 15 GB se pausan las descargas.'}</p>
            </section>
        {/if}
        <section class="panel">
            <header>
                <h2 class="grow">Servicios de Entretenimiento</h2>
                <button class="btn" disabled={checking} onclick={refresh}><RefreshCw size={16} />Actualizar</button>
            </header>
            <p class="muted small" id="local">Estos enlaces abren solo desde la PC donde corre Casita.</p>
            {#if error}<p class="errline" role="alert">{error}</p>{/if}
            <div class="services" aria-live="polite" aria-busy={checking}>
                {#each services as [name, port, description] (name)}
                    {@const service = status[name.toLowerCase()]}
                    <article class="tile">
                        <div class="row">
                            <strong class="grow">{name}</strong>
                            {#if local}
                                <a class="btn" href="http://127.0.0.1:{port}" target="_blank" rel="noopener noreferrer" aria-label="Abrir {name}">Abrir <ExternalLink size={15} /></a>
                            {:else}
                                <button class="btn" disabled aria-describedby="local" aria-label="Abrir {name}">Abrir <ExternalLink size={15} /></button>
                            {/if}
                        </div>
                        <p class="muted small">{description}</p>
                        <span class="state small" class:ok={service?.ok} class:failed={service && !service.ok && service.configured} class:missing={service?.configured === false}>
                            {service?.ok ? 'En línea' : service?.configured === false ? 'Sin configurar' : service ? 'No responde' : checking ? 'Consultando…' : 'Sin información'}
                        </span>
                        {#if service?.error}<p class="errline">{service.error}</p>{/if}
                    </article>
                {/each}
            </div>
        </section>

        <PanelSeguridad />

        <section class="panel">
            <header><h2>Respaldos</h2></header>
            <div aria-live="polite">
                {#if backup}
                    {#if backup.last}
                        <strong>Último respaldo {when(backup.last.at)}</strong>
                        <p class="muted small">{size(backup.last.bytes)} · {backup.count} de 14 copias guardadas</p>
                        {#if now - backup.last.at > 26 * 3600000}
                            <p class="tile warnline">Hace más de un día que no se respalda</p>
                        {/if}
                    {:else if !backup.failed}
                        <p class="muted">Aún no hay respaldos. Se guardan hasta 14 copias.</p>
                    {/if}
                    {#if backup.failed}
                        <p class="tile warnline"><b>Fallo de respaldo {when(backup.failed.at)}</b><br />{backup.failed.error}</p>
                    {/if}
                {:else if backupBusy}
                    <p class="muted">Consultando respaldos…</p>
                {/if}
                {#if backupError}<p class="warnline">{backupError}</p>{/if}
            </div>
            <div class="row">
                <button class="btn" disabled={backupBusy} onclick={() => updateBackup(true)}>
                    <HardDrive size={16} />{backupBusy && backup ? 'Respaldando…' : 'Respaldar ahora'}
                </button>
            </div>
            <p class="small muted">Se respaldan solos cada día a las 3:00 a. m. Para restaurar, ejecuta <code>npm run restaurar</code> con la app apagada.</p>
            {#if backup}
                <div class="tile mirror">
                    <strong>Copia en otra carpeta</strong>
                    {#if backup.mirror && !mirrorEditing}
                        <p class="small"><code>{backup.mirror.dir}</code></p>
                        <p class="muted small">{backup.mirror.count} {backup.mirror.count === 1 ? 'copia cifrada' : 'copias cifradas'}{backup.mirror.last ? ' · la más reciente: ' + backup.mirror.last.replace('.db.cifrado', '') : ''}</p>
                        {#if backup.mirror.failed}<p class="warnline">{backup.mirror.failed.error}</p>{/if}
                        <div class="row"><button class="btn" disabled={backupBusy} onclick={() => { mirrorDir = backup.mirror.dir; mirrorEditing = true; }}>Cambiar carpeta</button><button class="btn ghost" disabled={backupBusy} onclick={() => setMirror(null)}>Desactivar</button></div>
                    {:else}
                        <p class="muted small">Si el disco de esta PC falla, los respaldos de <code>data\respaldos</code> se pierden con él. Guarda además una copia en OneDrive o en otro disco. Se cifra con la clave de la app antes de salir de Casita: OneDrive solo ve un archivo ilegible.</p>
                        <form class="row" onsubmit={e => { e.preventDefault(); setMirror(mirrorDir.trim()); }}>
                            <input class="grow" bind:value={mirrorDir} placeholder={backup.suggested || 'D:\\Respaldos\\Casita'} aria-label="Carpeta para la copia cifrada" />
                            {#if backup.suggested && !mirrorDir}<button type="button" class="btn ghost" onclick={() => mirrorDir = backup.suggested}>Usar OneDrive</button>{/if}
                            <button class="btn primary" disabled={backupBusy || !mirrorDir.trim()}>Guardar</button>
                            {#if mirrorEditing}<button type="button" class="btn ghost" onclick={() => mirrorEditing = false}>Cancelar</button>{/if}
                        </form>
                    {/if}
                    <p class="muted small">Para recuperar una copia cifrada: <code>npm run restaurar -- --descifrar "ruta\casita-….db.cifrado"</code>. Necesita la misma <code>APP_SECRET</code>: guárdala también en tu gestor de contraseñas.</p>
                </div>
            {/if}
        </section>

        <section class="panel">
            <header><h2 class="grow">Cuentas vinculadas</h2></header>
            <p class="muted small">Servicios de fuera que se configuran en su propia página. Las claves se guardan con <code>npm run secreto</code>, nunca aquí.</p>
            {#each accounts as { group, items } (group)}
                <h3 class="group">{group}</h3>
                <div class="services">
                    {#each items as a (a.name)}
                        {@const on = a.key ? linked[a.key] : undefined}
                        <article class="tile">
                            <div class="row">
                                <strong class="grow">{a.name}</strong>
                                <a class="btn" href={a.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir {a.name}">Abrir <ExternalLink size={15} /></a>
                            </div>
                            <p class="muted small">{a.what}</p>
                            {#if a.key}<span class="state small" class:ok={on === true} class:missing={on === false}>{on === true ? 'Configurado' : on === false ? 'Sin configurar' : 'Sin información'}</span>{/if}
                            {#if a.usage}<a class="small" href={a.usage} target="_blank" rel="noopener noreferrer">Ver uso y límites</a>{/if}
                        </article>
                    {/each}
                </div>
            {/each}
        </section>

        <section class="panel">
            <header><h2>Accesos rápidos</h2></header>
            <div class="row">
                {#each shortcuts as [route, label, Icon] (route)}
                    <a class="btn" href="#{route}"><Icon size={16} />{label}</a>
                {/each}
            </div>
        </section>

        <section class="panel">
            <header><h2>Comandos útiles</h2></header>
            {#each commands as [command, description] (command)}
                <div class="row command">
                    <div class="grow">
                        <code>{command}</code>
                        <p class="muted small">{description}</p>
                    </div>
                    <button class="btn" onclick={() => copy(command)} aria-label="Copiar {command}"><Copy size={16} />Copiar</button>
                </div>
            {/each}
        </section>
    </div>
{/if}

<style>
    .disk { display: grid; gap: 8px; }
    .disk p { margin: 0; }
    .disk .bar { height: 10px; border-radius: 999px; background: var(--soft, #8882); overflow: hidden; }
    .disk .bar i { display: block; height: 100%; background: var(--accent); }
    .disk.low .bar i { background: #ff9500; }
    .disk.stop .bar i { background: #ff3b30; }
    .mirror { display:grid; gap:8px; margin-top:12px; } .mirror form input { min-width:0; flex-basis:240px; }
    .admin { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); overflow-wrap: anywhere; }
    .services { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); gap: 12px; }
    article { display: flex; flex-direction: column; gap: 6px; }
    .state { display: flex; align-items: center; gap: 7px; color: var(--ink-3); }
    .state::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: currentColor; }
    .ok { color: var(--good-ink); }
    .failed { color: var(--crit-ink); }
    .missing { color: var(--warn-ink); }
    .warnline { margin-top: 8px; }
    .group { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-3); margin: 14px 0 8px; }
    .btn { min-height: 44px; text-decoration: none; }
    .command + .command { border-top: 1px solid var(--line); padding-top: 14px; }
    .command .grow { flex-basis: 240px; }
    code { user-select: all; white-space: normal; }
</style>
