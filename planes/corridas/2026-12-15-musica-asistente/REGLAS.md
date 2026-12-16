---
titulo: Corrida 2026-12-15 · música, asistente y equipos (tanda 1)
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · música, asistente y equipos

Tanda 1 del plan aprobado por Gabriel el 15-dic. Antes que esto, lee `docs/agentes/REGLAS.md`: manda sobre todo lo demás. La tanda 2 (fases 2 y 3 de [asistente-acciones-y-planes](../../asistente-acciones-y-planes.md)) va en otra corrida.

## Agentes
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · arreglos | [brief-codex-arreglos.md](brief-codex-arreglos.md) | `server/thinq.mjs`, `server/ollama-assistant.mjs`, `server/ai-router.mjs`, `server/ai-providers.mjs`, `server/webos-control.mjs`, `server/asistente/**`, la sección de equipos y asistente de `server/api.mjs`, y pruebas nuevas en `tests/` |
| Codex · música | [brief-codex-musica.md](brief-codex-musica.md) | `server/spotify.mjs`, `server/alexa.mjs`, las secciones `/api/spotify/` y `/api/alexa/` de `server/api.mjs`, y pruebas nuevas en `tests/` |
| Claude · web | [brief-claude-web.md](brief-claude-web.md) | Solo `web/**` |

## Reglas de esta corrida
- `server/api.mjs` lo comparten las dos instancias de Codex. Cada una edita solo su sección, con parches pequeños (`apply_patch`), sin reescribir el archivo entero. Vuelve a leerlo justo antes de cada parche.
- Pruebas: cada agente crea **archivos nuevos** (`tests/thinq.test.mjs`, `tests/asistente-cola.test.mjs`, `tests/spotify-reproductor.test.mjs`, …). Solo se editan las existentes si una prueba vieja deja de ser cierta.
- No se toca `data/`, `.env` ni `.secrets`. Nada de commit, push ni git destructivo. No se reinicia la app: lo hace Claude al final.
- Todo en español: mensajes, comentarios y textos.
- Al terminar, cada agente escribe en [bitacora.md](bitacora.md) qué hizo, qué probó y qué falta, y borra su fila del tablero.

## Contratos (los dos lados los respetan)

### Spotify (lo hace Codex · música; lo consumen Claude · web y Codex · arreglos)
En las órdenes vale lo mismo de hoy: `owner` y `shared` para manejar aparatos de la casa en otra cuenta.

- `GET /api/spotify/playlist-tracks?uri=spotify:playlist:ID&offset=0&owner=` → `{ uri, title, image, total, offset, next: number|null, tracks: [{ title, artists: string[], album, image, uri, durationMs }] }`. Páginas de 50 canciones.
- `GET /api/spotify/playlists` → lo mismo de hoy (`[{ title, uri, image, tracks }]`), pero paginado hasta 50 listas.
- `POST /api/spotify/playlist` `{ uri, deviceId?, owner?, shared?, offset?: { uri } | { position } }`: si trae `offset`, la lista empieza en esa canción.
- `POST /api/spotify/repeat` `{ state: 'off'|'context'|'track', owner?, shared? }` → `{ ok: true, repeat }`.
- `POST /api/spotify/shuffle` `{ on: boolean, owner?, shared? }` → `{ ok: true, shuffle }`.
- `POST /api/spotify/queue` `{ uris: string[] (máx. 20, spotify:track:…), deviceId?, owner?, shared? }` → `{ queued: number }`.
- `POST /api/spotify/recomendar` `{ uri?: playlist o canción de base, owner?, shared? }` → `{ queued: number, titles: string[] }`. Sin `uri`, usa lo que suena. Busca canciones de los mismos artistas que no estén en la lista (máx. 10) y las agrega a la cola.
- `GET /api/spotify/now-playing` agrega estos campos (los demás no cambian):
  - `repeat: 'off'|'context'|'track'`
  - `shuffle: boolean`
  - `timestamp: number`: los ms Unix en que vale `progressMs`. Si la respuesta salió del caché, `progressMs` ya trae sumado el tiempo transcurrido.
  - `queue: [{ title, artists, image, uri }]`: máx. 10, vacío si no se pudo leer.
  - `context: { uri, type } | null`
- Funciones de `createSpotify` que usa el motor: `queue(profile, uris, deviceId?) → { queued }`, `search(profile, term)` (ya existe), `repeat(profile, state)`, `shuffle(profile, on)`, `playlistTracks(profile, uri, offset)`.

### Alexa (lo hace Codex · música)
- `alexa.textCommand(serial, texto)`: le manda a la Echo una frase como si se la dijeran en voz alta (`sendSequenceCommand(serial, 'textCommand', texto)` de alexa-remote2). Máx. 120 caracteres.
- `POST /api/alexa/dj?serial=…` → `{ ok: true, frase: 'pon el dj en spotify' }`. Si Alexa la rechaza, el error dice que en esa Echo no está disponible el DJ.

### Equipos (lo hace Codex · arreglos; lo consume Claude · web)
- Apodos: setting `equipos:alias` = `{ [equipoId]: string[] }`.
  - `PUT /api/devices/alias` `{ id, alias: string[] }` (máx. 5, de 1 a 30 caracteres cada uno) → `{ id, alias }`. Solo el administrador.
  - `GET /api/devices/overview` agrega `alias: string[]` a cada equipo.
- `GET /api/thinq/diagnostico` (solo el administrador) → `{ ok, equipos: [{ id, nombre, tipo, escribibles: { [recurso.propiedad]: string[] } }], error?: { codigo, mensaje } }`. Sin tokens ni datos de la cuenta.
- La acción del ventilador acepta `fan` con el valor exacto del perfil, sea `windStrengthDetail` o `windStrength`.
- Errores de ThinQ: un token inválido da `{ ok:false, motivo:'token', detalle }`; un valor rechazado da `{ ok:false, motivo:'valor', detalle }`; si LG no responde, `motivo:'red'`.

### Asistente (lo hace Codex · arreglos; lo consume Claude · web)
- La respuesta de `POST /api/assistant/ask` no cambia de forma.
- Opcional: `fuente: 'motor'|'local'|'cli'|'fast'` para que la web sepa quién contestó. No se usa para la lógica.

## Verificación de la tanda
- `npm test` completo en verde.
- `node scripts/evaluar-asistente.mjs` sigue en 60/60 + 8/8.
- `npm run build` y `npm run wiki:lint`.
- Claude revisa los cambios, reinicia Casita y deja las pruebas en casa a Gabriel y Stephany.
