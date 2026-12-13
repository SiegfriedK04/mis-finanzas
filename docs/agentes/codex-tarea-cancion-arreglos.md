# Tarea para Codex · Arreglos de la pantalla de la canción

Trabajas en `C:\Projects\Casita Hub` (Svelte 5 con runes). Responde a Gabriel en español.

Gabriel probó `web/components/PantallaCancion.svelte` en su iPhone con una canción real ("golden boy", de Freya Skye) y encontró dos problemas.

1. **La letra se encima.** Las líneas largas, que ocupan dos renglones, se montan sobre la línea siguiente. En las capturas de prueba no se vio porque las líneas eran cortas. Corrígelo:
   - Cada línea debe ocupar su alto real, aunque ocupe dos o tres renglones.
   - Revisa el `all: unset` de `.line`, el `line-height` y cualquier alto fijo o `transform`.
   - El texto debe seguir centrándose en la línea actual al desplazarse.
   - Agrega a las capturas un caso con líneas largas en inglés a 390 px y comprueba que no se encimen.
2. **El ícono de aparatos (`MonitorSpeaker`, a la derecha del volumen) no hace nada.** Conviértelo en un botón "Elegir dónde suena" (mínimo 44 px) que abra una hoja desde abajo dentro de la misma pantalla:
   - Muestra los aparatos de `GET /api/spotify/targets`, igual que el selector de Entretenimiento: `devices`, que pueden traer `shared: true`; `echos`, que suenan con el Spotify de la propia Alexa; y `tvs`.
   - Marca el aparato activo.
   - Al elegir un aparato de Spotify, usa `POST /api/spotify/transfer { deviceId, shared }`. Al elegir una TV LG, usa `POST /api/spotify/tv { entityId, uri }` con la canción actual.
   - En una Echo que no es de la cuenta, usa `POST /api/alexa/music { serial, phrase: título + ' de ' + artista }`, y avisa que sonará con el Spotify de esa Alexa.
   - Mira `pickTarget`, `playOn`, `playOnTv` y `playOnEcho` en `web/pages/Entretenimiento.svelte` y reutiliza su lógica. Si conviene, muévela a `web/lib/spotify-destinos.js` y úsala desde los dos lados.
   - Después de cambiar de aparato, actualiza el "Sonando en".

## Reglas

- Tu reserva: **solo** `web/components/PantallaCancion.svelte`, `web/pages/Entretenimiento.svelte` (solo si mueves la lógica compartida), `web/lib/spotify-destinos.js` (nuevo), `tools/capturas.mjs` y `tools/capturas-datos.mjs`. No toques el servidor.
- **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app.

## Al terminar

1. `npm test`, `npm run build` y `npm run capturas`: sin problemas nuevos.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Vuelve a leer el tablero justo antes de editarlo.
