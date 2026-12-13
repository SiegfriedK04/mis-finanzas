import { excludedPatterns, retiredPatterns } from './media-policy.mjs';

const local = new Set(['127.0.0.1', 'localhost', '[::1]']);
const missing = 'El servicio no está configurado.';
const invalid = 'Usa una dirección HTTP o HTTPS de esta PC sin credenciales.';
const message = status => ({
    401: 'El servicio rechazó las credenciales.',
    403: 'El servicio denegó el acceso.',
    404: 'No se encontró el recurso solicitado.',
    409: 'El elemento ya existe o no se puede modificar.',
})[status] || 'El servicio local no pudo completar la petición.';

function baseUrl(value) {
    try {
        const url = new URL(value);
        if (local.has(url.hostname) && ['http:', 'https:'].includes(url.protocol)
            && !url.username && !url.password && !url.search && !url.hash) {
            return url.href.replace(/\/+$/, '');
        }
    } catch { /* Dirección inválida. */ }
    return null;
}

function poster(item) {
    const image = item.images?.find(i => i.coverType === 'poster');
    try {
        const url = new URL(image?.remoteUrl || image?.url);
        if (url.protocol === 'https:' && !url.username && !url.password && !url.search) return url.href;
    } catch { /* La ruta local requiere un proxy autenticado. */ }
    return null;
}

function summary(item) {
    const show = item.series || item.movie || item;
    const ready = item.hasFile || item.movieFileId > 0 || item.episodeFileId > 0
        || (item.statistics?.episodeFileCount > 0 && item.statistics.episodeFileCount >= item.statistics.episodeCount);
    return {
        id: item.id, title: show.title || item.title, year: show.year, poster: poster(show),
        tvdbId: show.tvdbId, tmdbId: show.tmdbId, next: show.nextAiring,
        date: item.airDateUtc || item.airDate || item.digitalRelease || item.physicalRelease || item.inCinemas,
        season: item.seasonNumber, episode: item.episodeNumber, episodeTitle: item.series ? item.title : undefined,
        status: ready ? 'Lista para ver' : 'Falta',
    };
}

const percent = fraction => Math.max(0, Math.min(100, Math.round(fraction * 100) || 0));
function queued(item) {
    const progress = item.size ? percent(1 - item.sizeleft / item.size) : 0;
    const status = ({ paused: 'En pausa', failed: 'Error', completed: 'Importando…',
        downloading: 'Bajando ' + progress + ' %' })[item.status] || 'Buscando…';
    return { ...summary(item), seriesId: item.seriesId, episodeId: item.episodeId, movieId: item.movieId,
        progress, status, eta: item.timeleft };
}

