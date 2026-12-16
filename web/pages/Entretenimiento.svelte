<script>
    import PantallaCancion from '../components/PantallaCancion.svelte';
    import { destinosSpotify, cuentaPista, pasarA, moverA, hace, ponerEnTv, ponerEnEcho, miIphoneAparte, pasarAMiIphone } from '../lib/spotify-destinos.js';
    import { musica, suscribirMusica, enviarMusica, refrescarMusica } from '../lib/musica.svelte.js';
    import { hidratarEquipos } from '../lib/equipos.svelte.js';
    import PonerEn from '../components/musica/PonerEn.svelte';
    import ListaDetalle from '../components/musica/ListaDetalle.svelte';
    import Esqueleto from '../components/musica/Esqueleto.svelte';
    import { fade } from 'svelte/transition';
    hidratarEquipos();   // las Echo de «Sonando en la casa» pintan al instante con lo último que se supo
    let cancion = $state(false), echosSonando = $state(0);
    // Los enlaces antiguos de Inicio con vista=ahora conservan música y acceso a Seguir viendo.
    // Los servicios corren en esta PC; si falta alguno, cada pestaña explica qué configurar en vez de fallar.
    import { api, post, del, ui, toast, changed } from '../lib/api.svelte.js';
    import AlexaPanel from '../components/AlexaPanel.svelte';
    import Biblioteca from '../components/entretenimiento/Biblioteca.svelte';
    import { Music, Tv, Film, CalendarClock, Inbox, Download, Play, Pause, SkipBack, SkipForward, Volume2, Search, Plus, Check, X, ShieldAlert, RefreshCw, Speaker, Smartphone, Monitor, ChevronDown, Type, Maximize2, Lock } from '@lucide/svelte';

    const TABS = [
        { id: 'peliculas', label: 'Películas' }, { id: 'series', label: 'Series' },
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
    // desde el aviso «Toca para abrir Spotify»: abre la canción en grande con el botón para abrir Spotify en este teléfono
    let abrirSpotify = $state('');
    function desdeAviso() {
        const q = new URLSearchParams(location.hash.split('?')[1]);
        if (q.get('cancion') !== '1') return;
        abrirSpotify = q.get('abrir') || '';
        cancion = true;
        history.replaceState(null, '', '#entretenimiento?vista=musica');
    }
    let tab = $state(TABS.some(t => t.id === initial.get('vista')) ? initial.get('vista') : 'ahora');
    let latest = $state([]), filtro = $state(''), buscar = $state(false), pedir = $state(false);
    let anterior = $state(initial.get('vista') === 'ahora');
    let status = $state(null), cuenta = $state(null), resume = $state([]);
    // Lo que suena y lo último que sonó salen del almacén compartido de música (un solo sondeo para toda la app).
    const playing = $derived(musica.spotify);
    const ultima = $derived(musica.ultima);
    // El reproductor también puede recibir audio de la casa sin una cuenta local.
    const cuentaVista = $derived(cuenta ?? musica.cuenta);
    const spotify = $derived(playing && !cuentaVista?.connected ? { ...cuentaVista, configured: true, connected: true } : cuentaVista);
    let lists = $state({ series: null, movies: null }), errors = $state({}), term = $state(''), results = $state(null), searching = $state(false);
    let calendar = $state(null), requests = $state([]), torrents = $state(null), quarantine = $state([]), busy = $state(false), musicTerm = $state(''), music = $state(null);
    const admin = $derived(!!status?.admin);
    const local = ['localhost','127.0.0.1'].includes(location.hostname);
    const prowlarr = $derived(status?.services?.prowlarr);
    const sinIndices = $derived(!!status && !status.error && (!prowlarr?.configured || prowlarr.indexers === 0));
    const verificar = $derived(!sinIndices && (!prowlarr?.ok || prowlarr.indexers == null));
    const espera = 'Esperando indexadores';
    const estado = item => sinIndices && item.status === 'Falta' ? espera : item.status;
    const ready = name => !!status?.services?.[name]?.configured;
    const kindOf = () => tab === 'series' ? 'series' : 'movies';
    const service = () => tab === 'series' ? 'sonarr' : 'radarr';
    const idKey = () => tab === 'series' ? 'tvdbId' : 'tmdbId';
    const iso = date => date.toLocaleDateString('en-CA');   // día local: en UTC, después de las 7 p. m. ya sería mañana
    const when = value => value ? new Date(value.length===10 ? value+'T12:00:00' : value).toLocaleDateString('es-PA', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
    const episode = item => item.season != null && item.episode != null ? `T${item.season} · E${item.episode}${item.episodeTitle ? ' · ' + item.episodeTitle : ''}` : '';
    const tone = text => /Lista/.test(text) ? 'good' : /Bajando|Buscando|Importando/.test(text) ? 'warn' : /Error/.test(text) ? 'crit' : '';
    const speed = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB/s' : Math.round((bytes || 0) / 1024) + ' KB/s';
    const eta = seconds => !seconds || seconds >= 8640000 ? '' : seconds < 3600 ? Math.ceil(seconds / 60) + ' min' : Math.round(seconds / 3600) + ' h';
    const remember = (key, error) => { errors = { ...errors, [key]: error?.message || null }; };

    // Música no espera al estado de Jellyfin y compañía: cada consulta llega por su lado.
    function loadStatus() {
        api('/api/spotify/status').catch(() => ({ configured: false, connected: false })).then(valor => cuenta = valor);
        return api('/api/media/status').catch(error => ({ services: {}, admin: false, error: error.message })).then(valor => status = valor);
    }
    let listas = $state(null), todas = $state(false), poner = $state(null), avance = $state(0);
    // Listas y aparatos; lo que suena lo trae el almacén de música.
    async function loadNow() {
        if (!cuenta?.connected) { listas = []; return; }
        if (!listas) api('/api/spotify/playlists').then(v => listas = Array.isArray(v) ? v : []).catch(() => listas = []);
        loadPoner();
    }
    $effect(() => { if (tab === 'ahora') return suscribirMusica(); });
    $effect(() => { if (tab === 'ahora' && cuenta) loadNow(); });
    $effect(() => { avance = playing?.progressMs || 0; });
    // «Poner en»: solo aparatos de Spotify Connect, los propios y los de la casa que otro perfil comparte
    // además de Spotify Connect: la TV (se enciende y abre Spotify), las Echo por Alexa y «Mi iPhone» aunque Spotify aún no lo vea
    let ponerExtra = $state({ tvs: [], echos: [], iphone: false });
    async function loadPoner() {
        const t = await destinosSpotify().catch(() => null);
        poner = t?.devices || [];
        ponerExtra = { tvs: t?.tvs || [], echos: t?.echos || [], iphone: miIphoneAparte(t) };
    }
    let ponerOcupado = $state('');
    async function ponerOtro(tipo, destino) {
        if (ponerOcupado) return;
        if (tipo !== 'iphone' && !playing?.uri) { toast('Pon una canción primero y luego elige dónde suena.', true); return; }
        ponerOcupado = destino?.name || 'Mi iPhone';
        try {
            if (tipo === 'iphone') { const r = await pasarAMiIphone(playing, avance); if (r.via !== 'abrir') toast(r.mensaje, r.via === 'sin-avisos'); }
            else if (tipo === 'tv') { await ponerEnTv(destino, playing.uri); toast('Listo: ' + destino.name + ' con Spotify.'); }
            else { await ponerEnEcho(destino, playing); toast('Se pidió la canción a ' + destino.name + '.'); }
            setTimeout(refrescarMusica, 600);
        } catch (error) { toast(error.message, true); }
        finally { ponerOcupado = ''; }
    }
    async function moverAqui(d) {
        if (ponerOcupado) return;
        if (!playing) { toast('Pon una canción primero y luego elige dónde suena.', true); return; }
        ponerOcupado = d.name;
        try { const r = await moverA(playing, d, avance); if (r?.via !== 'abrir') toast(r?.via === 'aviso' ? r.mensaje : 'Listo: ' + d.name + '.'); refrescarMusica(); }
        catch (error) { toast(error.message, true); }
        finally { ponerOcupado = ''; menuAparatos = false; }
    }
    const hayPoner = $derived(!!poner?.length || !!ponerExtra.tvs.length || !!ponerExtra.echos.length || ponerExtra.iphone);
    // la barra «iPhone ▾» abre aquí mismo la lista de aparatos (antes solo desplazaba hasta «Poner en», que en la PC ya se veía)
    let menuAparatos = $state(false);
    function abrirAparatos() { menuAparatos = !menuAparatos; if (menuAparatos) loadPoner(); }
    $effect(() => {
        if (!menuAparatos) return;
        const cerrar = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest?.('.aparato-caja')) menuAparatos = false; };
        addEventListener('pointerdown', cerrar); addEventListener('keydown', cerrar);
        return () => { removeEventListener('pointerdown', cerrar); removeEventListener('keydown', cerrar); };
    });
    const reloj = ms => { const t = Math.floor((ms || 0) / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
    const enCasa = $derived((playing?.device && playing.playing ? 1 : 0) + echosSonando);
    // la barra de tiempo avanza sola mientras suena; el almacén vuelve a preguntar a Spotify cada pocos segundos
    $effect(() => {
        if (tab !== 'ahora' || !playing?.playing) return;
        const desde = Date.now(), base = playing.progressMs || 0, total = playing.durationMs || 0;
        const reloj = setInterval(() => { avance = Math.min(total || Infinity, base + Date.now() - desde); if (total && avance >= total) { clearInterval(reloj); refrescarMusica(); } }, 1000);   // al final de la canción: una sola pregunta, no una por segundo
        return () => clearInterval(reloj);
    });
    async function loadLibrary() {
        if (!ready('jellyfin')) return;
        const fetchList = path => api('/api/media/jellyfin/'+path).catch(error => { remember(path,error); return []; });
        [resume, latest] = await Promise.all([fetchList('resume'),fetchList('latest')]);
    }
    async function loadList(kind) {
        if (!ready(kind === 'series' ? 'sonarr' : 'radarr')) return;
        try { const items = await api('/api/media/' + kind); lists[kind] = items; remember(kind, null); } catch (error) { remember(kind, error); }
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
        if (!status) return;
        if (tab === 'descargas' && !admin) { choose('peliculas'); return; }
        if (tab === 'ahora') {
            if (anterior) loadLibrary();
        } else {
            loadRequests();
            if (tab === 'series' || tab === 'peliculas') {
                loadLibrary();
                loadList('movies');
                loadList('series');
                loadCalendar();
            } else if (tab === 'pedidos') {
                loadList('movies');
                loadList('series');
            } else if (tab === 'estrenos') loadCalendar();
            else if (tab === 'descargas') loadDownloads();
        }
    });
    $effect(() => { if (initial.get('spotify') === 'ok') toast('Spotify conectado'); else if (initial.get('spotify') === 'error') toast('No se pudo conectar Spotify. Intenta de nuevo.', true); });
    // la dirección #entretenimiento?vista=… elige la pestaña también si la página ya estaba abierta (enlaces del Inicio o del asistente)
    $effect(() => {
        const follow = () => {
            const v = new URLSearchParams(location.hash.split('?')[1]).get('vista');
            anterior = v === 'ahora';
            cambiar(TABS.some(t=>t.id===v) ? v : 'ahora');
        };
        desdeAviso();
        const alCambiar = () => { follow(); desdeAviso(); };
        addEventListener('hashchange', alCambiar); return () => removeEventListener('hashchange', alCambiar);
    });
    function cambiar(id) {
        tab=id;
        filtro=term='';
        buscar=pedir=false;
        results=null;
    }
    function choose(id) {
        anterior=false;
        cambiar(id);
        history.replaceState(null, '', '#entretenimiento?vista=' + (id==='ahora'?'musica':id));
    }

    // elegir dónde suena una lista o canción: el selector compartido «Poner en»
    // preferido: el último aparato, para «Ponerla otra vez» (suena directo ahí si sigue disponible)
    let picking = $state(null), preferido = $state(null), detalle = $state(null);
    const pickTarget = (item, ultimo = null) => { preferido = ultimo; picking = item; };
    async function control(action, body = {}) {
        // pausa, reproducir, siguiente y anterior: la pantalla cambia al instante y luego se corrige con la respuesta
        if (['pause', 'play', 'next', 'previous'].includes(action) && body.shared === undefined && playing) return enviarMusica(action, playing);
        if (playing?.serial && body.shared === undefined) {
            const serial = playing.serial;
            try {
                if (action === 'volume') await post('/api/alexa/volume', { serial, level: body.pct });
                else await post('/api/alexa/command', { serial, action });
                refrescarMusica();
            } catch (error) { toast(error.message, true); }
            return;
        }
        // si lo que suena viene de la cuenta compartida de la casa, se controla con esa cuenta
        if (playing?.shared && body.shared === undefined) body = { ...body, ...cuentaPista(playing) };
        try { await post('/api/spotify/' + action, body); refrescarMusica(); } catch (error) { toast(error.message, true); }
    }
    async function searchTitles(e) {
        e.preventDefault(); if (term.trim().length < 2) return;
        searching = true;
        const vista=tab;
        try { const encontrados = await api(`/api/media/${kindOf()}/search?term=${encodeURIComponent(term.trim())}`); if(vista===tab) results=encontrados; } catch (error) { toast(error.message, true); results = null; }
        searching = false;
    }
    async function request(item) {
        busy = true;
        try {
            const answer = await post('/api/media/' + kindOf(), { [idKey()]: item[idKey()], title: item.title });
            toast(answer.requested ? `Pedido enviado: ${item.title}. Falta el OK del administrador.` : `${item.title} · ${sinIndices ? espera : 'Agregada'}`);
            results = null; term = ''; pedir=false; changed();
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
    async function escucharDespues(item) {
        try { await post('/api/spotify/queue', { uris: [item.uri] }); toast('Sonará después de la actual'); } catch (error) { toast(error.message || 'No se pudo agregar a la cola', true); }
    }
    const pending = $derived(requests.filter(r => r.state === 'pending'));
    function estadoPedido(item) {
        if (item.state==='rejected') return 'Rechazado';
        if (item.state==='pending') return 'Por aprobar';
        if (item.state==='waiting_indexers') return espera;
        const titulo=lists[item.kind]?.find(t=>t[item.kind==='series'?'tvdbId':'tmdbId']===item.ref);
        if (titulo && titulo.status!=='Falta') return titulo.status;
        return sinIndices ? espera : 'Aprobado';
    }
    const visibleTabs = $derived(TABS.filter(t => !t.admin || admin));
    // «Poner en»: Spotify marca como activo el último aparato aunque esté en pausa; solo se dice «Sonando» si de verdad suena ahí
    const aqui = d => !!playing?.device && (playing.device.id ? playing.device.id === d.id : d.active) && !!playing.shared === !!d.shared;
    const portada = $derived(playing?.image || (!playing && ultima?.image) || null);
    const estadoAparato = d => aqui(d) ? (playing.playing ? 'Sonando ahora' : 'En pausa') : d.shared ? 'Otra cuenta' : 'Spotify Connect';
    const deviceIcon = type => /speaker/i.test(type) ? Speaker : /smartphone/i.test(type) ? Smartphone : Monitor;
    // conectar empieza un inicio de sesión: va por POST (SEC-9) y el servidor responde con la página de Spotify
    async function conectarSpotify() {
        try { const { url } = await post('/api/spotify/auth', {}); if (/^https:\/\/accounts\.spotify\.com\//.test(url || '')) location.href = url; else throw new Error('Spotify no respondió con su página de acceso.'); }
        catch (error) { toast(error.message, true); }
    }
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
{#snippet failure(key)}{@const falla = errors[key] || (key === 'spotify' ? musica.error : null)}{#if falla}<p class="warn-line"><ShieldAlert size={15} />{falla}</p>{/if}{/snippet}
{#snippet poster(item, Icon)}<span class="poster">{#if item.poster || item.image}<img src={item.poster || item.image} alt="" loading="lazy" referrerpolicy="no-referrer" />{:else}<Icon size={20} />{/if}</span>{/snippet}

{#snippet listaDestinos()}
                    <div class="aparatos">
                        {#if ponerExtra.iphone}
                            <button class="destino" disabled={!!ponerOcupado} onclick={() => ponerOtro('iphone')}>
                                <span class="ico"><Smartphone size={17} /></span>
                                <span class="grow"><b>Mi iPhone</b><small>Abrir Spotify en tu teléfono</small></span>
                            </button>
                        {/if}
                        {#each ponerExtra.tvs as tv (tv.id)}
                            <button class="destino" disabled={!!ponerOcupado} onclick={() => ponerOtro('tv', tv)}>
                                <span class="ico"><Tv size={17} /></span>
                                <span class="grow"><b>{tv.name}</b><small>{tv.online ? 'Abrir Spotify en la TV' : 'Encender la TV y abrir Spotify'}</small></span>
                            </button>
                        {/each}
                        {#each ponerExtra.echos as e (e.serial || e.name)}
                            <button class="destino" disabled={!!ponerOcupado} onclick={() => ponerOtro('echo', e)}>
                                <span class="ico"><Speaker size={17} /></span>
                                <span class="grow"><b>{e.name}</b><small>Pedírsela a Alexa</small></span>
                            </button>
                        {/each}
                        {#each poner as d (d.id)}
                            {@const Icon = deviceIcon(d.type)}
                            <button class="destino" class:on={aqui(d) && playing.playing} disabled={!!ponerOcupado} onclick={() => moverAqui(d)}>
                                <span class="ico"><Icon size={17} /></span>
                                <span class="grow"><b>{d.name}</b><small>{estadoAparato(d)}</small></span>
                            </button>
                        {/each}
                    </div>
{/snippet}

<div class="entretenimiento">
<div class="encabezado">
    <div class="grow">
        <h1>Entretenimiento</h1>
        <span class="muted">{tab==='ahora'?'Spotify en la casa · '+(enCasa ? enCasa+(enCasa===1?' aparato sonando':' aparatos sonando') : 'nada sonando'):(ready('jellyfin')?'Biblioteca de Jellyfin':'Biblioteca y pedidos') + (lists.movies && lists.series ? ' · '+lists.movies.length+' películas · '+lists.series.length+' series' : '')}</span>
    </div>
    {#if ['peliculas','series'].includes(tab)}
        <button class="btn lupa" aria-label="Buscar en la biblioteca" aria-expanded={buscar} onclick={()=>{buscar=!buscar; filtro=''}}><Search size={19}/></button>
    {/if}
    <div class="seg categorias">
        <button aria-pressed={tab==='ahora'} onclick={()=>choose('ahora')}><Music size={17}/>Música</button>
        <button aria-pressed={tab!=='ahora'} onclick={()=>choose(tab==='ahora'?'peliculas':tab)}><Tv size={17}/>Streaming</button>
    </div>
</div>

{#if tab!=='ahora'}
    <div class="barra">
        <nav class="tabs" aria-label="Streaming">
            {#each visibleTabs as item (item.id)}
                <button class:chosen={tab===item.id} aria-pressed={tab===item.id} onclick={()=>choose(item.id)}>
                    {item.label}{#if item.id==='pedidos' && pending.length}<span class="count">{pending.length}</span>{/if}
                </button>
            {/each}
        </nav>
        {#if ['peliculas','series'].includes(tab)}
            <label class="filtro" class:buscar><Search size={16}/><input type="search" bind:value={filtro} aria-label="Filtrar biblioteca" placeholder="Buscar en la biblioteca"/></label>
        {/if}
    </div>
    {#if tab!=='series'}{@render aviso()}{/if}
{/if}

{#snippet aviso()}
    {#if status && (sinIndices || verificar) && tab!=='descargas'}
        <aside class="aviso" role="status">
            <Search size={18}/>
            <div class="grow">
                <b>{sinIndices?'Buscar títulos nuevos aún no está listo':'Falta verificar los indexadores de Prowlarr'}</b>
                <div>{sinIndices?'Falta conectar los indexadores en Prowlarr.':'El servidor no confirma si hay indexadores activos.'} Puedes ver lo que ya está en Jellyfin y anotar pedidos.</div>
                {#if admin && !local}<details><summary>Configurar</summary>En la PC, abre Prowlarr y revisa los indexadores habilitados y la sincronización con Sonarr y Radarr.</details>{/if}
            </div>
            {#if admin && local}<a class="btn sm" href="http://127.0.0.1:9696" target="_blank" rel="noopener noreferrer">Configurar</a>{/if}
        </aside>
    {/if}
{/snippet}

{#snippet pedidos(items)}
    <ul class="rows">
        {#each items as item (item.id)}
            <li>
                <div class="grow"><b>{item.title || 'Sin título'}</b><span class="muted small">{item.kind==='series'?'Serie':'Película'} · {new Date(item.created).toLocaleDateString('es-PA')}</span></div>
                {#if item.state==='pending' && admin}
                    <button class="btn sm primary" onclick={()=>decide(item,'approve')}><Check size={14}/>Aprobar</button>
                    <button class="btn sm ghost" onclick={()=>decide(item,'reject')} aria-label="Rechazar"><X size={14}/></button>
                {:else}<span class="chip" class:warn={estadoPedido(item)===espera} class:crit={item.state==='rejected'}>{estadoPedido(item)}</span>{/if}
            </li>
        {/each}
    </ul>
{/snippet}

{#if tab === 'ahora'}
    {#if !spotify}
        <div class="musica"><div class="col principal-col"><section class="panel reproductor vacio"><div class="caratula apagada"><Music size={46} /></div><div class="info"><Esqueleto variante="texto" etiqueta="Consultando la reproducción" /></div></section></div></div>
    {:else if !spotify.configured}{@render setup('spotify', 'Crea una app gratis en developer.spotify.com y registra la misma dirección de retorno. Controlar la música requiere Spotify Premium.')}
    {:else if !spotify.connected}
        <section class="panel conectar">
            <span class="icon-badge"><Music size={20} /></span>
            <div class="grow"><b>Conecta tu Spotify</b><p class="muted small">Para ver lo que suena y controlarlo desde aquí. Cada perfil conecta su propia cuenta.</p></div>
            <button class="btn primary" onclick={conectarSpotify}>Conectar Spotify</button>
        </section>
    {:else}
    <!-- Computadora: el reproductor y lo tuyo a la izquierda, la casa a la derecha. Teléfono: una sola columna, en el orden del diseño.
         El buscador y «Tus listas» no cambian de lugar suene algo o no. -->
    <div class="musica">
        <div class="col principal-col">
            <section class="panel reproductor" class:vacio={!playing}>
                {#key portada}
                    {#if portada}<img class="fondo" class:apagada={!playing} src={portada} alt="" aria-hidden="true" referrerpolicy="no-referrer" in:fade={{ duration:500 }} />{/if}
                {/key}
                <button class="caratula" class:apagada={!playing} aria-label="Abrir la canción en grande" disabled={!playing} onclick={() => cancion = true}>
                    {#key portada}{#if portada}<img src={portada} alt="" referrerpolicy="no-referrer" in:fade={{ duration:400 }} />{:else}<Music size={46} />{/if}{/key}
                </button>
                <div class="info">
                    {@render failure('spotify')}
                    {#if playing}
                        <span class="eyebrow-musica" class:apagado={!playing.playing}>{playing.playing ? 'Sonando ahora' : 'En pausa'}</span>
                        <h2>{playing.title}</h2>
                        <p class="artista">{[playing.artists?.join(', '), playing.album].filter(Boolean).join(' · ')}</p>
                        {#if playing.durationMs}
                            <div class="tiempo"><span class="barra-tiempo"><i style:width={Math.min(100, avance * 100 / playing.durationMs) + '%'}></i></span><small>{reloj(avance)}</small><small>{reloj(playing.durationMs)}</small></div>
                        {/if}
                        <div class="controls">
                            <button class="round" onclick={() => control('previous')} aria-label="Anterior"><SkipBack size={18} /></button>
                            <button class="round main" onclick={() => control(playing.playing ? 'pause' : 'play')} aria-label={playing.playing ? 'Pausar' : 'Reproducir'}>{#if playing.playing}<Pause size={24} fill="currentColor" />{:else}<Play size={24} fill="currentColor" />{/if}</button>
                            <button class="round" onclick={() => control('next')} aria-label="Siguiente"><SkipForward size={18} /></button>
                        </div>
                        {#if playing.device?.volume != null}<label class="volume"><Volume2 size={16} /><input type="range" min="0" max="100" value={playing.device.volume} onchange={e => control('volume', { pct: Number(e.currentTarget.value) })} aria-label="Volumen" /><small>{playing.device.volume}</small></label>{/if}
                        {#if playing.device}
                            {@const Icon = deviceIcon(playing.device.type)}
                            <div class="aparato-caja">
                                <button class="aparato" class:abierto={menuAparatos} onclick={abrirAparatos} aria-label="Cambiar dónde suena" aria-expanded={menuAparatos}><Icon size={16} /><span class="grow">{playing.device.name}{playing.shared ? ' · otra cuenta' : ''}</span><ChevronDown size={16} /></button>
                                {#if menuAparatos}
                                    <div class="menu-aparatos" role="group" aria-label="Elegir dónde suena">
                                        {#if hayPoner}{@render listaDestinos()}{:else}<p class="muted small">{poner ? 'Spotify no ve ningún aparato ahora.' : 'Buscando aparatos…'}</p>{/if}
                                    </div>
                                {/if}
                            </div>
                        {/if}
                        <div class="pareja">
                            <button class="btn ghost" onclick={() => cancion = true}><Type size={15} />Letra</button>
                            <button class="btn ghost" onclick={() => cancion = true}><Maximize2 size={15} />Abrir en grande</button>
                        </div>
                    {:else if ultima}
                        <span class="eyebrow-musica apagado">Lo último que sonó</span>
                        <h2>{ultima.title}</h2>
                        <p class="artista">{[ultima.artists?.join(', '), ultima.device && 'en ' + ultima.device, ultima.at ? hace(ultima.at) : ''].filter(Boolean).join(' · ')}</p>
                        {#if ultima.uri || ultima.serial}
                            <button class="btn primary seguir-btn" onclick={() => pickTarget({ ...ultima, kind: ultima.uri?.startsWith('spotify:playlist') ? 'playlist' : 'track' }, ultima)}><Play size={15} />Ponerla otra vez</button>
                        {/if}
                    {:else if !musica.cargado}
                        <Esqueleto variante="texto" etiqueta="Consultando la reproducción" />
                    {:else}
                        <h2>Nada suena ahora</h2>
                        <p class="muted">Elige una lista o busca una canción, y luego dónde ponerla.</p>
                        {#if listas?.[0]}
                            <div class="retomar">{@render poster(listas[0], Music)}<span class="grow"><b>{listas[0].title}</b><small class="muted">Una de tus listas</small></span></div>
                            <button class="btn primary seguir-btn" onclick={() => pickTarget({ ...listas[0], kind: 'playlist' })}><Play size={15} />Poner esta lista</button>
                        {/if}
                    {/if}
                </div>
            </section>

            <div class="buscar-bloque">
                <form class="search buscador" onsubmit={searchMusic}><Search size={17} /><input bind:value={musicTerm} placeholder="Busca una canción o una lista" aria-label="Buscar en Spotify" />{#if music}<button type="button" class="limpiar" aria-label="Limpiar búsqueda" onclick={() => { music = null; musicTerm = ''; }}><X size={16} /></button>{/if}</form>
                {#if music}
                    {@const results = [...(music.tracks || []).slice(0, 6).map(s => ({ ...s, kind: 'track' })), ...(music.playlists || []).slice(0, 6).map(p => ({ ...p, kind: 'playlist' }))]}
                    {#if results.length}<ul class="rows panel resultados">{#each results as item (item.uri)}<li>{@render poster(item, Music)}<span class="grow result"><span class="name">{item.title}</span><span class="muted small">{#if item.kind === 'playlist'}<span class="tag-playlist">Lista</span>{:else}{item.artists.join(', ')}{/if}</span></span>{#if item.kind === 'track'}<button class="btn ghost sm" onclick={() => escucharDespues(item)} aria-label="Escuchar {item.title} después">Después</button>{/if}<button class="btn sm" onclick={() => pickTarget(item)}><Play size={14} />Poner</button></li>{/each}</ul>
                    {:else}<p class="muted small">Sin resultados para “{musicTerm}”.</p>{/if}
                {/if}
            </div>

            <section class="listas">
                <header><h2 class="grow">Tus listas</h2>{#if listas?.length > 6}<button class="btn ghost sm" onclick={() => todas = !todas}>{todas ? 'Ver menos' : 'Ver todas'}</button>{/if}</header>
                {#if listas?.length}
                    <div class="mosaico">
                        {#each (todas ? listas : listas.slice(0, 6)) as lista (lista.uri)}
                            <button class="lista" onclick={() => detalle = lista} aria-label="Abrir {lista.title}">
                                <span class="portada">{#if lista.image}<img src={lista.image} alt="" loading="lazy" referrerpolicy="no-referrer" />{:else}<Music size={24} />{/if}</span>
                                <b>{lista.title}</b>
                            </button>
                        {/each}
                    </div>
                {:else}<p class="muted small">{listas ? 'Todavía no tienes listas en Spotify.' : 'Cargando tus listas…'}</p>{/if}
            </section>
        </div>

        <div class="col lado">
            <section class="panel casa">
                <header><h2 class="grow">Sonando en la casa</h2><small class="muted">{enCasa ? enCasa + (enCasa === 1 ? ' equipo' : ' equipos') : 'nada ahora'}</small></header>
                {#if playing?.device && playing.playing}
                    {@const Icon = deviceIcon(playing.device.type)}
                    <div class="fila-casa">
                        <span class="art-casa">{#if playing.image}<img src={playing.image} alt="" referrerpolicy="no-referrer" />{:else}<Icon size={18} />{/if}</span>
                        <span class="grow datos-casa"><b>{playing.device.name}</b><small>{playing.title} · {playing.artists?.join(', ')}</small><small class="muted">{playing.shared ? 'Otra cuenta' : 'Tu cuenta'}</small></span>
                        <span class="chip-casa">Sonando</span>
                        <button class="round chica" onclick={() => control('pause')} aria-label="Pausar"><Pause size={16} /></button>
                    </div>
                {/if}
                <AlexaPanel musica bind:sonando={echosSonando} excluir={playing?.device?.name || ''} />
                {#if !enCasa}<p class="muted small vacio-casa">Cuando algo suene en la TV o una Echo, de cualquier cuenta de la casa, lo verás aquí.</p>{/if}
                <p class="nota"><Lock size={13} />Los teléfonos y computadoras de cada uno son personales: no aparecen en la sesión del otro.</p>
            </section>

            <section class="panel poner" id="poner-en">
                <header><h2 class="grow">Poner en</h2><button class="enlace-btn" onclick={loadPoner}><RefreshCw size={14} />Buscar aparatos</button></header>
                <p class="muted small">{playing ? 'Toca un aparato para pasar la música ahí.' : 'Nada suena.'} Solo aparatos con Spotify: los tuyos y la TV y las Echo de la casa, aunque estén en la otra cuenta.</p>
                {#if hayPoner}
                    {@render listaDestinos()}
                {:else}<p class="muted small">{poner ? 'Spotify no ve ningún aparato ahora. Abre Spotify en el teléfono, la PC o la TV un momento y toca Buscar aparatos.' : 'Buscando aparatos…'}</p>{/if}
            </section>

        </div>
    </div>
    {/if}
    {#if detalle}
        <ListaDetalle lista={detalle} onponer={item => pickTarget(item)} onclose={() => detalle = null} />
    {/if}
    {#if picking}
        <PonerEn item={picking} {preferido} ahora={playing} onclose={() => { picking = null; preferido = null; }} />
    {/if}
    {#if anterior}
        <button class="btn ghost seguir" onclick={()=>choose('peliculas')}>Seguir viendo en Jellyfin{resume.length?' · '+(resume[0].series || resume[0].title):''}</button>
    {/if}
{:else if !status}<p class="muted">Cargando…</p>
{:else if tab === 'series' || tab === 'peliculas'}
    {@const kind=kindOf()}
    {#if pedir}
        <section class="panel pedido">
            <header><h2 class="grow">{tab==='series'?'Pedir una serie':'Pedir una película'}</h2><button class="btn ghost sm" onclick={()=>pedir=false} aria-label="Cerrar búsqueda"><X size={17}/></button></header>
            {#if ready(service())}
            <form class="search" onsubmit={searchTitles}><Search size={16} /><input bind:value={term} placeholder={tab === 'series' ? 'Buscar una serie para agregar…' : 'Buscar una película para agregar…'} aria-label="Buscar" /><button class="btn primary sm" disabled={searching || term.trim().length < 2}>{searching ? 'Buscando…' : 'Buscar'}</button></form>
            {#if results}
                {#if results.length}<ul class="rows">{#each results.slice(0, 12) as item (item[idKey()])}<li>{@render poster(item, tab === 'series' ? Tv : Film)}<div class="grow"><b>{item.title}</b><span class="muted small">{item.year || ''}</span></div><button class="btn sm" disabled={busy} onclick={() => request(item)}><Plus size={14} />{admin ? 'Agregar' : 'Pedir'}</button></li>{/each}</ul>
                {:else}<p class="muted">Sin resultados.</p>{/if}
            {/if}

            {:else}{@render setup(service())}{/if}
        </section>
    {/if}
    {@render failure(kind)}
    {@render failure('resume')}
    {@render failure('latest')}
    <Biblioteca series={tab==='series'} lista={lists[kind] || []} {filtro} {latest} {resume} calendario={calendar || []} {when} {episode} {estado}
        solicitar={()=>{pedir=true;window.scrollTo({top:0})}}>
        {#snippet lateral()}
            <section class="panel lateral">
                <button class="enlace" onclick={()=>choose('pedidos')}>Pedidos <span>{pending.length} ›</span></button>
                {@render pedidos([...requests].reverse().slice(0,3))}
                {#if !requests.length}<small class="muted">No hay pedidos.</small>{/if}
                <button class="btn ghost pedir" onclick={()=>{pedir=true;window.scrollTo({top:0})}}><Plus size={15}/>Pedir una película</button>
            </section>
            <section class="panel">
                <button class="enlace" onclick={()=>choose('estrenos')}>Próximos estrenos <span>›</span></button>
                {#each (calendar || []).slice(0,3) as item}
                    <div class="row"><b class="grow">{item.title} {episode(item)}</b><small class="muted">{when(item.date)}</small></div>
                {:else}<small class="muted">Sin estrenos anunciados.</small>{/each}
            </section>
        {/snippet}
    </Biblioteca>
    {#if tab==='series'}{@render aviso()}{/if}
    {#if !ready('jellyfin')}{@render setup('jellyfin')}{/if}
    {#if !ready(service()) && !pedir}{@render setup(service())}{/if}
{:else if tab === 'estrenos'}
    {#if !ready('sonarr') && !ready('radarr')}{@render setup('sonarr')}
    {:else if calendar?.length}
        <section class="panel"><ul class="rows">{#each calendar as item, i (i)}<li><span class="date">{when(item.date)}</span><div class="grow"><b>{item.title}</b><span class="muted small">{episode(item)}</span></div><span class="chip {tone(item.status)}">{item.status}</span></li>{/each}</ul></section>
    {:else if calendar}<p class="muted">Nada en los próximos 30 días.</p>{:else}<p class="muted">Cargando…</p>{/if}

{:else if tab==='pedidos'}
    <section class="panel">
        {#if requests.length}{@render pedidos([...requests].reverse())}
        {:else}<p class="muted">No hay pedidos. Busca un título desde Series o Películas.</p>{/if}
        <div class="row">
            <button class="btn ghost" onclick={()=>{choose('peliculas');pedir=true}}>Pedir película</button>
            <button class="btn ghost" onclick={()=>{choose('series');pedir=true}}>Pedir serie</button>
        </div>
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

</div>
{#if cancion}<PantallaCancion {abrirSpotify} onclose={() => { cancion = false; abrirSpotify = ''; }} />{/if}

<style>
    .tabs { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:var(--gap); }
    .tabs button { display:inline-flex; align-items:center; gap:6px; padding:8px 13px; border-radius:999px; border:1px solid var(--line); background:var(--surface-2); color:var(--ink-2); font-size:14px; cursor:pointer; }
    .tabs button.chosen { background:var(--accent-soft); border-color:var(--accent); color:var(--accent-ink); font-weight:600; }
    .count { min-width:18px; height:18px; padding:0 5px; border-radius:9px; background:var(--accent); color:var(--brand-ink); font-size:11px; display:grid; place-items:center; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr)); gap:var(--gap); align-items:start; }
    .panel > header { display:flex; align-items:center; gap:8px; }
    .panel > header h2 { margin:0; font-size:17px; }
    .setup-card { flex-direction:row; align-items:flex-start; gap:12px; }
    .setup-card p { margin:3px 0 0; }
    .icon-badge { width:36px; height:36px; border-radius:12px; display:grid; place-items:center; background:var(--accent-soft); color:var(--accent-ink); flex:none; }
    .vars { margin:8px 0 0; padding-left:18px; display:flex; flex-direction:column; gap:3px; font-size:13px; }
    code { font-size:12px; padding:1px 5px; border-radius:6px; background:var(--surface-2); border:1px solid var(--line); overflow-wrap:anywhere; }
    .rows .grow { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .poster { width:52px; height:52px; border-radius:10px; overflow:hidden; display:grid; place-items:center; background:var(--surface-2); color:var(--ink-3); flex:none; }
    .poster img { width:100%; height:100%; object-fit:cover; }

    .controls { display:flex; justify-content:center; gap:14px; }
    .round { width:44px; height:44px; border-radius:50%; border:1px solid var(--line); background:var(--surface-2); color:var(--ink); display:grid; place-items:center; cursor:pointer; }
    .round.main { width:54px; height:54px; background:var(--brand-grad); color:var(--brand-ink); border:0; }
    .volume { display:flex; align-items:center; gap:10px; color:var(--ink-3); }
    .volume input { flex:1; accent-color:var(--accent); }
    .result { display:flex; flex-direction:column; gap:2px; min-width:0; } .result .name { overflow-wrap:anywhere; }
    .tag-playlist { display:inline-block; font-size:11px; font-weight:600; padding:1px 7px; border-radius:999px; background:var(--accent-soft); color:var(--accent-ink, inherit); }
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



    .bar { display:block; height:5px; border-radius:3px; background:var(--surface-2); overflow:hidden; margin:4px 0 2px; }
    .bar i { display:block; height:100%; background:var(--accent); }
    .clip { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .warn-line { display:flex; gap:7px; align-items:center; color:var(--warn-ink); font-size:13px; margin:0; }
    .encabezado,.barra { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:14px; margin-bottom:20px; }
    h1 { font-size:34px; line-height:1.15; font-weight:700; letter-spacing:-.03em; }
    .lateral { gap:6px; padding:16px 18px; }
    .lateral .pedir { border-style:dashed; color:var(--ink-2); }
    .encabezado { align-items:end; }
    .encabezado .muted { display:block; margin-top:4px; color:var(--ink-2); }
    .categorias { width:min(100%,320px); border-radius:30px; }
    .categorias button { display:flex; justify-content:center; align-items:center; gap:8px; flex:1; min-height:36px; }
    .categorias [aria-pressed=true] { background:var(--brand-grad); color:var(--brand-ink); font-weight:650; }
    .tabs { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:none; margin:0; gap:8px; }
    .tabs button { background:transparent; border-color:var(--line-2); white-space:nowrap; min-height:40px; }
    .count { background:color-mix(in srgb,var(--warn) 18%,transparent); color:var(--warn-ink); }
    .filtro { display:flex; align-items:center; gap:8px; background:var(--surface-2); padding:0 12px; border-radius:24px; border:1px solid var(--line-2); width:min(100%,260px); }
    .barra .filtro input[type=search] { border:0; background:none; padding:8px 0; font-size:14px; }
    .lupa { display:none; }
    .aviso { align-items:start; flex-wrap:wrap; padding:14px 16px; border:1px solid color-mix(in srgb,var(--warn) 40%,transparent); border-radius:16px; color:var(--ink-2); background:color-mix(in srgb,var(--warn) 10%,var(--bg)); display:flex; gap:12px; font-size:13px; margin-bottom:20px; }
    .aviso :global(svg),summary { color:var(--warn-ink); }
    .aviso b { color:var(--ink); font-size:14px; }
    summary { cursor:pointer; padding-block:5px; }
    .enlace { display:flex; justify-content:space-between; align-items:center; cursor:pointer; padding:0; border:0; background:none; font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:var(--ink-3); }
    .enlace span { color:var(--accent-ink); font-size:15px; }
    .pedido { margin-bottom:16px; }
    .setup-card,.seguir { margin-top:14px; }
    .alexa,.grid,.panel,.rows li { min-width:0; overflow-wrap:anywhere; }
    .alexa { container-type:inline-size; }
    .rows .chip { flex:0 1 auto; max-width:46%; white-space:normal; }
    .seguir { white-space:normal; }

    /* Música */
    .musica { display:grid; grid-template-columns:minmax(0,1fr) minmax(300px,360px); gap:var(--gap); align-items:start; }
    .col { display:grid; gap:var(--gap); min-width:0; align-content:start; }
    .conectar { flex-direction:row; align-items:center; gap:14px; flex-wrap:wrap; }
    .conectar p { margin:3px 0 0; }
    .reproductor { position:relative; overflow:hidden; isolation:isolate; display:grid; grid-template-columns:minmax(180px,230px) minmax(0,1fr); gap:24px; align-items:center;
        min-height:320px; padding:22px; border-color:var(--line-2); background:var(--surface); }
    .reproductor .fondo { position:absolute; inset:-30%; width:160%; height:160%; object-fit:cover; filter:blur(60px) saturate(1.3); opacity:.38; z-index:-1; pointer-events:none; }
    .reproductor::after { content:''; position:absolute; inset:0; z-index:-1; background:linear-gradient(180deg,transparent,color-mix(in srgb,var(--surface) 70%,transparent)); }
    .reproductor.vacio { background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 10%,var(--surface)),var(--surface) 70%); }
    .caratula { aspect-ratio:1; width:100%; border-radius:18px; overflow:hidden; border:0; padding:0; display:grid; place-items:center; cursor:pointer;
        background:var(--surface-2); color:var(--ink-3); box-shadow:0 18px 40px -18px rgba(0,0,0,.7); }
    .vacio .caratula { border:1px solid var(--line-2); cursor:default; }
    .caratula img { width:100%; height:100%; object-fit:cover; }
    /* lo último que sonó: la carátula se queda, un poco más apagada, en vez de desaparecer */
    .caratula.apagada img { opacity:.7; filter:saturate(.75); } .fondo.apagada { opacity:.22 !important; }
    .eyebrow-musica.apagado { color:var(--ink-3); }
    .info { display:grid; gap:12px; min-width:0; }
    .info h2 { margin:0; font-size:clamp(22px,2.4vw,30px); line-height:1.15; letter-spacing:-.02em; overflow-wrap:anywhere; }
    .eyebrow-musica { font-size:11.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--good-ink); }
    .artista { margin:-6px 0 0; color:var(--ink-2); font-size:14px; overflow-wrap:anywhere; }
    .tiempo { display:grid; grid-template-columns:1fr 1fr; gap:4px 0; font-size:12px; color:var(--ink-3); }
    .tiempo small:last-child { justify-self:end; }
    .barra-tiempo { grid-column:1 / -1; height:4px; border-radius:2px; background:color-mix(in srgb,var(--ink) 16%,transparent); overflow:hidden; }
    .barra-tiempo i { display:block; height:100%; background:var(--ink); border-radius:2px; }
    .info .controls { justify-content:center; gap:18px; }
    .info .round.main { width:60px; height:60px; background:var(--ink); color:var(--bg); }
    .volume small { width:26px; text-align:right; font-size:12px; }
    .aparato-caja { position:relative; display:grid; }
    .aparato .grow + :global(svg) { transition:transform .2s; } .aparato.abierto .grow + :global(svg) { transform:rotate(180deg); }
    .menu-aparatos { position:absolute; z-index:20; top:calc(100% + 6px); left:0; right:0; padding:10px; border-radius:16px; border:1px solid var(--line-2);
        background:var(--surface); box-shadow:0 18px 40px rgb(0 0 0 / .35); max-height:min(420px,60dvh); overflow-y:auto; }
    .aparato { display:flex; align-items:center; gap:10px; min-height:44px; padding:8px 14px; border-radius:14px; cursor:pointer; text-align:left; font:inherit; font-size:13.5px; font-weight:600;
        border:1px solid color-mix(in srgb,var(--good) 40%,transparent); background:color-mix(in srgb,var(--good) 12%,transparent); color:var(--good-ink); }
    /* dos botones juntos del mismo ancho, sin estirarse de borde a borde */
    .pareja { display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:10px; justify-self:start; }
    .pareja .btn { justify-content:center; padding-inline:16px; }
    .retomar { display:flex; align-items:center; gap:12px; padding:12px; border-radius:14px; border:1px solid var(--line-2); background:var(--surface-2); min-width:0; }
    .retomar .grow { display:grid; gap:2px; min-width:0; }
    .seguir-btn { justify-self:start; }
    .buscador { min-height:50px; padding:0 10px 0 18px; gap:10px; border-radius:999px; border:1px solid var(--line-2); background:var(--surface); }
    .buscador input { border:0 !important; background:none !important; box-shadow:none !important; outline:0; padding:12px 0; font-size:14.5px; }
    .buscador:focus-within { outline:2px solid var(--accent-ink); outline-offset:1px; }
    .buscar-bloque .buscador { width:100%; box-sizing:border-box; }
    .limpiar { width:36px; height:36px; display:grid; place-items:center; border:0; border-radius:50%; background:none; color:var(--ink-3); cursor:pointer; }
    .buscar-bloque { display:grid; gap:10px; min-width:0; }
    .resultados { padding:6px 16px; }
    .listas { display:grid; gap:12px; min-width:0; }
    .listas header, .casa header, .poner header { display:flex; align-items:center; gap:8px; }
    .listas h2, .casa h2, .poner h2 { margin:0; font-size:17px; }
    .mosaico { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:12px; }
    .lista { display:grid; gap:8px; padding:0; border:0; background:none; color:var(--ink); text-align:left; cursor:pointer; min-width:0; font:inherit; }
    .lista .portada { aspect-ratio:1; border-radius:14px; overflow:hidden; display:grid; place-items:center; background:var(--surface-2); color:var(--ink-3); }
    .lista .portada img { width:100%; height:100%; object-fit:cover; transition:transform .2s; }
    .lista:hover .portada img { transform:scale(1.04); }
    .lista b { font-size:13px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .casa, .poner { gap:10px; }
    .fila-casa { display:flex; align-items:center; gap:12px; padding:12px 0; border-top:1px solid var(--line); min-width:0; }
    .art-casa { width:44px; height:44px; border-radius:10px; overflow:hidden; flex:none; display:grid; place-items:center; background:var(--surface-2); color:var(--ink-3); }
    .art-casa img { width:100%; height:100%; object-fit:cover; }
    .datos-casa { display:grid; gap:1px; min-width:0; } .datos-casa b { font-size:14px; } .datos-casa small { font-size:12.5px; color:var(--ink-2); overflow-wrap:anywhere; } .datos-casa small.muted { color:var(--ink-3); }
    .chip-casa { flex:none; font-size:12px; font-weight:600; padding:3px 9px; border-radius:99px; background:color-mix(in srgb,var(--good) 15%,transparent); color:var(--good-ink); }
    .round.chica { width:40px; height:40px; }
    .vacio-casa { margin:0; padding:10px 0 2px; border-top:1px solid var(--line); }
    .nota { display:flex; gap:7px; align-items:flex-start; margin:2px 0 0; padding-top:10px; border-top:1px solid var(--line); font-size:12px; line-height:1.45; color:var(--ink-3); }
    .nota :global(svg) { flex:none; margin-top:1px; }
    .enlace-btn { display:inline-flex; align-items:center; gap:6px; border:0; background:none; padding:6px 0; color:var(--accent-ink); font:inherit; font-size:13px; cursor:pointer; }
    .poner p { margin:0; }
    .aparatos { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    .destino { display:flex; align-items:center; gap:10px; min-height:58px; padding:10px; border-radius:14px; border:1px solid var(--line-2); background:var(--surface-2); color:var(--ink); text-align:left; font:inherit; cursor:pointer; min-width:0; }
    .destino:hover { border-color:var(--line-3); }
    .destino.on { border-color:color-mix(in srgb,var(--good) 60%,transparent); background:color-mix(in srgb,var(--good) 10%,var(--surface-2)); }
    .destino .grow { display:grid; gap:1px; min-width:0; } .destino b { font-size:13.5px; overflow-wrap:anywhere; } .destino small { font-size:12px; color:var(--ink-3); }
    .destino.on small { color:var(--good-ink); }
    .destino .ico { width:34px; height:34px; border-radius:10px; flex:none; display:grid; place-items:center; background:var(--surface-3); color:var(--ink-2); }
    .destino.on .ico { color:var(--good-ink); background:color-mix(in srgb,var(--good) 18%,transparent); }
    @media(width < 1250px) { .mosaico { grid-template-columns:repeat(4,minmax(0,1fr)); } .reproductor { grid-template-columns:minmax(150px,190px) minmax(0,1fr); } }
    @media(width < 820px){
        .entretenimiento { padding-inline:5px; }
        .encabezado,.barra { align-items:center; gap:14px; margin-bottom:16px; }
        h1 { font-size:clamp(22px,7vw,28px); }
        .encabezado .muted { display:none; }
        .encabezado .seg button { min-height:44px; }
        .enlace-btn { min-height:44px; }
        .lupa { display:grid; place-items:center; width:44px; padding:0; }
        .filtro:not(.buscar) { display:none; }
        .filtro,.categorias { width:100%; }
        .tabs button,.enlace,.panel .btn.sm,.chip-btn,summary { min-height:44px; }
        .grid { grid-template-columns:minmax(0,1fr); }
        .aviso .grow { flex-basis:190px; }
        .aviso .btn { margin-left:30px; }
        .search { flex-wrap:wrap; }
        .search input { flex-basis:calc(100% - 30px); }
        .search .btn { width:100%; }
        .rows li { gap:6px; }
        .date { width:60px; }
        /* Música en el teléfono: una columna con el orden del diseño */
        .musica { display:flex; flex-direction:column; align-items:stretch; }
        .reproductor { width:100%; box-sizing:border-box; }
        .col { display:contents; }
        .reproductor { order:1; grid-template-columns:minmax(0,1fr); text-align:center; padding:20px 18px; justify-items:center; }
        .caratula { width:min(62vw,230px); }
        .info { width:100%; }
        .info .tiempo, .volume { text-align:left; }
        .aparato, .pareja { justify-self:stretch; }
        .pareja { justify-self:center; }
        .seguir-btn { justify-self:center; }
        .buscar-bloque { width:100%; align-self:stretch; }
        .buscador { flex-wrap:nowrap; } .buscador input { flex-basis:auto; }
        .casa { order:2; } .poner { order:3; } .buscar-bloque { order:4; } .listas { order:5; }
        .aparatos { grid-template-columns:minmax(0,1fr); }
        .mosaico { display:flex; overflow-x:auto; scroll-snap-type:x mandatory; scrollbar-width:none; gap:10px; margin-inline:-2px; }
        .mosaico .lista { flex:0 0 36%; scroll-snap-align:start; }
    }
</style>
