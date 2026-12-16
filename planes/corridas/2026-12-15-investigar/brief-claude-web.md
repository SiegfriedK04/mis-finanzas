# Brief · Claude · web

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-investigar/REGLAS.md` (contrato). Solo `web/**`, Svelte 5 con runes, español y sin subagentes. Tu reserva ya está en `docs/agentes/TABLERO.md`. Codex cambia `server/**` a la vez: programa contra el contrato.

Lo que importa: los resultados son largos. **Nunca se leen completos en voz alta ni se escriben enteros en el subtítulo del orbe.**

## Casillas
- [ ] **Voz:** si la respuesta trae `resumenVoz`, eso es lo único que se lee en voz alta (`web/lib/chat.svelte.js`, `hablar`). En Enfoque, el subtítulo muestra ese resumen y un botón grande **«Ver plan»**.
- [ ] **Tarjeta de la ficha** (`ficha`), en Historial y en Enfoque: título según el tipo («Voy a buscar en internet»), las `lineas`, la nota «No envío nombres, finanzas ni datos de la casa» y los botones Buscar (principal) y Cambiar.
- [ ] **Investigando:** si llega `investigacion.estado==='buscando'`, el orbe queda en estado «pensando» con el texto «Investigando… te aviso cuando esté», y la web consulta `GET /api/assistant/investigacion/:id` cada 5 s, **solo mientras** siga en `buscando` y la pestaña esté visible. Al pasar a `lista`, recarga el historial y muestra el resultado. Con `error`, el mensaje del servidor.
- [ ] **Hoja del plan**:
  - componente nuevo `web/components/asistente/PlanVista.svelte` dentro de `Hoja.svelte`, con X y cierre al deslizar;
  - arriba, un resumen con total, si alcanza, fechas e «Investigado el …»;
  - debajo, secciones plegables con tarjetas cortas, en este orden:
    - Presupuesto, con barras por partes;
    - `plan.secciones` (hospedaje, vuelos, comida, lugares, transporte, requisitos, avisos, modelos y tiendas): cada ítem con nombre, detalle, precio, zona u horario y enlace («Abrir», en una pestaña nueva con `rel="noopener noreferrer"`); si trae `elegir`, un botón «Elegir» que envía `elegir.text`;
    - el Itinerario actual;
    - Clima, Ahorro y Pendientes;
    - al final, fuentes y fecha.
  - Hay que reusar lo que hoy pinta `ChatMensaje.svelte` (bloque `section.plan`) moviéndolo a `PlanVista`, para no duplicarlo. En el Historial el plan sigue en el mensaje, pero corto (título, total y «Ver plan»).
- [ ] **Mis planes**: en los ajustes de Casita (grupo Conversación) o como botón en la hoja de Historial, la lista de `GET /api/assistant/planes`. Al abrir uno, se ve en la hoja del plan.
- [ ] **«Revisar con internet»** en la hoja del plan, si tiene `id`. Llama `POST /api/assistant/planes/:id/revisar` y sigue el mismo flujo de investigando.
- [ ] Revisa que a 390 px nada se encima.

## Verificación
`npm run build` y `npm test`. No reinicies la app ni uses el puerto 4300. Marca `items-claude-web.md`, anota en `bitacora.md` y borra tu fila del tablero.
