# Brief · Codex · tanda A · lo que rompería la presentación

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-demo/REGLAS.md`, con el **contrato servidor ↔ web**. Solo `server/**`, `tests/**` e `iniciar.cmd`. La tanda 0 ya terminó en este mismo árbol: no rompas sus pruebas. Tu reserva ya está en `docs/agentes/TABLERO.md`. Todo en español.

Las líneas citadas son de la auditoría: búscalas por contenido, porque pueden haberse movido.

## Casillas
- [x] **A1 · Éxito falso en el aire y la TV.**
  - Hoy `thinq.mjs` (en `controlNube`, cerca de la línea 296) atrapa el error de la nube y devuelve `{ok:false, detalle}`, y `/api/devices/action` (`api.mjs`, cerca de 1511) lo manda como 200.
  - Debe responder **502** con `{ error, detalle }`, como dice el contrato.
  - La confirmación del asistente («Acción enviada al dispositivo», cerca de `api.mjs:1463`) y el motor (`server/asistente/acciones.mjs` y `hogar.mjs`) tratan `ok:false` como error y lo dicen.
- [x] **A2 · Pausa 1222 solo para el sondeo.** `PAUSA_1222` (10 min) se aplica solo al sondeo de fondo. Una orden del usuario siempre se intenta y, si funciona, quita la pausa del equipo.
- [x] **A3 · Límite de LG (1314 «Exceeded User API calls», y 1306).**
  - La lista de equipos va en caché unos 10 min.
  - El estado se sondea cada 60 s o más, y solo con una pestaña visible. Hoy es cada 15 s mientras haya cualquier pestaña abierta (`api.mjs`, cerca de 279–285).
  - `/api/home/devices` usa la foto (`overview('snapshot')`) en vez de otra consulta.
  - Con 1314 o 1306: se pausa la nube 10–15 min y se sirve la última foto con `stale:true` y un `aviso` amable (contrato, punto 4). Las órdenes del usuario sí se intentan.
- [x] **A4 · TV que se duerme.**
  - En `webos-control.mjs`, si `request()` agota el tiempo o el socket se cierra, se borra la sesión y se reintenta **una vez** con un `connect()` nuevo.
  - Ping liviano cada 20–30 s solo mientras la TV figura encendida. Respeta la memoria «red sin tráfico constante»: nada de pings con la TV apagada.
- [x] **A5 · Spotify** (`spotify.mjs`).
  - Un reintento a los 300 ms ante ECONNRESET, socket, tiempo agotado o 5xx.
  - La espera escalonada (backoff) empieza en el segundo fallo seguido.
  - Durante el backoff, «ahora suena» devuelve la última canción con `stale:true`, no `null`.
  - Los controles PUT se reintentan una vez. Next y previous solo si la petición no llegó a Spotify.
  - Un «Play» que da 404 tras una pausa larga hace `transfer` al último aparato y reintenta.
- [x] **A6 · Alexa al arrancar** (`index.mjs`, cerca de 173, y `alexa.mjs`).
  - Si el error no es 401, reintenta a los 15 s, 1 min y 5 min.
  - Separa el mensaje de red del de sesión.
  - Con sesión guardada, `need()` reconecta.
- [x] **A7 · Caídas sin rastro.**
  - `process.on('uncaughtException')` y `unhandledRejection` dejan una línea en el log y, en el primer caso, `exit(1)`.
  - `iniciar.cmd` vuelve a arrancar enseguida si el proceso sale con error. Que sea un bucle con pausa de 3 s y sin duplicar instancias, en vez de esperar los 5 min del Vigilante.
  - No rompas `scripts/arrancar-oculto.vbs` ni el botón «Reiniciar Casita» (`server/sistema.mjs`).
- [x] **A10 · Recargas en cascada (servidor).** `announce()` (cerca de `api.mjs:720`) no anuncia `cambio` tras `/api/assistant/warm`, `/api/assistant/ask`, `/api/assistant/feedback`, `/api/alexa/*` ni `/api/spotify/*`. Excepción: si el asistente sí cambió datos de la casa (un gasto, una compra, una tarea), ahí se anuncia.

## Pruebas nuevas
- Acción de ThinQ con `ok:false` → 502.
- 1222 en el sondeo no bloquea la orden.
- 1314 → pausa y foto con `stale`.
- El socket de la TV con tiempo agotado se reconecta y reintenta una vez.
- Spotify con ECONNRESET reintenta y devuelve la última canción.
- Alexa reintenta al arrancar.
- `announce` ignora las rutas de música y voz.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs`, `node planes/corridas/2026-12-15-demo/verificar-revision.mjs` y `npm run wiki:lint`. Anota en la bitácora de la corrida, bajo «Codex · tanda A», y borra tu fila del tablero. No reinicies la app ni uses el puerto 4300.
