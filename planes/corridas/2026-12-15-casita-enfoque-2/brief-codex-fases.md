# Brief · Codex · fases 4 y 6, y tareas desde el chat

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-casita-enfoque-2/REGLAS.md`. Solo `server/**`, `tests/**` y `scripts/**`. Reserva en `docs/agentes/TABLERO.md` como «Codex · fases». Español. Empieza después de que «Codex · arreglos» haya cerrado.

## Casillas
- [x] **Fase 4 · más planes guiados:** plantillas `compra_grande`, `evento`, `presupuesto_mes` y `proyecto_casa` en `server/asistente/planes/`, con el mismo esquema que `viaje.mjs` y `conversacion.mjs`: pasos, «no sé» con valor por defecto, cambiar, cancelar, tarjeta `plan` y botones para crear la meta, el proyecto o las tareas y los recordatorios, con confirmación. Usan las finanzas reales, igual que `consejos.mjs`. Frases de inicio naturales («quiero comprar una lavadora», «planeemos el cumpleaños de…», «armemos el presupuesto del mes», «quiero pintar el cuarto»).
- [x] **Tareas desde el chat** (`server/asistente/acciones.mjs`): «agrega comprar pintura al proyecto del cuarto» o «crea una tarea…» → tarea en un proyecto existente, con confirmación y deshacer, como las acciones de la fase 1. Si el proyecto no existe, ofrecer crearlo.
- [x] **Fase 6 · reporte semanal:**
  - `scripts/reporte-asistente.mjs` y un aviso semanal al administrador (el lunes en la mañana, con el notificador existente): % que respondió el motor, lo no entendido, los 👎 con lo esperado y lo que respondió otro modelo. Reusa `server/asistente/revision.mjs` y `aprendizaje.panel()`.
  - Sin consultas periódicas a equipos ni a la red.
- [x] Pruebas: flujos completos de cada plantilla, tareas con deshacer y el reporte semanal con datos de prueba.

## Verificación
`npm test`, `node scripts/evaluar-asistente.mjs` y `npm run wiki:lint`. Marca `items-codex-fases.md`, anota en `bitacora.md`, borra tu reserva. Marca también las casillas correspondientes en `planes/asistente-acciones-y-planes.md` (fase 4, tareas de la fase 1 y la primera de la fase 6). No reinicies la app.
