---
name: ruta-rapida-sin-datos
description: Los modelos rápidos externos nunca reciben datos de la casa
type: decision
actualizado: 2026-12-13
---

El enrutador (`server/ai-router.mjs`) decide la ruta con reglas fijas. Groq y OpenRouter (de respaldo) solo reciben la pregunta y los turnos que ya eran externos. Se bloquean montos, cifras, correos, IP, palabras de la casa, nombres de personas, categorías, pagos, proyectos y listas. Los datos de la casa van por Ollama local o por la suscripción (Claude o Codex). Cada respuesta muestra su ruta y cada llamada queda en `ai_call`, sin contenido.

Relacionado: [[privacidad-por-perfil]], [[asistente-ollama-qwen3]], [[secretos-en-dot-secrets]].
