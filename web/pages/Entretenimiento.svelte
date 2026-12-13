<script>
    import PantallaCancion from '../components/PantallaCancion.svelte';
    import { destinosSpotify, cuentaDestino, ponerEnEcho, ponerEnTv } from '../lib/spotify-destinos.js';
    let cancion = $state(false);
    // Entretenimiento: Spotify y "seguir viendo" (Ahora), series y películas (Sonarr/Radarr), estrenos, pedidos y descargas.
    // Los servicios corren en esta PC; si falta alguno, cada pestaña explica qué configurar en vez de fallar.
    import { api, post, del, ui, toast, changed } from '../lib/api.svelte.js';
    import Head from '../components/Head.svelte';
    import { Music, Tv, Film, CalendarClock, Inbox, Download, Play, Pause, SkipBack, SkipForward, Volume2, Search, Plus, Check, X, ShieldAlert, RefreshCw, Speaker, Smartphone, Monitor } from '@lucide/svelte';

    const TABS = [
        { id: 'ahora', label: 'Ahora', icon: Music }, { id: 'series', label: 'Series', icon: Tv }, { id: 'peliculas', label: 'Películas', icon: Film },
        { id: 'estrenos', label: 'Estrenos', icon: CalendarClock }, { id: 'pedidos', label: 'Pedidos', icon: Inbox }, { id: 'descargas', label: 'Descargas', icon: Download, admin: true },
    ];
    const SETUP = {
        sonarr: ['SONARR_URL', 'SONARR_API_KEY', 'SONARR_ROOT_FOLDER', 'SONARR_QUALITY_PROFILE'],
        radarr: ['RADARR_URL', 'RADARR_API_KEY', 'RADARR_ROOT_FOLDER', 'RADARR_QUALITY_PROFILE'],
        qbittorrent: ['QBITTORRENT_URL', 'QBITTORRENT_USER', 'QBITTORRENT_PASSWORD'],
        jellyfin: ['JELLYFIN_URL', 'JELLYFIN_API_KEY'], spotify: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
    };
    const NAMES = { sonarr: 'Sonarr', radarr: 'Radarr', qbittorrent: 'qBittorrent', jellyfin: 'Jellyfin', bazarr: 'Bazarr', prowlarr: 'Prowlarr', spotify: 'Spotify' };

    const initial = new URLSearchParams(location.hash.split('?')[1]);
    let tab = $state(TABS.some(t => t.id === initial.get('vista')) ? initial.get('vista') : 'ahora');
    let status = $state(null), spotify = $state(null), playing = $state(null), devices = $state([]), resume = $state([]);
    let lists = $state({ series: null, movies: null }), errors = $state({}), term = $state(''), results = $state(null), searching = $state(false);
    let calendar = $state(null), requests = $state([]), torrents = $state(null), quarantine = $state([]), busy = $state(false), musicTerm = $state(''), music = $state(null);
    const admin = $derived(!!status?.admin);
    const ready = name => !!status?.services?.[name]?.configured;
    const kindOf = () => tab === 'series' ? 'series' : 'movies';
    const service = () => tab === 'series' ? 'sonarr' : 'radarr';
    const idKey = () => tab === 'series' ? 'tvdbId' : 'tmdbId';
    const iso = date => date.toISOString().slice(0, 10);
    const when = value => value ? new Date(value).toLocaleDateString('es-PA', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
    const episode = item => item.season != null && item.episode != null ? `T${item.season} · E${item.episode}${item.episodeTitle ? ' · ' + item.episodeTitle : ''}` : '';
    const tone = text => /Lista/.test(text) ? 'good' : /Bajando|Buscando|Importando/.test(text) ? 'warn' : /Error/.test(text) ? 'crit' : '';
    const speed = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB/s' : Math.round((bytes || 0) / 1024) + ' KB/s';
    const eta = seconds => !seconds || seconds >= 8640000 ? '' : seconds < 3600 ? Math.ceil(seconds / 60) + ' min' : Math.round(seconds / 3600) + ' h';
    const remember = (key, error) => { errors = { ...errors, [key]: error?.message || null }; };

    async function loadStatus() {
        status = await api('/api/media/status').catch(error => ({ services: {}, admin: false, error: error.message }));
        spotify = await api('/api/spotify/status').catch(() => ({ configured: false, connected: false }));
    }
    async function loadNow() {
        if (spotify?.connected) {
            playing = await api('/api/spotify/now-playing').then(v => v?.title ? v : null).catch(error => { remember('spotify', error); return null; });
            devices = await api('/api/spotify/devices').catch(() => []);
        }
        if (ready('jellyfin')) resume = await api('/api/media/jellyfin/resume').catch(error => { remember('jellyfin', error); return []; });
    }
    async function loadList(kind) {
        if (!ready(kind === 'series' ? 'sonarr' : 'radarr')) return;
        try { lists = { ...lists, [kind]: await api('/api/media/' + kind) }; remember(kind, null); } catch (error) { remember(kind, error); }
    }
    async function loadCalendar() {
        const from = new Date(), to = new Date(Date.now() + 30 * 864e5), range = `from=${iso(from)}&to=${iso(to)}`;
        const parts = await Promise.all([ready('sonarr') ? api('/api/media/series/calendar?' + range).catch(() => []) : [],
            ready('radarr') ? api('/api/media/movies/calendar?' + range).catch(() => []) : []]);
        calendar = parts.flat().filter(item => item.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    }
    async function loadDownloads() {
        if (!admin) return;
        torrents = ready('qbittorrent') ? await api('/api/media/torrents').catch(error => { remember('qbittorrent', error); return []; }) : null;
        quarantine = await api('/api/media/quarantine').catch(() => []);
    }
    const loadRequests = async () => { requests = await api('/api/media/requests').catch(() => []); };

    $effect(() => { ui.refresh; loadStatus(); });
    $effect(() => {
        ui.refresh; if (!status) return;
        if (tab === 'ahora') loadNow();
        else if (tab === 'series' || tab === 'peliculas') loadList(kindOf());
        else if (tab === 'estrenos') loadCalendar();
        else if (tab === 'descargas') loadDownloads();
        if (tab === 'pedidos' || tab === 'series' || tab === 'peliculas') loadRequests();
    });
    $effect(() => { if (initial.get('spotify') === 'ok') toast('Spotify conectado'); else if (initial.get('spotify') === 'error') toast('No se pudo conectar Spotify. Intenta de nuevo.', true); });
    // la dirección #entretenimiento?vista=… elige la pestaña también si la página ya estaba abierta (enlaces del Inicio o del asistente)
    $effect(() => {
        const follow = () => { const v = new URLSearchParams(location.hash.split('?')[1]).get('vista'); if (TABS.some(t => t.id === v) && v !== tab) { tab = v; results = null; } };
        addEventListener('hashchange', follow); return () => removeEventListener('hashchange', follow);
    });
    function choose(id) { tab = id; results = null; term = ''; history.replaceState(null, '', '#entretenimiento?vista=' + id); }

    // elegir dónde suena una lista: aparatos de Spotify, TV LG (abre Spotify sola) y avisos de Alexa sin vincular
    let picking = $state(null), targets = $state(null), opening = $state('');
    async function pickTarget(list) {
        picking = list; targets = null;
        try { targets = await destinosSpotify(); } catch (error) { toast(error.message, true); picking = null; }
    }
    async function playOn(d) {
        const list = picking; picking = null;
        await control('playlist', { uri: list.uri, ...cuentaDestino(d) });
    }
    // la Echo pone la lista con la cuenta de Spotify que ella tiene vinculada
    async function playOnEcho(echo) {
        const list = picking; picking = null;
        try { await ponerEnEcho(echo, list); toast('Pidiéndole a ' + echo.name + ' que ponga ' + list.title); }
        catch (error) { toast(error.message, true); }
    }
    async function setSharing(on) {
        try { spotify = { ...spotify, ...(await post('/api/spotify/share', { on })) }; toast(on ? 'Tus aparatos quedan compartidos con la casa' : 'Dejaste de compartir tus aparatos'); }
        catch (error) { toast(error.message, true); }
    }
    async function playOnTv(tv) {
        opening = tv.id;
        try { await ponerEnTv(tv, picking.uri); picking = null; toast('Sonando en ' + tv.name); setTimeout(loadNow, 600); }
        catch (error) { toast(error.message, true); }
        opening = '';
    }
    async function control(action, body = {}) {
        // si lo que suena viene de la cuenta compartida de la casa, se controla con esa cuenta
        if (playing?.shared && body.shared === undefined) body = { ...body, shared: true };
        try { await post('/api/spotify/' + action, body); setTimeout(loadNow, 400); } catch (error) { toast(error.message, true); }
    }
    async function searchTitles(e) {
        e.preventDefault(); if (term.trim().length < 2) return;
        searching = true;
        try { results = await api(`/api/media/${kindOf()}/search?term=${encodeURIComponent(term.trim())}`); } catch (error) { toast(error.message, true); results = null; }
        searching = false;
    }
    async function request(item) {
        busy = true;
        try {
            const answer = await post('/api/media/' + kindOf(), { [idKey()]: item[idKey()], title: item.title });
            toast(answer.requested ? `Pedido enviado: ${item.title}. Falta el OK del administrador.` : `${item.title} agregada. Buscando…`);
            results = null; term = ''; changed();
        } catch (error) { toast(error.message, true); }
        busy = false;
    }
    async function decide(item, verdict) {
        try { await post(`/api/media/requests/${item.id}/${verdict}`, {}); toast(verdict === 'approve' ? `${item.title} aprobada` : 'Pedido rechazado'); changed(); } catch (error) { toast(error.message, true); }
    }
    async function torrent(item, action) {
        try {
            if (action === 'remove') { if (!confirm(`¿Quitar "${item.name}" de las descargas? Los archivos no se borran.`)) return; await del('/api/media/torrents/' + item.hash); }
            else await post(`/api/media/torrents/${item.hash}/${action}`, {});
            loadDownloads();
        } catch (error) { toast(error.message, true); }
    }
    async function sweep() {
        try { const result = await post('/api/media/sweep', {}); toast(`Revisión lista${result?.checked != null ? ` · ${result.checked} archivos` : ''}`); loadDownloads(); } catch (error) { toast(error.message, true); }
    }
    async function searchMusic(e) {
        e.preventDefault(); if (musicTerm.trim().length < 2) return;
        try { music = await api('/api/spotify/search?term=' + encodeURIComponent(musicTerm.trim())); } catch (error) { toast(error.message, true); }
    }
    const pending = $derived(requests.filter(r => r.state === 'pending'));
    const visibleTabs = $derived(TABS.filter(t => !t.admin || admin));
    const deviceIcon = type => /speaker/i.test(type) ? Speaker : /smartphone/i.test(type) ? Smartphone : Monitor;
</script>

{#snippet setup(name, extra = '')}
    <section class="panel setup-card">
        <span class="icon-badge"><ShieldAlert size={20} /></span>
        <div class="grow">
            <b>Falta conectar {NAMES[name]}</b>
            <p class="muted small">{#if admin}Instálalo en esta PC (fase 0 del plan de entretenimiento) y guarda estos valores con <code>npm run secreto</code>:{:else}El administrador todavía no lo ha instalado.{/if}</p>
            {#if admin}<ul class="vars">{#each SETUP[name] || [] as v}<li><code>{v}</code></li>{/each}</ul>{#if extra}<p class="muted small">{extra}</p>{/if}{/if}
        </div>
    </section>
{/snippet}
{#snippet failure(key)}{#if errors[key]}<p class="warn-line"><ShieldAlert size={15} />{errors[key]}</p>{/if}{/snippet}
{#snippet poster(item, Icon)}<span class="poster">{#if item.poster || item.image}<img src={item.poster || item.image} alt="" loading="lazy" referrerpolicy="no-referrer" />{:else}<Icon size={20} />{/if}</span>{/snippet}

<Head title="Entretenimiento" eyebrow="Música, series y películas" />

<nav class="tabs" aria-label="Partes de Entretenimiento">
    {#each visibleTabs as item (item.id)}<button class:chosen={tab === item.id} onclick={() => choose(item.id)}><item.icon size={15} />{item.label}{#if item.id === 'pedidos' && pending.length}<span class="count">{pending.length}</span>{/if}</button>{/each}
</nav>

{#if !status}<p class="muted">Cargando…</p>
{:else if tab === 'ahora'}
    <div class="grid">
        <section class="panel now">
            <header><Music size={17} /><h2 class="grow">Sonando ahora</h2>{#if spotify?.connected}<button class="btn ghost sm" onclick={loadNow} aria-label="Actualizar"><RefreshCw size={14} /></button>{/if}</header>
            {#if !spotify?.configured}{@render setup('spotify', 'Crea una app gratis en developer.spotify.com y registra la misma dirección de retorno. Controlar la música requiere Spotify Premium.')}
            {:else if !spotify.connected}
                <p class="muted">Conecta tu cuenta para ver lo que suena y controlarlo desde aquí. Cada perfil conecta su propia cuenta.</p>
                <a class="btn primary" href="/api/spotify/auth">Conectar Spotify</a>
            {:else}
                {@render failure('spotify')}
                {#if playing}
                    <button class="track" aria-label="Abrir la canción" onclick={() => cancion = true}>{@render poster(playing, Music)}<span class="grow"><b>{playing.title}</b><span class="muted small">{playing.artists.join(', ')}</span>{#if playing.device}<span class="muted small">En {playing.device.name}{playing.shared ? ' · cuenta compartida' : ''}</span>{/if}</span></button>
                    <div class="controls">
                        <button class="round" onclick={() => control('previous')} aria-label="Anterior"><SkipBack size={18} /></button>
                        <button class="round main" onclick={() => control(playing.playing ? 'pause' : 'play')} aria-label={playing.playing ? 'Pausar' : 'Reproducir'}>{#if playing.playing}<Pause size={22} />{:else}<Play size={22} />{/if}</button>
                        <button class="round" onclick={() => control('next')} aria-label="Siguiente"><SkipForward size={18} /></button>
                    </div>
                    {#if playing.device?.volume != null}<label class="volume"><Volume2 size={16} /><input type="range" min="0" max="100" value={playing.device.volume} onchange={e => control('volume', { pct: Number(e.currentTarget.value) })} aria-label="Volumen" /></label>{/if}
                {:else}<p class="muted">No suena nada ahora. Elige un aparato o pon una lista.</p>{/if}
                {#if devices.length}<div class="devices">{#each devices as d (d.id)}{@const Icon = deviceIcon(d.type)}<button class="chip-btn" class:on={d.active} onclick={() => control('transfer', { deviceId: d.id })}><Icon size={14} />{d.name}</button>{/each}</div>{/if}
                <label class="share"><input type="checkbox" checked={!!spotify.sharing} onchange={e => setSharing(e.currentTarget.checked)} /><span>Compartir mis aparatos de Spotify (TV, Alexa) con la casa<small class="muted">Los demás perfiles podrán poner música en ellos y ver lo que suena en tu cuenta.</small></span></label>
                {#if spotify.houseShared}<p class="muted small">Otro perfil comparte sus aparatos: aparecen al tocar Poner.</p>{/if}
                <form class="search" onsubmit={searchMusic}><Search size={16} /><input bind:value={musicTerm} placeholder="Buscar una canción o lista…" aria-label="Buscar en Spotify" /></form>
                {#if music}
                    {@const results = [...(music.tracks || []).slice(0, 6).map(s => ({ ...s, kind: 'track' })), ...(music.playlists || []).slice(0, 6).map(p => ({ ...p, kind: 'playlist' }))]}
                    {#if results.length}<ul class="rows">{#each results as item (item.uri)}<li>{@render poster(item, Music)}<span class="grow result"><span class="name">{item.title}</span><span class="muted small">{#if item.kind === 'playlist'}<span class="tag-playlist">Playlist</span>{:else}{item.artists.join(', ')}{/if}</span></span><button class="btn sm" onclick={() => pickTarget(item)}><Play size={14} />Poner</button></li>{/each}</ul>
                    {:else}<p class="muted small">Sin resultados para “{musicTerm}”.</p>{/if}
                {/if}
            {/if}
        </section>
        {#if picking}
            <div class="sheet-bg" role="presentation" onclick={() => picking = null}></div>
            <div class="sheet" role="dialog" aria-label="Elegir dónde suena">
                <header><Music size={17} /><h2 class="grow">¿Dónde suena “{picking.title}”?</h2><button class="btn sm" onclick={() => picking = null}>Cerrar</button></header>
                {#if !targets}<p class="muted">Buscando aparatos…</p>
                {:else}
                    <ul class="targets">
                        {#each targets.devices as d (d.id)}{@const Icon = deviceIcon(d.type)}
                            <li><button onclick={() => playOn(d)}><Icon size={18} /><span class="grow">{d.name}</span>{#if d.active}<small class="muted">Sonando aquí</small>{:else if d.shared}<small class="muted">Cuenta compartida</small>{/if}</button></li>
                        {/each}
                        {#each targets.echos as echo (echo.serial)}
                            <li><button onclick={() => playOnEcho(echo)}><Speaker size={18} /><span class="grow">{echo.name}</span><small class="muted">Con el Spotify de la Alexa</small></button></li>
                        {/each}
                        {#each targets.tvs as tv (tv.id)}
                            <li><button disabled={!!opening} onclick={() => playOnTv(tv)}><Tv size={18} /><span class="grow">{tv.name}</span><small class="muted">{opening === tv.id ? 'Abriendo Spotify…' : tv.online ? 'Abre Spotify en la TV' : 'Enciende la TV y abre Spotify'}</small></button></li>
                        {/each}
                    </ul>
                    {#if !targets.devices.length && !targets.tvs.length && !targets.echos?.length}<p class="muted">Spotify no ve ningún aparato ahora.</p>{/if}
                    <p class="muted small">¿Falta este teléfono o la computadora? Abre la app de Spotify ahí un momento y vuelve a tocar Poner. <a href="spotify:" class="link">Abrir Spotify</a></p>
                    {#if targets.alexas.length}<p class="muted small">Veo {targets.alexas.length === 1 ? 'una Alexa' : targets.alexas.length + ' Alexa'} en la red ({targets.alexas.map(a => a.name).join(', ')}) que Spotify todavía no ve. En la app Alexa: Más › Ajustes › Música y podcasts › Spotify › Vincular cuenta.</p>{/if}
                {/if}
            </div>
        {/if}
        <section class="panel">
            <header><Tv size={17} /><h2 class="grow">Seguir viendo</h2></header>
            {#if !ready('jellyfin')}{@render setup('jellyfin')}
            {:else}{@render failure('jellyfin')}
                {#if resume.length}<ul class="rows">{#each resume as item (item.id)}<li>{@render poster({}, Film)}<div class="grow"><b>{item.series || item.title}</b>{#if item.series}<span class="muted small">{item.title}</span>{/if}<span class="bar"><i style:width="{Math.round(item.progress)}%"></i></span></div></li>{/each}</ul>
                {:else}<p class="muted">Nada a medio ver.</p>{/if}
            {/if}
        </section>
    </div>
{:else if tab === 'series' || tab === 'peliculas'}
    {@const kind = kindOf()}
    {#if !ready(service())}{@render setup(service())}
    {:else}
        <section class="panel">
            <form class="search" onsubmit={searchTitles}><Search size={16} /><input bind:value={term} placeholder={tab === 'series' ? 'Buscar una serie para agregar…' : 'Buscar una película para agregar…'} aria-label="Buscar" /><button class="btn primary sm" disabled={searching || term.trim().length < 2}>{searching ? 'Buscando…' : 'Buscar'}</button></form>
            {#if results}
                {#if results.length}<ul class="rows">{#each results.slice(0, 12) as item (item[idKey()])}<li>{@render poster(item, tab === 'series' ? Tv : Film)}<div class="grow"><b>{item.title}</b><span class="muted small">{item.year || ''}</span></div><button class="btn sm" disabled={busy} onclick={() => request(item)}><Plus size={14} />{admin ? 'Agregar' : 'Pedir'}</button></li>{/each}</ul>
                {:else}<p class="muted">Sin resultados.</p>{/if}
            {/if}
        </section>
        {@render failure(kind)}
        {#if lists[kind]?.length}
            <div class="cards">{#each lists[kind] as item (item.id)}<article class="panel title-card">{@render poster(item, tab === 'series' ? Tv : Film)}<div class="grow"><b>{item.title}</b><span class="muted small">{item.year || ''}{item.next ? ` · próximo ${when(item.next)}` : ''}</span><span class="chip {tone(item.status)}">{item.status}</span></div></article>{/each}</div>
        {:else if lists[kind]}<p class="muted">Todavía no siguen ninguna. Búscala arriba para agregarla.</p>{/if}
        {#if requests.some(r => r.kind === kind && r.state === 'pending')}<p class="muted small">{requests.filter(r => r.kind === kind && r.state === 'pending').length} pedidos esperan el OK del administrador.</p>{/if}
    {/if}
{:else if tab === 'estrenos'}
    {#if !ready('sonarr') && !ready('radarr')}{@render setup('sonarr')}
    {:else if calendar?.length}
        <section class="panel"><ul class="rows">{#each calendar as item, i (i)}<li><span class="date">{when(item.date)}</span><div class="grow"><b>{item.title}</b><span class="muted small">{episode(item)}</span></div><span class="chip {tone(item.status)}">{item.status}</span></li>{/each}</ul></section>
    {:else if calendar}<p class="muted">Nada en los próximos 30 días.</p>{:else}<p class="muted">Cargando…</p>{/if}
{:else if tab === 'pedidos'}
    <section class="panel">
        {#if requests.length}<ul class="rows">{#each [...requests].reverse() as item (item.id)}<li>{@render poster({}, item.kind === 'series' ? Tv : Film)}<div class="grow"><b>{item.title || 'Sin título'}</b><span class="muted small">{item.kind === 'series' ? 'Serie' : 'Película'} · {new Date(item.created).toLocaleDateString('es-PA')}</span></div>
            {#if item.state === 'pending' && admin}<button class="btn sm primary" onclick={() => decide(item, 'approve')}><Check size={14} />Aprobar</button><button class="btn sm ghost" onclick={() => decide(item, 'reject')} aria-label="Rechazar"><X size={14} /></button>
            {:else}<span class="chip {item.state === 'approved' ? 'good' : item.state === 'rejected' ? 'crit' : 'warn'}">{item.state === 'approved' ? 'Aprobado' : item.state === 'rejected' ? 'Rechazado' : 'Esperando'}</span>{/if}</li>{/each}</ul>
        {:else}<p class="muted">No hay pedidos. Desde Series o Películas se busca un título y se pide con un toque.</p>{/if}
    </section>
{:else if tab === 'descargas' && admin}
    <div class="grid">
        <section class="panel">
            <header><Download size={17} /><h2 class="grow">Descargas</h2>{#if ready('qbittorrent')}<button class="btn ghost sm" onclick={loadDownloads} aria-label="Actualizar"><RefreshCw size={14} /></button>{/if}</header>
            {#if !ready('qbittorrent')}{@render setup('qbittorrent', 'Pon la lista de nombres excluidos del plan (Opciones › Descargas) antes de bajar nada.')}
            {:else}{@render failure('qbittorrent')}
                {#if torrents?.length}<ul class="rows">{#each torrents as item (item.hash)}<li><div class="grow"><b class="clip">{item.name}</b><span class="bar"><i style:width="{Math.round(item.progress * 100)}%"></i></span><span class="muted small">{item.status}{item.speed ? ` · ${speed(item.speed)}` : ''}{eta(item.eta) ? ` · faltan ${eta(item.eta)}` : ''}</span></div>
                    {#if item.status === 'En pausa'}<button class="btn sm ghost" onclick={() => torrent(item, 'resume')} aria-label="Reanudar"><Play size={14} /></button>{:else}<button class="btn sm ghost" onclick={() => torrent(item, 'pause')} aria-label="Pausar"><Pause size={14} /></button>{/if}
                    <button class="btn sm ghost" onclick={() => torrent(item, 'remove')} aria-label="Quitar"><X size={14} /></button></li>{/each}</ul>
                {:else}<p class="muted">No baja nada ahora.</p>{/if}
            {/if}
        </section>
        <section class="panel">
            <header><ShieldAlert size={17} /><h2 class="grow">Guardián y cuarentena</h2>{#if status.guard}<button class="btn sm" onclick={sweep}>Revisar ahora</button>{/if}</header>
            {#if !status.guard}<p class="muted small">Revisa cada descarga terminada: solo deja pasar video y subtítulos, comprueba que el archivo sea video de verdad y lo analiza con Windows Defender. Para activarlo, guarda con <code>npm run secreto</code> tres carpetas: <code>MEDIA_DOWNLOADS</code>, <code>MEDIA_LIBRARY</code> y <code>MEDIA_QUARANTINE</code>.</p>
            {:else if quarantine.length}<ul class="rows">{#each quarantine as item, i (i)}<li><div class="grow"><b class="clip">{item.name || item.file}</b><span class="muted small">{item.reason}</span></div></li>{/each}</ul>
            {:else}<p class="muted">Nada en cuarentena.</p>{/if}
        </section>
    </div>
{/if}

{#if cancion}<PantallaCancion onclose={() => cancion = false} />{/if}

<style>
    .tabs { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:var(--gap); }
    .tabs button { display:inline-flex; align-items:center; gap:6px; padding:8px 13px; border-radius:999px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink-2); font-size:14px; cursor:pointer; }
    .tabs button.chosen { background:var(--accent-soft); border-color:var(--accent); color:var(--accent-ink); font-weight:600; }
    .count { min-width:18px; height:18px; padding:0 5px; border-radius:9px; background:var(--accent); color:var(--brand-ink, #fff); font-size:11px; display:grid; place-items:center; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:var(--gap); align-items:start; }
    .panel > header { display:flex; align-items:center; gap:8px; }
    .panel > header h2 { margin:0; font-size:17px; }
    .setup-card { flex-direction:row; align-items:flex-start; gap:12px; }
    .setup-card p { margin:3px 0 0; }
    .icon-badge { width:36px; height:36px; border-radius:12px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }
    .vars { margin:8px 0 0; padding-left:18px; display:flex; flex-direction:column; gap:3px; font-size:13px; }
    code { font-size:12px; padding:1px 5px; border-radius:6px; background:var(--surface-2); border:1px solid var(--line); overflow-wrap:anywhere; }
    .track { width:100%; padding:0; border:0; background:none; color:inherit; font:inherit; text-align:left; overflow-wrap:anywhere; cursor:pointer; display:flex; gap:12px; align-items:center; }
    .track .grow, .rows .grow, .title-card .grow { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .poster { width:52px; height:52px; border-radius:10px; overflow:hidden; display:grid; place-items:center; background:var(--surface-2); color:var(--ink-3); flex:none; }
    .poster img { width:100%; height:100%; object-fit:cover; }
    .title-card .poster { width:64px; height:92px; }
    .controls { display:flex; justify-content:center; gap:14px; }
    .round { width:44px; height:44px; border-radius:50%; border:1px solid var(--line); background:var(--surface-2); color:var(--ink); display:grid; place-items:center; cursor:pointer; }
    .round.main { width:54px; height:54px; background:var(--accent); color:var(--brand-ink, #fff); border:0; }
    .volume { display:flex; align-items:center; gap:10px; color:var(--ink-3); }
    .volume input { flex:1; accent-color:var(--accent); }
    .devices { display:flex; flex-wrap:wrap; gap:6px; }
    .result { display:flex; flex-direction:column; gap:2px; min-width:0; } .result .name { overflow-wrap:anywhere; }
    .tag-playlist { display:inline-block; font-size:11px; font-weight:600; padding:1px 7px; border-radius:999px; background:var(--accent-soft, rgba(30,215,96,.15)); color:var(--accent-ink, inherit); }
    .share { display:flex; gap:10px; align-items:flex-start; font-size:13.5px; padding:8px 0; } .share input { margin-top:3px; width:18px; height:18px; flex:none; }
    .share span { display:flex; flex-direction:column; gap:2px; }
    .sheet-bg { position:fixed; inset:0; background:rgba(0,0,0,.35); z-index:60; }
    .sheet { position:fixed; left:50%; bottom:max(16px, env(safe-area-inset-bottom)); transform:translateX(-50%); width:min(460px, calc(100vw - 20px)); max-height:75vh; overflow:auto; z-index:61; background:var(--surface); border:1px solid var(--line); border-radius:18px; padding:14px; box-shadow:0 18px 50px rgba(0,0,0,.3); display:grid; gap:10px; }
    .sheet header { display:flex; align-items:center; gap:8px; } .sheet h2 { font-size:15px; margin:0; }
    .targets { list-style:none; margin:0; padding:0; display:grid; gap:6px; }
    .targets button { width:100%; min-height:48px; display:flex; align-items:center; gap:10px; padding:8px 12px; border:1px solid var(--line); border-radius:12px; background:var(--surface-2); color:var(--ink); font:inherit; text-align:left; cursor:pointer; }
    .targets button:disabled { opacity:.6; } .targets small { flex:none; }
    .chip-btn { display:inline-flex; align-items:center; gap:5px; padding:6px 11px; border-radius:999px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink-2); font-size:13px; cursor:pointer; }
    .chip-btn.on { border-color:var(--accent); color:var(--accent-ink); background:var(--accent-soft); }
    .search { display:flex; align-items:center; gap:8px; }
    .search :global(svg) { color:var(--ink-3); flex:none; }
    .search input { flex:1; min-width:0; }
    .rows { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; }
    .rows li { display:flex; align-items:center; gap:10px; padding:10px 0; border-top:1px solid var(--line); }
    .rows li:first-child { border-top:0; }
    .rows .poster { width:42px; height:42px; }
    .date { width:84px; flex:none; font-size:13px; color:var(--accent-ink); font-weight:600; }
    .cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:10px; margin-top:var(--gap); }
    .title-card { flex-direction:row; align-items:flex-start; gap:12px; padding:12px; }
    .title-card .chip { align-self:flex-start; margin-top:4px; }
    .bar { display:block; height:5px; border-radius:3px; background:var(--surface-2); overflow:hidden; margin:4px 0 2px; }
    .bar i { display:block; height:100%; background:var(--accent); }
    .clip { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .warn-line { display:flex; gap:7px; align-items:center; color:var(--warn-ink); font-size:13px; margin:0; }
    @media(max-width:600px){
        .grid { grid-template-columns:minmax(0,1fr); }
        .tabs { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); }
        .tabs button { justify-content:center; padding:8px 6px; font-size:13px; }
        .cards { grid-template-columns:minmax(0,1fr); }
        .search { flex-wrap:wrap; } .search input { flex-basis:calc(100% - 30px); } .search .btn { width:100%; }
    }
    /* teléfono: nada cortado y botones de al menos 40 px para el dedo (informe de npm run capturas) */
    @media(max-width:600px){ .tabs button { min-height:40px; } }
</style>
