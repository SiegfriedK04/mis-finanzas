# Tarea para Codex · Terminar la pantalla de la canción y la Echo Dot

Trabajas en `C:\Projects\Casita Hub` (Svelte 5 con runes). Responde a Gabriel en español.

Gabriel pidió dos cosas:
1. En Alexa, **quitar los Fire TV** y dejar solo la Echo Dot, con una imagen.
2. Al **tocar la canción** que suena, abrir una pantalla aparte "como si fuese Spotify": fondo con los colores de la carátula, progreso, controles y la letra sincronizada.

## Lo que ya hizo Claude (no lo rehagas)

- `server/alexa.mjs`: `FIRE_TV` ya no está en `SPEAKERS`, así que los Fire TV no aparecen. Los aparatos traen `model` ("Echo", "Echo Show"…).
- `server/spotify.mjs`: el resultado de `track()` trae `album`. Hay dos funciones nuevas:
  - `seek(profile, ms)`.
  - `lyrics({ title, artist, album, durationMs })`, que consulta LRCLIB, la guarda en caché y devuelve `{ synced, plain, instrumental }`.
- `server/api.mjs`: dos rutas nuevas, `GET /api/spotify/lyrics?title&artist&album&duration` y `POST /api/spotify/seek { ms, shared? }`.
- `web/assets/devices/echo-dot.svg`: la imagen de la Echo Dot.
- `web/components/PantallaCancion.svelte`: la pantalla completa, terminada. Recibe la prop `onclose`. Ella misma pide `now-playing` y la letra, y respeta la cuenta compartida (`shared`).

## Lo que falta (tu parte)

Tu reserva: **solo** `web/components/AlexaPanel.svelte`, `web/pages/Entretenimiento.svelte`, `web/components/InicioEntretenimiento.svelte`, `web/components/PantallaCancion.svelte` (solo si encuentras un error), `tests/spotify.test.mjs`, `tests/alexa.test.mjs` y `tools/capturas.mjs`. No toques el servidor. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app.

1. **AlexaPanel**: en la tarjeta y en el detalle de cada Echo, usa `echo-dot.svg` (`import echoDot from '../assets/devices/echo-dot.svg'`) en lugar del ícono `Speaker`. Que se vea como las fotos de los aparatos LG: centrada, con sombra, sobre el fondo con brillo.
2. **Entretenimiento** (pestaña Ahora): tocar la carátula o el título de la canción de Spotify abre `<PantallaCancion onclose={() => cancion = false} />`. Debe ser un `<button>` accesible que diga "Abrir la canción".
3. **InicioEntretenimiento** ("Sonando ahora"): lo mismo, pero solo cuando la canción es de Spotify (`!actual.serial`). Las de Alexa no abren nada.
4. **Pruebas**:
   - `spotify.seek`: valida el rango y llama `PUT /me/player/seek?position_ms=`.
   - `spotify.lyrics`: usa `get`, recurre a `search` si `get` no trae letra, guarda en caché (la segunda llamada no consulta), y si LRCLIB falla devuelve `null` en `synced` y `plain` sin lanzar error. Hazlo con `fetchImpl` simulado.
   - `alexa.devices()`: no devuelve un aparato `FIRE_TV`.
5. **Capturas**: agrega a `npm run capturas` la pantalla de la canción con datos simulados (con letra sincronizada y sin letra) a 390 px. Nada se corta, los botones miden al menos 40 px y el texto se lee sobre el fondo.

## Al terminar

1. `npm test`, `npm run build` y `npm run capturas`: sin problemas nuevos.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Vuelve a leer el tablero justo antes de editarlo.
