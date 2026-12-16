# Brief · Claude · web

Lee primero `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-enfoque-reporte/REGLAS.md`. Solo `web/**`, Svelte 5 con runes, todo en español. Reserva en `docs/agentes/TABLERO.md` como «Claude · web». No lances subagentes. Codex trabaja en `server/**` al mismo tiempo.

## Contexto
Gabriel vio el asistente nuevo en el iPhone (`web/pages/Asistente.svelte`, `web/components/AsistenteFlotante.svelte`, `web/components/ChatMensaje.svelte`, `web/components/asistente/Orbe.svelte`, `web/lib/chat.svelte.js`). Le encanta cómo se ve sin conversación: el orbe grande en el panel azul, «Leer en voz alta» y el saludo. Lo que **no** quiere: que al conversar el orbe se encoja a un avatar chico en la cabecera y el texto llene todo, porque se pierde el diseño. Tampoco escuchó nada con «Leer en voz alta» en el iPhone (estaba en modo silencio).

## Casillas
- [ ] **El orbe no se encoge a avatar.** En la vista normal, el orbe queda como protagonista arriba del panel (pegajoso, tamaño medio en el teléfono, ~150–190 px), y la conversación se desplaza debajo con un desvanecido arriba. Quita el paso a la cabecera chica.
- [ ] **Modo Enfoque** (botón junto al orbe y en ajustes; se recuerda en el aparato con `localStorage`):
  - Pantalla limpia: se esconden el título de la página, los chips Auto/Rápido/Profundo, la explicación de la ruta, el panel lateral y el historial.
  - Orbe grande al centro, como en la vista sin conversación.
  - Debajo, solo la última pregunta (pequeña) y la última respuesta como subtítulo (máx. ~4 líneas, con «Ver completa» que la abre en una hoja). Los botones de la respuesta (`choices`, confirmaciones, ¿Quisiste decir…?) siguen visibles como chips.
  - Compositor abajo con el micrófono destacado si el dictado está disponible (`web/lib/voz.js`). Si no lo está (por ejemplo, la app instalada en el iPhone), una pista breve: «Toca el micrófono del teclado para dictar».
  - Botón «Historial» que abre la conversación completa en una hoja, y «Salir de Enfoque».
  - También en `AsistenteFlotante.svelte` si encaja sin forzar.
- [ ] **Sugerencias de preguntas escondidas** por ahora (detrás de una constante fácil de volver a encender).
- [ ] **«Datos usados» escondido por defecto** en las respuestas (`ChatMensaje.svelte`); se enciende con «Mostrar datos usados» en los ajustes del asistente.
- [ ] **Ajustes del asistente (menú «⋯») reordenados** en grupos lógicos con títulos cortos. Propuesta, ajústala a lo que ya existe:
  - **Vista:** Enfoque, Mostrar datos usados, Mostrar de dónde vino la respuesta (si existe).
  - **Voz:** Leer respuestas en voz alta, «Probar voz», y una nota: «Si el iPhone está en silencio, puede no sonar».
  - **Respuestas:** modo Auto/Rápido/Profundo con su explicación (la explicación sale de la pantalla principal y vive aquí).
  - **Conversación:** borrar historial.
  - **Administración** (solo administrador): Aprendizaje y estado de Ollama.
- [ ] **Voz que sí suene en el iPhone** (`web/lib/chat.svelte.js`): iOS solo deja hablar si la primera vez ocurre dentro de un toque. Al encender «Leer en voz alta», al tocar «Probar voz» y al enviar un mensaje, «desbloquea» `speechSynthesis` dentro del mismo toque (una frase vacía o `resume()`). Carga las voces también con `voiceschanged`, porque en iOS `getVoices()` llega vacío al principio.
- [ ] **«Escuchar después»** en Música: en cada canción de una lista (`web/components/musica/ListaDetalle.svelte`) y en los resultados de búsqueda, además de reproducir, una opción «Escuchar después» que la agrega a la cola (`POST /api/spotify/queue { uris: [uri] }`) con el aviso «Sonará después de la actual».
- [ ] Revisa a ojo en 390 px y en la PC que el orbe se vea igual de bien que hoy sin conversación.

## Verificación
- `npm run build` y `npm test`. No reinicies la app ni uses el puerto 4300.
- Marca las casillas en `items-claude-web.md`, anota en `bitacora.md` y borra tu fila del tablero.
