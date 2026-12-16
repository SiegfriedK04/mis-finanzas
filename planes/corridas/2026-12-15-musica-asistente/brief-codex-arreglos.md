# Brief · Codex · arreglos (servidor)

Lee primero `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-musica-asistente/REGLAS.md`, que tienen los contratos. Responde y comenta en español. Reserva tus archivos en `docs/agentes/TABLERO.md` con la fila «Codex · arreglos».

## Contexto
Gabriel y Stephany reportaron fallos. Tu parte es arreglar ThinQ, el 404 de Ollama y el enrutador del asistente, y enseñarle al motor propio (`server/asistente/`) a manejar la cola de música, a consultar el estado de los equipos, la TV (entradas HDMI y apps), el ventilador del 1 al 5 y los apodos.

## Casillas
### A · Arreglos
- [x] **ThinQ, errores** (`server/thinq.mjs`, `apiError` ~línea 33):
  - Hoy cualquier `1103/1218/1302` o `401` se informa como «token no válido». Solo debe ser token un `401` o un código que LG documente como token; ante la duda, «LG no aceptó la orden» con el código.
  - `act()` y `status()` devuelven `motivo: 'token'|'valor'|'red'` (ver contrato).
  - Registra `errorCode` y `errorMessage` con `console.log('ThinQ · …')`, sin token.
  - `overview()` no debe tragarse el error con `.catch(() => null)`: que pase el detalle.
- [x] **ThinQ, ventilador:**
  - Si el perfil trae `airFlow.windStrengthDetail` escribible, úsalo; si no, `windStrength`.
  - Ofrece las opciones en la acción `fan` (`thinq.mjs` ~68-85).
  - En `server/asistente/hogar.mjs` (mapa ~línea 15 y `orden()` ~48): primero la coincidencia exacta, luego la parcial. Hoy `includes()` confunde `LOW` con `LOW_MID`.
  - Los números 1–5 se asignan en el orden de las opciones del perfil, sin las de tipo AUTO; «automático» va a la opción AUTO.
  - Mantén «bajo/medio/alto».
- [x] **`GET /api/thinq/diagnostico`** (solo el administrador; ver contrato). Lista las propiedades escribibles con sus opciones.
- [x] **Ollama 404** (`server/ollama-assistant.mjs`, `request()` ~:95-101, `model()` ~:178, caché `installed` ~:234):
  - Ante un 404, vacía la caché, vuelve a sondear los modelos instalados, elige uno instalado (preferido `qwen3.5:9b`) y reintenta una vez.
  - Si el ajuste `ollama:model` o `OLLAMA_MODEL` nombra un modelo que no está, se ignora y se registra.
  - El mensaje final dice «No encuentro el modelo X en Ollama», no «error 404».
- [x] **Enrutador** (`server/ai-router.mjs`, `plan()` ~:169):
  - Si el motor no entendió y la pregunta es del dominio de la casa (música, canción, cola, lista, Spotify, Alexa, Echo, tele, TV, HDMI, aire, ventilador, equipo, encender, apagar, recordatorio, alarma, compras, agenda), la ruta es `local` (Qwen), nunca `cli` ni `fast`, salvo el modo «Profundo» elegido a mano.
  - En `server/ai-providers.mjs` (prompt `deep` ~:45), agrega un párrafo con lo que Casita sabe hacer (equipos, música y cola, agenda, recordatorios, compras, finanzas) y la orden de no decir nunca «solo soy una app de finanzas». Si no puede hacerlo, que sugiera la frase con que Casita sí lo hace.
- [x] **Aprender de otros:** cuando una pregunta del dominio de la casa la contesta Qwen, Claude o Groq, se anota en `ai_desconocida` con una columna nueva `respondio` (`ALTER TABLE … ADD COLUMN` idempotente). Así se sabe qué enseñarle al motor.

### C · El motor entiende más (`server/asistente/`)
- [x] **Cola** (`musica.mjs`; usa `spotify.queue`, `spotify.search` y `spotify.playPlaylist` del contrato, que hace Codex · música; en las pruebas usa dobles):
  - «agrega Golden a la cola», «ponla en cola», «haz/crea una cola con canciones de KPop Demon Hunters», «pon 10 canciones de Freya Skye».
  - Busca, encola en el aparato que suena y, si nada suena, ofrece los aparatos como botones (igual que hoy) y al elegir reproduce la primera y encola el resto.
  - Responde con cuántas encoló y sus títulos.
- [x] **DJ:** «pon el DJ en la Echo / pon el DJ de Spotify» → `alexa.textCommand(serial, 'pon el dj en spotify')`, con botones si hay varias Echo.
- [x] **Estado:**
  - Más frases en `entender.mjs`: «¿cuál es el estado del aire?», «¿qué hay prendido?», «¿está encendida la tele?», «¿a cuánto está el aire?».
  - «¿Qué canción suena (en la Echo / en la tele)?» pasa al motor (hoy está en `ollama-assistant.mjs` ~:337 con una regex exacta) y acepta variantes.
- [x] **TV** (`server/webos-control.mjs` + `hogar.mjs`):
  - Acciones `inputs` (`ssap://tv/getExternalInputList`) y `switch_input` (`ssap://tv/switchInput` con `inputId`, p. ej. `HDMI_2`).
  - «cambia a HDMI 2 (en Estivi)», «pon la entrada HDMI 1».
  - «pon/abre Netflix (YouTube, Disney+…) en la tele» con `launch` y la lista de apps.
- [x] **Apodos:** setting `equipos:alias`, `PUT /api/devices/alias` y `alias` en `overview`. `buscarEquipo()` (`hogar.mjs` ~:29) y `nombres()` también comparan los apodos («Estivi» → la TV).
- [x] **Ventilador desde el chat:** «pon el ventilador del aire en 2 / 5 / automático».

## Pruebas
- Archivos nuevos:
  - `tests/thinq.test.mjs`: clasificación de errores; mapeo 1–5 con perfiles de 3 y de 5 niveles más AUTO; exacta antes que parcial.
  - `tests/asistente-cola.test.mjs`: cola, DJ, estado, HDMI, apps, apodos y ventilador.
  - `tests/ollama-404.test.mjs`.
  - `tests/ai-router-dominio.test.mjs`: la cola de canciones nunca va a `cli` ni a `fast` en auto.
- `npm test` completo y `node scripts/evaluar-asistente.mjs` (debe seguir en 60/60 + 8/8).
- Al terminar, anota en `planes/corridas/2026-12-15-musica-asistente/bitacora.md` y borra tu fila del tablero.
