---
titulo: Motor propio del asistente
estado: activo
actualizado: 2026-12-14
responsable: Claude
---

# Motor propio del asistente

Casita entiende, calcula y redacta en lenguaje natural lo cotidiano, sin modelo y sin tarjeta gráfica. El modelo local (qwen3.5:9b) responde solo lo que el motor no entiende, y Claude lo hace mientras Gabriel juega.

Objetivo (14-dic): que el motor aprenda lo suficiente para **sustituir al modelo**. qwen3.5:9b se queda como respaldo hasta que el motor responda más del 95 % de lo real durante 2–3 semanas. Más adelante: un clasificador pequeño entrenado con las preguntas reales y, quizá, un modelo pequeño propio sobre una base abierta.

Decisiones de Gabriel (14-dic): trato de tú con el nombre del perfil, sin apodos. Con la tarjeta ocupada, lo abierto va a Claude solo con totales. Motor propio primero y modelo de respaldo después.

## Fase 1 · Motor propio
- [x] `server/asistente/entender.mjs`: intenciones, sinónimos, categorías reales, fechas relativas, seguimientos («¿y el mes pasado?») y preguntas abiertas que pasan al modelo.
- [x] `server/asistente/habilidades.mjs`: gastos (y preocupación), categoría, comparar, disponible, proyección, pagos, agenda, semana, compras, agregar a la lista (con confirmación), tareas, red, servidor y charla.
- [x] `server/asistente/texto.mjs`: montos, fechas, plurales y variedad (no repite la última frase).
- [x] `server/asistente/motor.mjs`: orquesta y anota lo que no entendió en `ai_desconocida` (máx. 300).
- [x] Etiqueta «Casita · al instante», botones de seguimiento y lista «Preguntas que no entendí» (solo admin) en Asistente.
- [x] Equipos en el motor (`server/asistente/hogar.mjs`): encender, apagar, temperatura («pon el aire a 22», «tengo calor»), volumen y «¿qué está encendido?», siempre con confirmación.
- [x] Consejos con cálculos propios (`server/asistente/consejos.mjs`): «¿debería ahorrar?», «¿por qué gastamos tanto en…?», «¿cómo gastar menos en…?» y «analiza mi presupuesto».
- [x] En modo Profundo el motor solo hace acciones; el análisis va a la suscripción.
- [ ] Mover al motor el entretenimiento (música y títulos), que sigue en `local()`.
- [ ] Repaso semanal de «Preguntas que no entendí» para convertirlas en intenciones.
- [ ] Clasificador pequeño entrenado con las preguntas reales (para frases que las reglas no cubren).

## Fase 2 · Resúmenes
- [x] Resumen del día y de la semana redactados por el motor (`server/asistente/resumenes.mjs`). «Analizar con IA» por módulo sigue usando el modelo.
- [ ] Resumen de la mañana con la misma redacción, respetando los textos personalizados.

## Fase 3 · Respaldo y modo juego
- [x] `server/asistente/voz.mjs`: personalidad y verificador (cifras ⊆ datos, sin apodos, sin «ya lo hice», sin etiquetas). Un reintento y luego una respuesta honesta.
- [x] Conversación libre con qwen3.5:9b (temperatura 0.3, solo totales, datos con nombres que se explican solos). Sin precarga al abrir el chat, para no ocupar la tarjeta.
- [x] `gpuOcupada()` en `server/sistema.mjs` y modo juego: descarga el modelo y manda lo abierto a Claude solo con totales. Ajuste automático / siempre / nunca en Asistente.
- [ ] Probar el modo juego en casa con un juego abierto.

## Verificación
- [x] `tests/asistente-motor.test.mjs` y `tests/asistente-respaldo.test.mjs`.
- [x] `node scripts/evaluar-asistente.mjs`: 60/60 cotidianas (con consejos y equipos), 8/8 abiertas al respaldo, 0 problemas de trato, ~1.5 ms por respuesta.
- [ ] Prueba desde el iPhone con datos reales después de «Reiniciar Casita».
