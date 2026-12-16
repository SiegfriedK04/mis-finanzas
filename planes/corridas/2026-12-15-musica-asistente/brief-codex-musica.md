# Brief · Codex · música (servidor)

Lee primero `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-musica-asistente/REGLAS.md`, que tienen los contratos que la web ya está usando. Responde y comenta en español. Reserva tus archivos en `docs/agentes/TABLERO.md` con la fila «Codex · música».

## Contexto
El reproductor de Casita no deja ver las canciones de una lista ni tiene repetir, aleatorio, cola ni recomendaciones. Las letras se desfasan porque `progressMs` llega viejo, y quieren el DJ de Spotify en la Echo. Tu parte es el servidor: `server/spotify.mjs`, `server/alexa.mjs` y las secciones `/api/spotify/` (~líneas 405-520) y `/api/alexa/` (~370-400) de `server/api.mjs`. La otra instancia de Codex edita otras secciones de `api.mjs`: usa parches pequeños y vuelve a leer el archivo antes de cada uno.

## Casillas
- [x] **`playlistTracks(profile, uri, offset)`** en `createSpotify`:
  - Pide `GET /playlists/{id}/items` y, si responde 404 o 403, `/playlists/{id}/tracks`.
  - Usa `limit=50`, descarta episodios y pistas nulas y devuelve la forma del contrato.
  - Ruta `GET /api/spotify/playlist-tracks`, con `owner` para las listas del otro perfil compartidas.
- [x] **`playlists()`** paginado hasta 50 listas (hoy `limit=12`).
- [x] **`playPlaylist(profile, uri, deviceId, offset)`** con `offset: { uri } | { position }`, para listas. La ruta `POST /api/spotify/playlist` acepta `offset`.
- [x] **Repetir y aleatorio:**
  - `repeat(profile, state)` con `PUT /me/player/repeat?state=` y `shuffle(profile, on)` con `PUT /me/player/shuffle?state=`.
  - Rutas `POST /api/spotify/repeat` y `/shuffle` con la misma regla de `owner` y aparatos de la casa que las demás órdenes.
- [x] **Cola:**
  - `queue(profile, uris, deviceId)` hace un `POST /me/player/queue?uri=` por canción, en orden; máx. 20, solo `spotify:track:`.
  - Ruta `POST /api/spotify/queue`.
- [x] **`recomendar(profile, uri?)`:**
  - `/recommendations` está cerrado para apps nuevas, así que se arma solo: toma los artistas de la lista (o de lo que suena) y busca canciones suyas con `search` (`artist:"X"`). Descarta las que ya están en la lista y encola hasta 10, mezcladas.
  - Ruta `POST /api/spotify/recomendar`.
- [x] **`nowPlaying`:**
  - Agrega `repeat` (`repeat_state`), `shuffle` (`shuffle_state`), `timestamp` (el `Date.now()` del momento de la respuesta; no uses el `timestamp` de Spotify, que puede ser de otro evento) y `context`.
  - Agrega `queue` desde `GET /me/player/queue` (máx. 10; si falla, `[]`, y en paralelo, sin demorar la respuesta más de 1,5 s).
- [x] **Caché de now-playing** (`nowPlayingCached` en `api.mjs` ~:350): al servir del caché algo que está sonando, suma a `progressMs` el tiempo transcurrido y actualiza `timestamp`.
- [x] **Registro de fallos:**
  - El log «Música · falló la consulta de reproducción Spotify» aparece muchas veces sin causa: registra el código HTTP.
  - Con 429, respeta `Retry-After` y no consultes esa cuenta hasta entonces (devuelve lo último que se supo).
  - Con 204 (nada sonando), no lo cuentes como fallo.
- [x] **DJ en la Echo:**
  - `alexa.textCommand(serial, texto)` con `sendSequenceCommand(serial, 'textCommand', texto)`; mira cómo ya lo hacen `speak` y `volume` en `alexa.mjs` (~:117-123). Máx. 120 caracteres.
  - Ruta `POST /api/alexa/dj?serial=` que manda «pon el dj en spotify».
  - Exporta `textCommand` en el objeto de Alexa: el motor lo usará.

## Pruebas
- Archivos nuevos:
  - `tests/spotify-reproductor.test.mjs` (con `fetchImpl` falso, como en `tests/spotify.test.mjs`): `playlistTracks` con el respaldo `/tracks` y la paginación; `offset`; repetir y aleatorio; cola con validación; `recomendar` sin duplicados; los campos nuevos de `nowPlaying`; caché con progreso ajustado; 429 con `Retry-After`.
  - `tests/alexa-dj.test.mjs`.
- `npm test` completo.
- Al terminar, anota en `planes/corridas/2026-12-15-musica-asistente/bitacora.md` y borra tu fila del tablero.
