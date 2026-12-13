# Tarea para Codex · Entretenimiento: conectores, guardián de descargas y Spotify

Trabajas en `C:\Projects\Casita Hub` (app privada de Gabriel y Stephany: Node 22+, SQLite con `node:sqlite`, Svelte 5). Responde a Gabriel en español. El plan completo está en `planes/entretenimiento-y-mejoras.md`: léelo primero. Esta tarea cubre la **parte del servidor** de las fases 1 y 3 (y lo necesario de la 2). Claude hará después las pantallas, las rutas de `api.mjs` y la integración con el Inicio y el asistente.

## Antes de empezar

1. Lee `docs/agentes/TABLERO.md`. Tu reserva ya está anotada: **solo puedes crear o editar** estos archivos:
   - `server/media-services.mjs`, `server/media-guard.mjs`, `server/spotify.mjs`
   - `tests/media-services.test.mjs`, `tests/media-guard.test.mjs`, `tests/spotify.test.mjs`
   - `docs/agentes/TABLERO.md` (solo tu fila y la Bitácora)

   Claude Code está editando en paralelo `server/ai-router.mjs`, `server/api.mjs`, `web/**` y otros: no los toques. Puedes *leer* cualquier archivo.
2. AGENTS.md está desactualizado (habla de "Mis Finanzas"). Sus reglas de seguridad siguen vigentes.
3. No hagas commit, push, `git reset`, `git checkout --` ni `git stash`: hay muchos cambios locales sin confirmar. **No leas `.env`, `.secrets` ni `data/`.**
4. Ninguna prueba hace llamadas reales a internet ni a servicios: usa `fetchImpl`, `spawnImpl` y carpetas temporales falsas.
5. No instales ni configures Sonarr, Radarr, Jellyfin, qBittorrent ni nada en la PC: eso lo hace Gabriel (fase 0).
6. Todo proceso hijo se lanza con `windowsHide: true` y `shell: false`. No debe abrirse ninguna ventana de consola.

## 1. `server/media-services.mjs`: conectores

```js
export function createMediaServices({ env = process.env, fetchImpl = fetch, now = Date.now })
// → { status(), sonarr, radarr, prowlarr, qbittorrent, jellyfin, bazarr }
```

- Configuración por variables (las pone Gabriel con `npm run secreto`): `SONARR_URL`, `SONARR_API_KEY`, `RADARR_URL`, `RADARR_API_KEY`, `PROWLARR_URL`, `PROWLARR_API_KEY`, `BAZARR_URL`, `BAZARR_API_KEY`, `JELLYFIN_URL`, `JELLYFIN_API_KEY`, `QBITTORRENT_URL`, `QBITTORRENT_USER`, `QBITTORRENT_PASSWORD`.
- **Solo direcciones de esta PC:** rechaza cualquier URL cuyo host no sea `127.0.0.1`, `localhost` o `[::1]`. Con `redirect: 'error'`.
- `status()` → `{ sonarr: { configured, ok, version?, error? }, ... }`. **Nunca** devuelve claves, contraseñas ni la URL completa con credenciales. Usa caché de 60 s.
- Tiempo máximo de 8 s por petición, con `AbortSignal`. Los errores salen en español y sin cabeceras ni claves.
- Funciones mínimas (API v3 de Sonarr y Radarr, Web API v2 de qBittorrent, API de Jellyfin):
  - Sonarr: `series()`, `search(term)` (lookup), `add({ tvdbId, ... })`, `calendar({ from, to })`, `queue()`.
  - Radarr: `movies()`, `search(term)`, `add({ tmdbId, ... })`, `calendar({ from, to })`, `queue()`.
  - qBittorrent: inicio de sesión con cookie (`/api/v2/auth/login`) guardada en memoria y renovada ante un 403; `torrents()` (nombre, progreso, velocidad, ETA, estado), `pause(hash)`, `resume(hash)`, `remove(hash, { deleteFiles })`.
  - Jellyfin: `resume()` (seguir viendo) y `latest()` (lo nuevo).
  - Bazarr: `status()` y, si cabe, los subtítulos que faltan.
  - Prowlarr: solo `status()`.
- Devuelve objetos **ya resumidos** para la interfaz (título, año, póster si hay, estado en español: "Falta", "Buscando…", "Bajando 43 %", "Lista para ver"), no la respuesta cruda.

