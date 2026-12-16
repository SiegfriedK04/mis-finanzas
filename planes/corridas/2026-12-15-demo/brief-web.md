# Brief · Claude · web

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-demo/REGLAS.md`, con el **contrato servidor ↔ web**. Solo `web/**`. Svelte 5 con runes. Tu reserva ya está en `docs/agentes/TABLERO.md`. Todo en español. Codex trabaja a la vez en `server/**`: no lo toques.

Las líneas citadas son de la auditoría: búscalas por contenido, porque pueden haberse movido.

## Tanda 0 · Lo que pidió Gabriel
- [x] **0.10 · Carátula que lleva al reproductor.** En la tarjeta de música de Casita (el orbe, el chat flotante y el historial; busca en `components/ChatMensaje.svelte`, `components/asistente/` y `pages/Asistente.svelte`), tocar la carátula abre la pantalla completa del reproductor (`components/PantallaCancion.svelte`), la misma que se abre desde Música. Funciona con el dedo en el iPhone y con clic. El objetivo táctil mide al menos 44 px.
- [x] **0.11 · Cuadro detrás del orbe.** En el modo Enfoque, el contenedor del asistente tiene otro color que el fondo y se ve un cuadro gigante detrás del orbe.
  - Haz que se funda con el fondo de la app: fondo transparente o el mismo token, sin borde ni sombra visibles, con el degradado azul solo detrás del orbe.
  - Revísalo en modo claro y oscuro, y a 390 px de ancho.

## Tanda A · Lo que rompería la presentación
- [x] **A8 · Pestañas de Estado.** En `App.svelte`, cerca de la línea 296, el snippet `{secciones}` se pasa solo a agenda, hogar y gastos. Agrega `current.id==='estado'` para que Servidor e Internet muestren sus pestañas.
- [x] **A9 · Inicio colgado en «Cargando…».** En `pages/Resumen.svelte`, cerca de 39–44, `/api/people` se pide una sola vez y el error se traga.
  - Reintenta una vez.
  - Si falla, muestra el error con un botón «Reintentar» (`components/ErrorCarga.svelte`).
  - Vuelve a cargarlo con `ui.refresh`.
- [x] **A10 · Recargas en cascada (web).** En `App.svelte`, cerca de 140, el contador de alertas pide `/api/agenda` sin fechas. Pide `?from=<hoy>&to=<hoy+7>` (fecha local de Panamá).
- [x] **A11 · Límite de tiempo en las peticiones.** En `lib/api.svelte.js`:
  - `AbortSignal.timeout(15000)` por defecto, combinado con la señal de quien llama (`AbortSignal.any`).
  - Más tiempo para los flujos largos: la TV, Spotify en la TV, la voz y el asistente. Usa al menos lo que ya esperan hoy.
  - Si se agota el tiempo: «La acción tardó demasiado; revisa el equipo».
  - Los botones de música no se quedan desactivados (`lib/musica.svelte.js`, cerca de 196).
- [x] **A12 · Revisar `ok:false` como respaldo.** En `pages/Dispositivos.svelte` (cerca de 120) y `pages/Resumen.svelte` (cerca de 182), si la respuesta trae `ok === false`, se muestra el error y no se actualiza la tarjeta. Así queda cubierto el 502 del contrato.
- [x] **Contrato 4 · Foto vieja.** Si `/api/home/devices` o el resumen traen `stale:true`, se muestra el `aviso` en pequeño, sin bloquear botones.

## Tanda B · Fallas que se notan
- [x] **#5 · Gastos.** Indicador «Leyendo recibo…» en `Gastos.svelte` mientras se procesa.
- [x] **#6 · Teclado del iPhone.** Se abre en el mismo toque: `preventDefault` y `focus()` sin `await` antes.
- [x] **#7 · Grabación.** `onDestroy` en `Asistente.svelte` descarta la grabación al salir de la pestaña.
- [x] **#8 · Panel de Alexa.** No borra el texto si falla, y bloquea los botones mientras trabaja (también en `Equipos`).
- [x] **#9 · Modo noche.** Muestra un estado de carga y no acumula pedidos.
- [x] **#10 · Aire.** Los cambios sin aplicar no se pierden con la actualización en vivo (`{#key}` en `Dispositivos.svelte`, cerca de 219).
- [x] **#11 · Compras.**
  - Marcar un producto cambia al instante (optimista) y se revierte si falla.
  - «Total pagado» no se borra.
- [x] **#12 · Finanzas › Mes.** Botón «Reintentar».
- [x] **#13 · Proyectos.** try/catch con mensaje.
- [x] **#14 · Chat.** La pregunta vuelve al cuadro de texto si falla.
- [x] **#15 · `PonerEn.svelte`.** Protección contra doble toque.
- [x] **#16 · Compras y Dispositivos.** Botones de 44 px.
- [x] **#17 · Historial.** `{#each}` con clave.
- [x] **M11 · Chat.** Ignora mensajes de 1–2 letras sin sentido; «sí», «no» y «ok» sí pasan.

## Verificación
- Corre `npm run build` sin avisos nuevos, `npm test` y `npm run wiki:lint`.
- Anota en `planes/corridas/2026-12-15-demo/bitacora.md`, bajo «Claude · web», qué hiciste y qué falta, y borra tu fila del tablero.
- No reinicies la app ni uses el puerto 4300. No lances subagentes.
