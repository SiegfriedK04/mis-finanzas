# Tarea para Codex · Tiempo real, música entre perfiles, equipos al instante y ruta de Codex

Trabajas en `C:\Projects\Casita Hub`. Responde a Gabriel en español. Lee primero `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`.

**Te queda poca cuota semanal (≈7 %).** Haz las partes **en este orden** y, al terminar cada una, corre sus pruebas y anótala en la Bitácora. Si se acaba la cuota, lo hecho queda anotado y no se pierde.

## Reserva (solo estos archivos)
- `server/codex.mjs`, `server/spotify.mjs`, `server/alexa.mjs`, `server/thinq.mjs`
- `server/api.mjs`, solo en estas partes: `announce` / `/api/events`, las rutas `spotify/*` (`now-playing`, `targets`) y las rutas `/api/devices/*` y `/api/alexa/*` de lectura
- `web/App.svelte`, solo el bloque de `EventSource`
- `web/lib/api.svelte.js`
- `web/lib/equipos.svelte.js` (nuevo)
- `web/pages/Entretenimiento.svelte`, `web/components/InicioEntretenimiento.svelte` y `web/components/PantallaCancion.svelte`, solo en la carga de datos, sin tocar estilos ni marcado
- Pruebas nuevas o existentes en `tests/`

Claude edita en paralelo **todo lo visual**: `web/styles.css`, `web/pages/*` (salvo `Entretenimiento.svelte`), `web/components/**` (salvo los dos de arriba), incluidos `web/pages/Dispositivos.svelte` y `web/components/AlexaPanel.svelte`. No los toques. Lo que necesites de ellos lo dejas listo en `web/lib/equipos.svelte.js` y lo conecta Claude.

Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas `.env`, `.secrets` ni `data/`. Las pruebas usan base en memoria. No reinicies la app.

## 1. Encontrar `codex.exe` (`server/codex.mjs`)
En Ajustes › Lectura de recibos sale «No se pudo abrir Codex: no se encontró el ejecutable. Instálalo con: npm i -g @openai/codex». En esta PC, Codex **no** está instalado con npm ni está en el PATH. Viene con la app de escritorio:
`C:\Program Files\WindowsApps\OpenAI.Codex_<versión>_x64__2p2nqsd0c76g0\app\resources\codex.exe`. La versión cambia sola cuando la app se actualiza (hoy es `26.1209.5187.0`).
- En `resolveCli('codex', …)`, si no lo encuentra por el PATH ni por npm, busca la carpeta actual:
  - Primero `Get-AppxPackage -Name OpenAI.Codex` → `InstallLocation`, con `powershell -NoProfile`, un tiempo límite corto y el resultado guardado en caché unos minutos.
  - Si eso falla, lista `C:\Program Files\WindowsApps\OpenAI.Codex_*` y elige la versión más alta.
- La app corre como Gabriel, oculta (`scripts/arrancar-oculto.vbs`). Comprueba que el ejecutable de WindowsApps se puede lanzar desde Node con `spawn` (a veces hace falta el alias de `%LOCALAPPDATA%\Microsoft\WindowsApps`). Si hay un alias de ejecución, úsalo antes que la ruta directa.
- Mensaje de error nuevo, sin sugerir npm: «No se encontró Codex. Abre la app de Codex una vez o instálala desde la Microsoft Store».
- Pruebas con un `spawnImpl` o un lector de carpetas inyectable, sin depender de esta PC (`tests/codex-entorno.test.mjs`).