## 2. `server/media-guard.mjs`: guardián de descargas

Sigue la sección 3 del plan, capa "Al terminar".

```js
export function createMediaGuard({ downloadsDir, libraryDir, quarantineDir, spawnImpl = spawn, fs = node:fs/promises, log = console, now = Date.now })
// → { scan(path) → { ok, moved?: 'library'|'quarantine', reason? }, sweep() → resumen, quarantined() → lista }
```

- **Lista blanca:** video `.mp4 .mkv .m4v .webm` y subtítulos `.srt .ass .ssa .sub .idx .vtt`. Cualquier otra cosa va a la cuarentena con su motivo.
- **Cabecera real:** comprueba los bytes iniciales: MP4/M4V (`ftyp` en el byte 4), Matroska/WebM (`1A 45 DF A3`). Un `.mp4` que empieza con `MZ` (ejecutable) o con un ZIP/RAR va a cuarentena. Los subtítulos deben ser texto (sin bytes nulos en los primeros KB).
- **Tamaño:** un video de menos de 50 MB va a revisión (cuarentena, motivo "demasiado pequeño para ser una película o un episodio").
- **Windows Defender:** `MpCmdRun.exe -Scan -ScanType 3 -File <ruta> -DisableRemediation` con `spawnImpl`, `windowsHide: true` y un tiempo máximo. Código distinto de 0, o "found" en la salida, manda a cuarentena. Si Defender no está, **no** se acepta el archivo: queda en espera con motivo "no se pudo analizar".
- **Nunca ejecuta ni abre** los archivos: solo los lee para la cabecera.
- Se defiende de rutas engañosas: nombres con `..`, enlaces simbólicos que salen de `downloadsDir`, y dobles extensiones como `pelicula.mp4.exe`.
- La cuarentena guarda un `.json` al lado de cada archivo con el motivo y la fecha.

Pruebas (muchas, con archivos falsos en una carpeta temporal): video válido, `.exe` disfrazado de `.mp4`, ZIP renombrado, doble extensión, subtítulo binario, video diminuto, Defender que detecta algo, Defender ausente, rutas con `..` y enlace simbólico.

## 3. `server/spotify.mjs`: Spotify con PKCE

```js
export function createSpotify({ store, secret, env = process.env, fetchImpl = fetch, now = Date.now })
```

- `SPOTIFY_CLIENT_ID` en las variables. Sin secreto de cliente: flujo **Authorization Code con PKCE**. `SPOTIFY_REDIRECT_URI` configurable.
- `authUrl(profile)` → URL de autorización con `code_challenge` S256 y `state` aleatorio de un solo uso, que caduca a los 10 minutos.
- `finish({ code, state })` → cambia el código por tokens. **Los tokens se guardan sellados** con `sealer(secret)` de `server/auth.mjs` (como las claves de IA en `server/ai-providers.mjs`), por perfil, en `store.setSetting`. Se renuevan solos antes de vencer.
- `status(profile)` → `{ connected, premium?, user? }`, sin tokens.
- `nowPlaying(profile)`, `devices(profile)`, `play/pause/next/previous(profile)`, `volume(profile, pct)`, `transfer(profile, deviceId)`, `search(profile, term)`, `playPlaylist(profile, uri, deviceId?)`, `disconnect(profile)`.
- Sin Premium, los controles responden con un error claro en español ("Controlar la reproducción requiere Spotify Premium") en vez de fallar raro.
- Pruebas: PKCE correcto (verificador y desafío), `state` inválido o vencido se rechaza, los tokens quedan sellados y `status()` no los expone, renovación ante un 401, error de Premium (403) y que ningún error filtre tokens.

## Al terminar

1. `npm test`: todas las pruebas deben pasar (hoy son unas 280 más las tuyas).
2. En `docs/agentes/TABLERO.md`: borra tu fila de "Reservas" y agrega a "Bitácora" qué hiciste, qué probaste y qué quedó pendiente. Lista las variables que Gabriel debe agregar con `npm run secreto` y las rutas HTTP que propones para que Claude las conecte en `api.mjs`.
3. No conectes nada en `api.mjs` ni `index.mjs`: Claude lo hará.
4. Si se te acaba la cuota a mitad de camino, anota en la Bitácora hasta dónde llegaste.
