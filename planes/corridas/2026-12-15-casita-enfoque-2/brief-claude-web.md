# Brief · Claude · web

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-casita-enfoque-2/REGLAS.md` (contrato `controles`). Solo `web/**`, Svelte 5 con runes, español, sin subagentes. Reserva en `docs/agentes/TABLERO.md` como «Claude · web». Codex cambia `server/**` a la vez: programa contra el contrato.

## Casillas
- [ ] **Solo Enfoque** (`web/pages/Asistente.svelte`, `web/lib/chat.svelte.js`): quitar la vista normal de texto, el interruptor Enfoque y «Salir de Enfoque». La conversación completa vive en la hoja Historial.
- [ ] **El recuadro azul arriba:** ocupa la pantalla desde arriba, con zona segura del iPhone.
  - Arriba a la izquierda, el botón del menú lateral (☰), que abre el menú de `web/App.svelte`. En esta pestaña se esconden `menu-flotante` y la barra de arriba del teléfono.
  - Arriba a la derecha, la bocina (leer en voz alta, o silenciar mientras habla) y ⚙ (abre los ajustes).
  - En la PC se ve igual de limpio, centrado.
- [ ] **La nota amarilla** (`caveat`) no va como texto en Enfoque: un candado pequeño junto al subtítulo, que la muestra al tocarlo.
- [ ] **El orbe es el micrófono:**
  - Un toque empieza a escuchar y otro termina; mantenerlo también graba (lógica actual de `web/lib/grabar.js`).
  - `role="button"` y `aria-label` «Toca para hablar».
  - Al escuchar crece, reacciona a la voz y abajo dice «Te escucho… toca para enviar».
  - Si `voz.transcribir` es falso, tocarlo abre el teclado.
  - Se quita el botón de micrófono grande.
- [ ] **Mini reproductor** dentro del recuadro cuando suena música (almacén `web/lib/musica.svelte.js`): carátula pequeña, título, artista, pausa o seguir y siguiente. Al tocarlo se abre el reproductor completo actual.
- [ ] **Botones según la respuesta:** si la última respuesta trae `controles`, se ven como botones redondos con ícono bajo el subtítulo (pausa, seguir, siguiente, anterior, subir, bajar; `entrada` y `app` como chip con texto). Al tocarlos se envía `text`.
- [ ] **Deslizar:** hacia arriba sobre el recuadro abre Historial. Historial, «Ver completa», Ajustes y el chat flotante (`web/components/AsistenteFlotante.svelte`) tienen agarradera, X, cierre al deslizar hacia abajo y Escape.
- [ ] **Ajustes (⚙) como hoja**, en este orden:
  1. **Voz:** Leer en voz alta, Voz de Casita (Dalia o del aparato) y velocidad, y Probar voz. La voz del aparato y la nota del iPhone solo cuando no hay Dalia.
  2. **Respuestas:**
     - modo Auto, Rápido o Profundo con su explicación;
     - «Guardar gastos dictados sin preguntar»;
     - un solo interruptor «Mostrar detalles de cada respuesta», que junta los actuales «datos usados» y «de dónde vino»;
     - «¿Por dónde va cada respuesta?» plegado;
     - quitar «Mes de las preguntas».
  3. **Personalización · qué botones se ven:** interruptores en `localStorage`, con el patrón de `setVista`: Historial (sí), Teclado (sí), Bocina (sí), Mini reproductor (sí), Botones según la respuesta (sí) y Botón de micrófono (no). Si se enciende el último, vuelve el botón grande.
  4. **Conversación:** borrar historial.
  5. **Administración** (solo administrador):
     - **Aprendizaje:** junta los paneles «Aprendizaje» y «Preguntas que no entendí», que hoy se repiten, más «Preparar revisión».
     - **Modelo local:** Ollama y modo juego.
- [ ] **Comentarios de 👎 que se pierden** (`web/components/ChatMensaje.svelte`, `opinar` en `chat.svelte.js`): el comentario de «¿Qué esperabas?» se guarda también al cerrar el campo o al perder el foco, no solo con «Enviar». Muestra «Comentario guardado ✓» y deja editarlo.
- [ ] Revisa a 390 px y en la PC que nada se encime (orbe, subtítulo, controles, mini reproductor).

## Verificación
`npm run build` y `npm test`. No reinicies la app ni uses el puerto 4300. Marca `items-claude-web.md`, anota en `bitacora.md` y borra tu fila del tablero.