## 2. Música entre perfiles (`server/api.mjs` rutas spotify, `server/spotify.mjs`, `server/alexa.mjs`)
Regla de Gabriel (13-dic): cada perfil debe ver lo que suena **en la Alexa y en la TV**, aunque lo haya puesto desde la cuenta del otro. El iPhone de la otra persona nunca se muestra, porque es personal.
Problema: Gabriel pone algo en la Alexa o en la TV **desde su propio perfil**, y Entretenimiento › Música sigue diciendo «Nada suena ahora» y «Sonando en la casa: nada ahora».
- Revisa `now-playing` (cerca de `api.mjs:271`) y `targets`. Posibles causas que debes comprobar con pruebas:
  - `isHome()` no reconoce el tipo que Spotify da a la Echo o a la TV LG (`Speaker`, `TV`, `CastAudio`, `AVR`…).
  - El token de Spotify caduca y `.catch(() => null)` oculta el error.
  - La Echo suena con Amazon Music o con la voz de Alexa, no con Spotify. En ese caso `alexa.nowPlaying(serial)` sí lo sabe: úsalo como respaldo para «Sonando en la casa».
  - La TV abre Spotify, pero la reproducción la ve solo la cuenta vinculada a la TV.
- `nowPlaying` debe devolver lo que suena en la casa aunque no haya nada en la cuenta propia: primero la cuenta propia y luego los aparatos de la casa de cualquier perfil, Echo y TV, de Spotify o de Alexa.
- Registra en `casita-hub.log` una línea corta cuando una consulta falle (sin tokens ni datos personales), para poder diagnosticar en la PC real.
- Pruebas con Spotify y Alexa falsos en `tests/entretenimiento-api.test.mjs` o `tests/spotify.test.mjs`.

## 3. Equipos al instante (`server/thinq.mjs`, `server/alexa.mjs`, rutas `/api/devices/*`, `web/lib/equipos.svelte.js`)
Problema: al pasar de una Echo a un aire LG, o al revés, se ve «Buscando la Echo…» o «Consultando LG ThinQ y la red local…» varios segundos, y parece una falla. Pasa lo mismo al cambiar de Red y privacidad a Dispositivos.
- **Servidor:** guarda en memoria el último estado conocido de `devices/overview`, del estado de Alexa y de sus aparatos. Responde al instante con eso (marcado `stale: true` y `updatedAt`) y actualiza por detrás. Cuando llegue el dato nuevo, avisa por `/api/events` (parte 4).
- **Cliente:** crea `web/lib/equipos.svelte.js`, un almacén en módulo que sobreviva al cambio de página:
  ```js
  export const equipos = $state({ overview: null, alexa: null, alexaDevices: [], updatedAt: 0, loading: false, error: null });
  export async function cargarEquipos({ force = false } = {})   // si hay datos, no pone loading y refresca por detrás
  export async function cargarAlexa({ force = false } = {})
  ```
  Que se refresque solo con el aviso `equipos` de la parte 4. **No edites `Dispositivos.svelte` ni `AlexaPanel.svelte`**: Claude los conecta a este almacén. Deja un comentario de uso al principio del archivo.

## 4. Tiempo real (`announce` en `server/api.mjs`, `web/App.svelte`, `web/lib/api.svelte.js`)
Hoy `/api/events` solo manda `cambio` cuando se guarda algo, y Gabriel tiene que cerrar la app o pulsar actualizar para ver los cambios en los equipos y en la música.
- Agrega temas sin romper `cambio`: `data: equipos` (cambió el encendido, el modo, la temperatura, la entrada de la TV o el estado de una Echo) y `data: musica` (cambió la canción, la pausa o el aparato en cualquier perfil de la casa).
- En el servidor, un sondeo ligero solo mientras haya pantallas conectadas: equipos cada 15 s y música cada 10 s. Avisa solo si algo cambió, comparando una huella pequeña. Si no hay nadie conectado, no consulta nada.
- Cliente: en `api.svelte.js`, `ui.topics` (contadores por tema) además de `ui.refresh`, y en `App.svelte` sube el contador del tema que llegue. Entretenimiento, Inicio y PantallaCancion recargan con `musica`. `equipos.svelte.js` recarga con `equipos`. El intervalo de 30 s de Entretenimiento puede quedarse como respaldo a 60 s.
- Pruebas: amplía `tests/eventos.test.mjs`.

## Al terminar
1. `npm test` y `npm run build` sin errores.
2. Borra tu fila de Reservas en `TABLERO.md`. Anota en la Bitácora qué hiciste, qué probaste, qué falta y cómo se usa `equipos.svelte.js` (en español, breve).
3. No reinicies la app.
