# Brief · Codex · motor (servidor)

Lee primero `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-motor-fases-2-3/REGLAS.md`, que tienen los contratos que la web ya usa. Trabaja en español. Reserva en `docs/agentes/TABLERO.md` con la fila «Codex · motor».

## Contexto
El motor propio (`server/asistente/`: `entender.mjs`, `motor.mjs`, `acciones.mjs`, habilidades) entiende lo cotidiano sin modelo. Lo que no entiende va a `ai_desconocida` (ahora con la columna `respondio`) y a Qwen. Ahora debe aprender con el uso (fase 2) y armar planes guiados, empezando por un viaje a Nueva York (fase 3). Lee las fases 2 y 3 de `planes/asistente-acciones-y-planes.md`.

## Fase 2 · Aprendizaje base
- [x] Tabla `ai_ejemplo (id, profile, frase, intent, origen: 'eleccion'|'accion'|'guiada', creado)`. `entender()` consulta primero los ejemplos: con una frase normalizada igual o casi igual (distancia baja), usa esa intención con confianza alta.
- [x] **¿Quisiste decir…?:** con confianza entre 0,45 y 0,7 no se manda a Qwen; se responde con 2–3 intenciones candidatas como `choices` (frase de ejemplo en `text`) más «Otra cosa», que sí va a Qwen. `POST /api/assistant/eleccion` guarda el ejemplo.
- [x] **Acción hecha y no deshecha** en 30 s → ejemplo `accion`. **«Deshacer» antes de 30 s** → se marca como malentendido y aparece en el panel.
- [x] `messageId` en `ask` e `id` y `feedback` en el historial; tabla `ai_feedback`; `POST /api/assistant/feedback` según el contrato.
- [x] `GET /api/assistant/aprendizaje` y `DELETE …/no-entendida`, solo para el administrador.

## Fase 3 · Conversaciones guiadas
- [x] `server/asistente/conversacion.mjs`: plantillas declarativas (pasos con campo, pregunta, opciones y validador), estado por perfil en memoria y en la tabla `ai_conversacion` (30 min de vigencia), retomar («sigamos con el viaje»), cambiar un dato («mejor 6 días»), cancelar y «no sé» (usa un valor por defecto razonable y lo dice). Mientras hay una guía activa, sus respuestas van antes que el resto del motor, salvo una orden clara de otra cosa (equipos o música), que se atiende sin perder la guía.
- [x] `server/asistente/planes/viaje.mjs`: destino, mes, días, personas, presupuesto, intereses, ritmo y hospedaje → costos por partes (vuelo estimado, hospedaje, comida, transporte, atracciones, visa si aplica), itinerario por día, clima, plan de ahorro con las finanzas reales (ahorro mensual libre de los últimos 3 meses, igual que `consejos.mjs`) y pendientes. Botones: crear la meta de ahorro, el proyecto con tareas, las fechas en la agenda y los recordatorios, con las acciones existentes o nuevas en `acciones.mjs` y confirmación.
- [x] `server/asistente/clima.mjs`: Open-Meteo (climatología del mes por coordenadas, con caché de 30 días); solo viajan coordenadas; sin red, `clima: null` y el plan sigue.
- [x] `conocimiento/destinos/nueva-york.json` con `actualizado`, `fuente` y `vigenciaDias: 90`: coordenadas; costos típicos por noche según tipo de hospedaje; comida por día según ritmo; metro $3 con tope OMNY semanal de $35; visa B1/B2 $185 (la tarifa extra de $250 queda como «sin confirmar»); atracciones con precio aproximado; barrios. Si pasó la vigencia, el plan lo avisa.
- [x] Frases de inicio: «quiero planear un viaje a Nueva York», «ayúdame con el viaje a NY», «planeemos las vacaciones».

## Pruebas
- Nuevas:
  - `tests/asistente-aprendizaje.test.mjs`: ejemplos, «¿Quisiste decir…?», deshacer, opinión y panel.
  - `tests/asistente-guiada.test.mjs`: flujo completo, cambiar, cancelar, «no sé», 30 min, orden de equipo en medio y costos coherentes.
  - `tests/clima.test.mjs` con `fetch` falso.
- `npm test` completo y `node scripts/evaluar-asistente.mjs` en 60/60 + 8/8, con frases nuevas del viaje.
- Bitácora de la corrida y borrar la reserva.
