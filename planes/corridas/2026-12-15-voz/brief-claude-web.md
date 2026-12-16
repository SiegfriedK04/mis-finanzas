# Brief · Claude · web

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-voz/REGLAS.md` (contratos de voz). Solo `web/**`, Svelte 5, español, sin subagentes.

## Casillas
- [ ] **Enfoque por defecto:** si el aparato no tiene preferencia guardada, el asistente abre en Enfoque.
- [ ] **Enfoque mejorado** en el teléfono (390 px) y en la PC:
  - El orbe es el protagonista, más grande que hoy, centrado y con aire alrededor.
  - El subtítulo de la respuesta aparece suave (fundido) y se lee cómodo.
  - Un botón de micrófono grande y redondo al centro abajo; la caja de texto queda secundaria (un ícono de teclado la abre).
  - Estado del orbe bajo él, en una línea discreta: «Te escucho…», «Pensando…», «Hablando…».
  - Ni título, ni chips de modo, ni texto sobrante.
- [ ] **Mantén para hablar:** botón que graba con `MediaRecorder` mientras se mantiene presionado (o un toque para empezar y otro para terminar), con el orbe en `escuchando` y reaccionando al volumen del micrófono (`AnalyserNode`). Al soltar, envía el audio a `POST /api/voz/transcribir` y manda el texto como pregunta. Solo se muestra si `GET /api/voz/estado` dice `transcribir: true`; si no, en la PC usa el dictado actual de `web/lib/voz.js` y en el iPhone la pista del micrófono del teclado. Límite de 60 s.
- [ ] **Voz femenina más natural** (`web/lib/chat.svelte.js`):
  - Si `GET /api/voz/estado` dice `voz: true`, reproduce `POST /api/voz/decir` en un `<audio>` desbloqueado dentro de un toque (iOS). Si falla, usa la voz del navegador.
  - Con la voz del navegador, elige la mejor voz femenina en español: primero las «Premium», «Enhanced» o «Mejorada», luego nombres femeninos conocidos (Paulina, Mónica, Marisol, Angélica, Isabela, Francisca, Helena, Sabina, Dalia, Elvira…), luego cualquier `es-*`. Velocidad 1,0 y tono 1,05.
  - En Ajustes › Voz: selector «Voz de Casita» con las voces en español del aparato (recordado con `localStorage`) y la nota «En el iPhone puedes bajar una voz Mejorada en Ajustes › Accesibilidad › Contenido leído › Voces › Español».
- [ ] `npm run build` y `npm test`.

## Al terminar
Marca las casillas en `items-claude-web.md`, anota en `bitacora.md` y cambia tu fila del `TABLERO.md` de la corrida a «Terminó».
