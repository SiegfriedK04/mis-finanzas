# Tarea para Codex · Puerta de seguridad obligatoria para las descargas

Trabajas en `C:\Projects\Casita Hub` (Node 24, Windows 11). Responde a Gabriel en español.

Gabriel va a descargar series y películas de fuentes poco confiables. **Ningún archivo puede llegar a la biblioteca ni abrirse sin pasar antes una revisión completa**, y solo se permiten video y subtítulos. Hoy hay dos huecos:
1. `server/media-guard.mjs` solo revisa cuando alguien llama a `/api/media/sweep` a mano.
2. Sonarr y Radarr importan cada descarga apenas termina, sin esperar al guardián.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md`, `server/media-guard.mjs`, `server/media-services.mjs`, `tests/media-guard.test.mjs` y la sección de seguridad de `planes/entretenimiento-y-mejoras.md`.
2. Tu reserva: **solo** `server/media-guard.mjs`, `server/media-services.mjs`, `server/media-gate.mjs` (nuevo), `server/index.mjs` (solo para crear y arrancar la puerta), `scripts/entretenimiento/**`, y las pruebas `tests/media-guard.test.mjs`, `tests/media-gate.test.mjs` y `tests/instalador-entretenimiento.test.mjs`. Otra corrida de Codex hace la página de Administrador (`web/**`) y Claude trabaja en `server/spotify.mjs`, `server/alexa.mjs` y `server/api.mjs`. No toques nada más.
3. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app. Ningún proceso hijo abre ventanas.

## Qué construir

### 1. Que nunca se descargue lo que no es video o subtítulo (lista de permitidos, no de prohibidos)
Lo vigila `server/media-gate.mjs`, que corre dentro de Casita cada pocos segundos (con `unref`):
- qBittorrent debe **agregar los torrents detenidos**. En qBittorrent 5 la preferencia es `add_stopped_enabled`; en versiones viejas, `start_paused_enabled`. El instalador la activa por la API de qBittorrent.
- Por cada torrent nuevo de las categorías `series` o `peliculas`, apenas tenga metadatos:
  - Pon en **prioridad 0 (no descargar)** todo archivo cuya extensión no esté en la lista de permitidos. Usa `torrents/files` y `torrents/filePrio`.
  - Lista de permitidos: video `.mkv`, `.mp4`, `.m4v`, `.webm`; subtítulos `.srt`, `.ass`, `.ssa`, `.vtt`, `.sub`, `.idx`.
  - Revisa el nombre **completo**: `pelicula.mp4.exe`, `pelicula.mkv.lnk`, nombres con caracteres de control o con RTLO (U+202E) se rechazan aunque parezcan video.
  - Si **ningún** archivo queda permitido, o el único video pesa menos de 50 MB (típico de un engaño), borra el torrent con sus archivos parciales y anótalo como rechazado.
  - Si hay al menos un video válido, reanuda el torrent.
- Los torrents de otras categorías (los que Gabriel baja a mano) no se tocan.

### 2. Que nada se importe sin revisión completa
- En Sonarr y Radarr, el instalador **desactiva el "Completed Download Handling"** (`config/downloadclient`, `enableCompletedDownloadHandling: false`). Así ellos ya no importan solos.
- Cuando un torrent de esas categorías termina, `media-gate` hace esto en orden:
  1. Verifica que **cada** archivo en disco sea permitido: extensión, contenido real con la firma del formato (ya existe en `media-guard`) y que sea un archivo normal, no un acceso directo, enlace ni carpeta rara.
  2. Hace un **análisis personalizado de Defender** de toda la carpeta del torrent (`MpCmdRun.exe -Scan -ScanType 3 -File <carpeta> -DisableRemediation`), esperando a que termine. Si Defender no está disponible o falla, **no se importa**: se deja en espera y se avisa.
  3. Si todo está limpio, pide la importación: `DownloadedEpisodesScan` en Sonarr y `DownloadedMoviesScan` en Radarr, con `path`, `downloadClientId` (el hash) e `importMode: 'Move'`.
  4. Si algo está sucio, mueve la carpeta a la cuarentena (ya existe), borra el torrent con sus archivos y deja un registro con motivo, fecha y título.
- El estado de cada torrent (en revisión, aprobado, importado o rechazado y por qué) se guarda en `store` para no repetir trabajo al reiniciar, y lo expone una función `status()` para que Claude lo muestre en la app.
- Los subtítulos que baja Bazarr no pasan por qBittorrent. Que `media-gate` revise también cada hora la biblioteca y ponga en cuarentena cualquier archivo que no sea video o subtítulo válido.

### 3. Defensa extra en Windows
Que el instalador (`scripts/entretenimiento`) agregue, con permiso de administrador:
- La regla **"Bloquear la ejecución de archivos potencialmente ofuscados"** y la de **"ejecutables que no cumplen criterios de prevalencia"** de las reglas ASR de Defender, en modo "bloquear". Si el equipo no las admite, dilo y sigue.
- La carpeta de descargas, la biblioteca y la cuarentena como **carpetas protegidas** no; con eso se rompería Sonarr. En su lugar, que la carpeta de cuarentena quede sin permiso de ejecución (ACL que niega ejecutar a todos).

Explica en la bitácora cada medida y por qué.

## Pruebas

Con qBittorrent, Sonarr, Radarr y Defender simulados:
- Un torrent con `pelicula.mkv`, `Leeme.txt` y `setup.exe` solo baja el `.mkv`.
- `pelicula.mp4.exe`, `pelicula‮4pm.exe` (con RTLO) y un `.lnk` se rechazan.
- Un torrent sin videos, o con un video de 10 MB, se borra.
- Un torrent completo limpio se importa con el comando correcto; uno con Defender "found" va a cuarentena y no se importa.
- Si Defender falla, no se importa.
- Al reiniciar no se repite el trabajo.
- Un torrent de otra categoría no se toca.

## Al terminar

1. `npm test`: todo pasa.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Incluye qué debe correr Gabriel como administrador para activar las partes del instalador (por ejemplo `npm run entretenimiento`). Vuelve a leer el tablero justo antes de editarlo.
