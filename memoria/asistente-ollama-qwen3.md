---
name: asistente-ollama-qwen3
description: El asistente responde con su motor propio; qwen3.5:9b solo es el respaldo
type: proyecto
actualizado: 2026-12-14
---

Desde el 14-dic, lo cotidiano (gastos, pagos, agenda, compras, red, servidor y resúmenes del día y de la semana) lo responde el **motor propio** (`server/asistente/`): sin modelo, en ~1 ms y con cifras exactas. Las acciones siempre piden confirmación.

Lo que el motor no entiende va a **qwen3.5:9b** en Ollama (`127.0.0.1:11434`), y su respuesta solo se muestra si pasa el verificador (`voz.mjs`): cifras de los datos, sin apodos ni «ya lo hice». Si la tarjeta gráfica está ocupada (modo juego), va a Claude solo con totales.

Objetivo de Gabriel: que el motor aprenda hasta **sustituir al modelo**. Qwen se queda como respaldo hasta que el motor responda más del 95 % de lo real durante 2–3 semanas (medido con `ai_desconocida`). Plan: `planes/asistente-motor-propio.md`.

Se comparó con gemma4:12b (no cabe en los 8 GB de la tarjeta, 10–18 s) y gemma4:e4b (inventaba datos y decía «mi amor»). Se borraron qwen3:4b, qwen2.5-coder:3b y las dos gemma: solo queda qwen3.5:9b.

Desde el 14-dic el motor también **maneja la app desde el chat** (plan `planes/asistente-acciones-y-planes.md`): lo seguro (equipos, música, crear eventos y recordatorios) se hace directo con «Deshacer»; corregir o quitar gastos y mover o quitar eventos se confirma con botón. Gabriel no quiere aún borrar equipos ni tocar la red desde el chat.

Relacionado: [[ruta-rapida-sin-datos]], [[uso-de-limites-de-ia]].