export function createMediaServices({ env = process.env, fetchImpl = fetch, now = Date.now } = {}) {
    const checks = {};
    function service(name, endpoint, version = data => data.version) {
        const qb = name === 'QBITTORRENT';
        const address = env[name + '_URL'];
        const base = baseUrl(address);
        const key = env[name + '_API_KEY'];
        const configured = Boolean(address && (qb ? env.QBITTORRENT_USER && env.QBITTORRENT_PASSWORD : key));
        let cookie, signingIn, cached;

        async function request(path, { form, json, format = 'json', session } = {}) {
            if (!configured) throw new Error(missing);
            if (!base) throw new Error(invalid);
            const headers = {};
            if (qb) {
                headers.Referer = base + '/';
                if (session) headers.Cookie = session;
            } else if (name === 'JELLYFIN') headers.Authorization = 'MediaBrowser Token="' + key + '"';   // Jellyfin 10.11+ ya no acepta X-Emby-Token
            else headers['X-Api-Key'] = key;
            if (json) headers['Content-Type'] = 'application/json';
            const signal = AbortSignal.timeout(8000);
            let response;
            try {
                response = await fetchImpl(base + path, {
                    method: form || json ? 'POST' : 'GET', headers, redirect: 'error', signal,
                    body: form ? new URLSearchParams(form) : json ? JSON.stringify(json) : undefined,
                });
            } catch {
                throw new Error(signal.aborted ? 'El servicio tardó demasiado en responder.' : 'No se pudo contactar al servicio local.');
            }
            if (!response.ok) throw Object.assign(new Error(message(response.status)), { status: response.status });
            try {
                if (format === 'cookie') {
                    const sid = response.headers.get('set-cookie')?.match(/(?:^|,\s*)((?:QBT_)?SID(?:_\d+)?=[^;,\s]+)/i)?.[1];
                    // hasta qBittorrent 5.0 responde 'Ok.' con la cookie SID; desde 5.x, 204 sin texto y la cookie QBT_SID_<puerto>
                    if (sid && ['Ok.', ''].includes((await response.text()).trim())) return sid;
                } else if (format === 'text') return await response.text();
                else if (format === 'image') {
                    const type = response.headers.get('content-type') || '';
                    if (/^image\/(jpeg|png|webp|gif)$/i.test(type.split(';')[0].trim())) return { type: type.split(';')[0].trim(), body: Buffer.from(await response.arrayBuffer()) };
                }
                else return await response.json();
            } catch { /* No propagar la respuesta ni detalles de red. */ }
            throw new Error(format === 'cookie' ? 'No se pudo iniciar sesión en qBittorrent.' : 'Respuesta local inválida.');
        }

        async function call(path, options) {
            if (!qb) return request(path, options);
            for (let attempt = 0; attempt < 2; attempt++) {
                if (!cookie) {
                    signingIn ??= request('/api/v2/auth/login', { format: 'cookie',
                        form: { username: env.QBITTORRENT_USER, password: env.QBITTORRENT_PASSWORD },
                    }).then(value => cookie = value).finally(() => signingIn = null);
                    await signingIn;
                }
                const session = cookie;
                try { return await request('/api/v2/' + path, { ...options, session }); }
                catch (error) {
                    if (error.status !== 403) throw error;
                    if (cookie === session) cookie = null;
                    if (attempt) throw error;
                }
            }
        }

        async function check() {
            if (!configured) return { configured, ok: false, error: missing };
            try {
                const data = await call(endpoint, qb ? { format: 'text' } : {});
                const value = String(version(data) ?? '').trim();
                return { configured, ok: true, ...(/^v?\d+(\.\d+){0,5}([-+]\w+)?$/i.test(value) ? { version: value } : {}) };
            } catch (error) {
                return { configured, ok: false, error: error.status ? message(error.status)
                    : !base ? invalid : 'No se pudo verificar el servicio local.' };
            }
        }
        const status = async () => {
            if (!cached || now() >= cached.until) cached = { until: now() + 60000, result: check() };
            return { ...await cached.result };
        };
        checks[name.toLowerCase()] = status;
        return { call, status };
    }

    function arr(name, resource, id) {
        const { call, status } = service(name, '/api/v3/system/status');
        const list = async path => (await call('/api/v3/' + path)).map(summary);
        return {
            status, [resource === 'series' ? 'series' : 'movies']: () => list(resource),
            search: term => list(resource + '/lookup?' + new URLSearchParams({ term })),
            async add(input) {
                if (!Number.isSafeInteger(input?.[id]) || input[id] <= 0) throw new Error('Identificador inválido.');
                const [match] = await listLookup(input[id]);
                if (!match) throw new Error('No se encontró el título.');
                const result = await call('/api/v3/' + resource, { json: {
                    ...match, monitored: true,
                    addOptions: resource === 'series' ? { searchForMissingEpisodes: true } : { searchForMovie: true },
                    ...input,
                } });
                return { ...summary(result), status: 'Buscando…' };
            },
            calendar: ({ from, to }) => list('calendar?' + new URLSearchParams({ start: from, end: to, includeSeries: true })),
            importDownload: (path, hash) => call('/api/v3/command', { json: {
                name: resource === 'series' ? 'DownloadedEpisodesScan' : 'DownloadedMoviesScan',
                path, downloadClientId: hash, importMode: 'Move',
            } }),
            command: id => call('/api/v3/command/' + Number(id)),
            async queue() {
                const data = await call('/api/v3/queue?includeSeries=true&includeMovie=true&includeEpisode=true');
                return data.records.map(queued);
            },
        };
        async function listLookup(value) {
            const term = (id === 'tvdbId' ? 'tvdb:' : 'tmdb:') + value;
            const items = await call('/api/v3/' + resource + '/lookup?' + new URLSearchParams({ term }));
            return items.filter(item => item[id] === value);
        }
    }

    const qb = service('QBITTORRENT', 'app/version', text => text);
    async function action(method, hash, extra = {}) {
        if (typeof hash !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(hash)) throw new Error('Hash de descarga inválido.');
        const send = verb => qb.call('torrents/' + verb, { form: { hashes: hash, ...extra }, format: 'text' });
        try { await send(method); }
        catch (error) {
            const fallback = { stop: 'pause', start: 'resume' }[method];
            if (!fallback || error.status !== 404) throw error;
            await send(fallback);
        }
        return { ok: true };
    }
    const qbittorrent = {
        status: qb.status,
        info: () => qb.call('torrents/info'),
        files: hash => qb.call('torrents/files?' + new URLSearchParams({ hash })),
        exclude: (hash, ids) => qb.call('torrents/filePrio', {
            form: { hash, id: ids.join('|'), priority: 0 }, format: 'text',
        }),
        async protectDownloads() {
            await qbittorrent.requireStopped();
            const preferences = () => qb.call('app/preferences');
            const current = await preferences();
            const flags = { excluded_file_names_enabled: true, autorun_enabled: false, autorun_on_torrent_added_enabled: false };
            if (typeof current.excluded_file_names !== 'string' || Object.keys(flags).some(key => typeof current[key] !== 'boolean')) {
                throw new Error('Esta versión no permite verificar todas las protecciones de qBittorrent.');
            }
            const retired = new Set(retiredPatterns);
            const patterns = new Set([...current.excluded_file_names.split(/\r?\n/).filter(p => p && !retired.has(p)), ...excludedPatterns]);
            // sin UPnP: qBittorrent no le pide al router abrir puertos hacia internet
            const desired = { ...flags, ...(typeof current.upnp === 'boolean' ? { upnp: false } : {}), excluded_file_names: [...patterns].join('\n') };
            const matches = prefs => Object.entries(desired).every(([key, value]) => prefs[key] === value);
            if (!matches(current)) {
                await qb.call('app/setPreferences', { form: { json: JSON.stringify(desired) }, format: 'text' });
                if (!matches(await preferences())) throw new Error('No se pudieron confirmar las exclusiones de qBittorrent.');
            }
            return patterns.size;
        },
        async requireStopped() {
            const preferences = () => qb.call('app/preferences');
            const prefs = await preferences();
            const key = ['add_stopped_enabled', 'start_paused_enabled'].find(k => typeof prefs[k] === 'boolean');
            if (!key) throw new Error('No se reconoce la opción para agregar torrents detenidos.');
            if (prefs[key]) return;
            await qb.call('app/setPreferences', { form: { json: JSON.stringify({ [key]: true }) }, format: 'text' });
            if ((await preferences())[key] !== true) throw new Error('No se pudo confirmar la pausa inicial.');
        },
        async torrents() {
            return (await qb.call('torrents/info')).map(({ name, hash, progress, dlspeed, eta, state, category }) => ({
                name, hash, progress, speed: dlspeed, eta,
                status: progress >= 1 && ['series', 'peliculas'].includes(category) ? 'Descarga terminada'
                    : /^(paused|stopped)/i.test(state) ? 'En pausa' : /error|missing/i.test(state) ? 'Error'
                    : progress >= 1 ? 'Lista para ver' : 'Bajando ' + percent(progress) + ' %',
            }));
        },
        pause: hash => action('stop', hash), resume: hash => action('start', hash),
        remove: (hash, { deleteFiles = false } = {}) => action('delete', hash, { deleteFiles: deleteFiles === true }),
    };

    const jelly = service('JELLYFIN', '/System/Info', data => data.Version);
    async function library(latest, userId) {
        if (!userId) {
            const users = (await jelly.call('/Users')).filter(u => !u.Policy?.IsDisabled);
            if (users.length !== 1) throw new Error('Selecciona el usuario de Jellyfin para este perfil.');
            userId = users[0].Id;
        }
        if (!/^[a-zA-Z0-9-]+$/.test(userId)) throw new Error('Usuario de Jellyfin inválido.');
        const query = '?Limit=20&IncludeItemTypes=Movie,Episode';
        let data;
        try {
            data = await jelly.call((latest ? '/Items/Latest' : '/UserItems/Resume') + query + '&userId=' + userId);
        } catch (error) {
            if (error.status !== 404) throw error;
            data = await jelly.call('/Users/' + userId + '/Items/' + (latest ? 'Latest' : 'Resume') + query);
        }
        return (latest ? data : data.Items).map(item => ({
            id: item.Id, title: item.Name, year: item.ProductionYear, series: item.SeriesName,
            // Casita sirve el póster por su propia ruta: el teléfono no llega a Jellyfin y la clave no sale del servidor
            poster: item.ImageTags?.Primary ? '/api/media/jellyfin/image/' + encodeURIComponent(item.Id) : null,
            progress: item.UserData?.PlayedPercentage ?? 0, status: 'Lista para ver',
        }));
    }

    const baz = service('BAZARR', '/api/system/status', data => data.data?.bazarr_version ?? data.bazarr_version);
    async function wanted(type) {
        const response = await baz.call('/api/' + type + '/wanted');
        return response.data.map(item => ({ title: item.title, series: item.seriesTitle,
            season: item.season, episode: item.episode, languages: (item.missing_subtitles || []).map(s => s.name || s.code2) }));
    }
    const prowlarr = service('PROWLARR', '/api/v1/system/status');
    return {
        sonarr: arr('SONARR', 'series', 'tvdbId'), radarr: arr('RADARR', 'movie', 'tmdbId'),
        prowlarr: { status: prowlarr.status }, qbittorrent,
        jellyfin: { status: jelly.status, resume: id => library(false, id), latest: id => library(true, id),
            async image(id) {
                if (!/^[a-f0-9-]{32,36}$/i.test(String(id))) throw new Error('Imagen inválida.');
                return jelly.call('/Items/' + id + '/Images/Primary?maxHeight=360&quality=85', { format: 'image' });
            } },
        bazarr: { status: baz.status, async wanted() { return (await Promise.all(['episodes', 'movies'].map(wanted))).flat(); } },
        async status() {
            return Object.fromEntries(await Promise.all(Object.entries(checks).map(async ([name, check]) => [name, await check()])));
        },
    };
}
