---
titulo: Bitácora · corrida 2026-12-15 investigar
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora · Casita investiga

- 2026-12-15 · Codex · investigar · Implementé las fichas de viaje y compra, validación de privacidad y fuentes, búsqueda con permiso, caché de 48 horas, límite compartido, planes privados, cálculo local, seguimiento semanal y rutas de revisión. Corregí la ubicación del SQL y la confusión entre el botón de fechas y la consulta de agenda. Pasaron 629 pruebas, incluidas las del contrato HTTP con puerto temporal y las dos CLI simuladas. Evaluación 79/79 y 9/9, sin problemas de trato. Wiki sin errores ni avisos. No se reinició la app. Pendientes de comprobar en vivo la disponibilidad de fuentes, los precios y el aviso en el teléfono. La estimación suma una alternativa por rubro con precio disponible. El ahorro se reparte en períodos de 15 días, con un mínimo de uno.

- 2026-12-15 · Claude · Corrida creada con el plan aprobado (fase 5 rediseñada: investigación en vivo). Codex y la web van en paralelo, cada uno contra el contrato.

- 2026-12-15 · Claude · web · Hoja del plan (`PlanVista.svelte` + `PlanHoja.svelte`, montada en `AsistenteFlotante`), tarjeta de la ficha y «Ver plan» en `ChatMensaje`/Casita, voz con `resumenVoz`, sondeo cada 5 s de `/api/assistant/investigacion/:id` (solo con la pestaña visible), «Mis planes» en Ajustes de Casita y «Revisar con internet». Build correcto. `npm test` falla por `server/db.mjs` (SQL sin cerrar en edición de Codex), no por `web/`. Sin probar en pantalla a 390 px.

- 2026-12-15 · Claude · web · Extras de Casita (`Asistente.svelte`, `ChatMensaje.svelte`): se quitó el deslizar para abrir Historial; «Ver completa» pasó a botón redondo con puntito si hay nota (la nota va arriba en la hoja); orbe ~23 % más grande; subtítulo de 17,5 px a 3 líneas y pregunta en una línea. Build correcto; sin probar en pantalla a 390 px.
- 2026-12-15 · Claude · Revisión: 629/629 pruebas, evaluador 79/79 + 9/9, build y wiki:lint. Privacidad revisada: con ficha la CLI recibe solo la ficha (sin `<datos>`, historial ni nombre); `revisarPrivacidad` admite solo campos conocidos, texto con letras (sin cifras, correos ni IP), bloquea nombres y apodos y palabras de finanzas; el presupuesto del plan sí sale. Pendiente: elegir el modelo de las búsquedas (hoy usa el predeterminado de cada CLI) y la primera búsqueda real.
- 2026-12-15 · Claude · Pedido de Gabriel: las búsquedas usan siempre Haiku 5.5 (Claude) y GPT-6 Luna (Codex), sin subir de modelo (`MODELO_BUSQUEDA` en `server/ai-providers.mjs`); tiempo máximo 150 s por intento y 300 s en total. Bajo el orbe ahora va texto corto (`breve()` en `web/lib/formato.js`, sin el corte desvanecido); si hay más, el botón de abajo dice «Respuesta completa». El reporte trae `resumenVoz` de dos frases y ya no muestra «Presupuesto $0».
