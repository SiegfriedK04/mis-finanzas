# Brief · Claude · web tanda 2 (C6–C12)

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-15-vocabulario/REGLAS.md` y la sección «Fase C · media» de `PLAN.md`. Solo `web/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español, Svelte 5 con runes.

## Casillas
- [x] **C6.** `chat.mode` (Auto, Rápido o Profundo) se guarda igual que los demás ajustes de `web/lib/chat.svelte.js` (con `guardado`).
- [x] **C7.** Mientras se transcribe, no se puede empezar otra grabación. El `escuchando(false)` de la transcripción vieja no pisa una grabación nueva.
- [x] **C8. Pantallas de 390 px y 375 px.**
  - La fila de botones de abajo (`.mic-fila` en `web/pages/Asistente.svelte`) se parte en dos líneas, o «Respuesta completa» queda como ícono cuando no cabe (debajo de unos 400 px).
  - El área de la respuesta bajo el orbe (`.foco`) tiene scroll vertical (`overflow-y:auto; touch-action:pan-y`) cuando muestra una tarjeta de acción, como los gastos, para que no se corte arriba.
- [x] **C9. Tarjetas resueltas.** Al cargar el historial, las tarjetas de acción ya canceladas, descartadas o confirmadas no vuelven a mostrar sus botones. Si el servidor no guarda ese estado, guárdalo en `localStorage` por id de mensaje, solo con `{ id: 'cancelada' | 'hecha' }`, sin texto.
- [x] **C10. Voz con la pantalla bloqueada.** Al ocultarse la app, la voz del servidor no sigue con el siguiente fragmento, y «Hablando…» vuelve a reposo si iOS no avisa que terminó (un respaldo con temporizador).
- [x] **C11. Micrófono de Inicio.** En pantallas táctiles, el micrófono y la pregunta rápida de Inicio (`web/pages/Resumen.svelte`) llevan a `#asistente`. Además, al empezar a grabar en Casita también se llama a `POST /api/assistant/warm`, si existe, sin esperar la respuesta.
- [x] **Baja:**
  - «Volver a preguntar» no deja la pregunta duplicada;
  - las importaciones diferidas tienen un camino de error con aviso;
  - botones de al menos 44 px: la X de gastos, 👍/👎, «Editar», «Quitar» y el botón de menú flotante;
  - el orbe (`web/components/asistente/Orbe.svelte`) va a unos 30 fps en reposo y en pausa con una hoja abierta o la app oculta;
  - el sondeo de música de `web/pages/Entretenimiento.svelte` no corre cada segundo al final de la canción;
  - se borra `MOSTRAR_SUGERENCIAS`.

## Verificación
Corre `npm run build` y `npm test`. Anota en la bitácora y borra solo tu reserva. No reinicies la app ni uses el puerto 4300. No lances subagentes. Codex está cambiando `server/**` al mismo tiempo: no lo toques.
