# Brief · Claude · web tanda 1 (C1–C5 e interruptor)

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-15-vocabulario/REGLAS.md` y la sección «Fase C · alta» de `PLAN.md`. Solo `web/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español, Svelte 5 con runes, y el estilo de los archivos vecinos.

## Casillas
- [ ] **C1.** «Quitar» y «Vaciar lista» de `web/components/asistente/AjustesCasita.svelte` (cerca de las líneas 75 y 80) usan `del()` de `web/lib/api.svelte.js` en vez de `api(..., {method:'DELETE'})` sin cuerpo, que el servidor rechaza con 403.
- [ ] **C2. El orbe cancela.** En `web/pages/Asistente.svelte`, tocar el orbe mientras Casita está ocupada, pensando o hablando llama a `stop()` y `callar()`. Ya no queda deshabilitado mientras está ocupado.
  - Límites de tiempo con `AbortSignal.timeout` (combinado con el `AbortController` actual por `AbortSignal.any`, si existe; si no, con un `setTimeout` que aborte):
    - unos 90 s en `ask()` (`web/lib/chat.svelte.js`), con el mensaje «Casita tardó demasiado. Intenta de nuevo.» en vez de «Respuesta detenida»;
    - 30 s en la transcripción (`Asistente.svelte`, el `fetch` de `/api/voz/transcribir`);
    - 15 s por fragmento de voz del servidor (`chat.svelte.js`, `hablarServidor`).
  - La pista bajo el orbe dice «Toca para detener» mientras piensa o habla.
- [ ] **C3. Volver de la pantalla bloqueada.** En `web/lib/chat.svelte.js`, un solo lugar maneja `visibilitychange`:
  - al ocultarse, `callar()`;
  - al volver, `loadHistory(true)` (o lo equivalente) si el último mensaje es un error, una pregunta sin respuesta o algo «detenido».

  Así aparece la respuesta que el servidor sí terminó.
- [ ] **C4.** `pararGrabar()` y el caso «se soltó antes de que abriera el micrófono» (`Asistente.svelte`, cerca de `empezarGrabar`) siempre dejan `escuchando(false)` y la pista en reposo.
- [ ] **C5.** `desbloquearVoz()` se llama en `pulsoAlto` (pointerup), donde iOS sí cuenta el gesto, y no solo en `pointerdown`.
- [ ] **Interruptor de Ollama** en Estado › Servidor (busca la pantalla de Estado en `web/pages/`), visible solo para el administrador:
  - el texto «Modelo local (Ollama)» y la nota «Apagado: libera la tarjeta gráfica. Las preguntas abiertas se alternan entre Claude Haiku y Codex Luna.»;
  - usa `GET`/`PUT /api/sistema/ollama` según el contrato de la corrida, y si la ruta todavía no existe (404), no muestra el interruptor.

## Verificación
Corre `npm run build` y `npm test`. Anota en la bitácora de la corrida y borra solo tu reserva. No reinicies la app ni uses el puerto 4300. No lances subagentes.
