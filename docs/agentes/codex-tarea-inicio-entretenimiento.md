# Tarea para Codex · Entretenimiento en el Inicio

Trabajas en `C:\Projects\Casita Hub` (Node 24, Svelte 5 con runes, Vite). Responde a Gabriel en español.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md` y la parte de Inicio de `planes/entretenimiento-y-mejoras.md`.
2. Tu reserva ya está anotada: **solo** puedes editar `web/pages/Resumen.svelte` (la página de Inicio) y crear `web/components/InicioEntretenimiento.svelte`. Otra corrida de Codex trabaja en `server/ollama-assistant.mjs` y `server/index.mjs`, y Claude en `scripts/entretenimiento/**`. No toques nada más: usa solo las rutas que ya existen.
3. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app.

## Qué construir

Un componente `InicioEntretenimiento.svelte` en el Inicio, debajo de lo que ya hay arriba, con dos bloques compactos. Copia el estilo de las tarjetas del Inicio.

1. **Sonando ahora**
   - Muestra lo que suena en Spotify (`GET /api/spotify/now-playing`): carátula, título, artista y aparato, con los botones anterior, pausa/reproducir y siguiente (`POST /api/spotify/play|pause|next|previous`).
   - Si Spotify no suena pero Alexa sí (`GET /api/alexa/status`, luego `/api/alexa/devices` y `/api/alexa/now-playing?serial=`), muestra lo de Alexa con sus controles (`POST /api/alexa/command` con `{ serial, action }`).
   - Si no suena nada, el bloque no aparece.
2. **Para ver**
   - Hasta 4 títulos de "Seguir viendo" de Jellyfin (`GET /api/media/jellyfin/resume`), con su póster y su progreso.
   - Si no hay, los últimos agregados (`/api/media/jellyfin/latest`).
   - Al tocar un título va a `#entretenimiento?vista=ahora`.
   - Si Jellyfin no está configurado o falla, el bloque no aparece. Nunca muestres errores en el Inicio.

Lee las respuestas reales de esas rutas en `server/api.mjs`, `server/media-services.mjs`, `server/spotify.mjs` y `server/alexa.mjs` para usar los campos correctos.

## Detalles

- Se actualiza cuando llega el evento de cambios en tiempo real (mira cómo lo hace `App.svelte`) y cada 30 s mientras la página está visible. Cuando la página se oculta, deja de consultar.
- Teléfono a 390 px: nada se corta y los botones miden al menos 40 px. Compruébalo con `npm run capturas`. Recuerda que en esa copia de prueba no hay Spotify ni Jellyfin: comprueba que entonces los bloques no aparecen.
- Agrega una prueba de los cálculos que puedas separar del componente, como el progreso en %, en `tests/inicio-entretenimiento.test.mjs`.

## Al terminar

1. `npm test`, `npm run build` y `npm run capturas`: sin problemas nuevos en Inicio.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Vuelve a leer el tablero justo antes de editarlo.
