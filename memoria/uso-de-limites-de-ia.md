---
name: uso-de-limites-de-ia
description: Cómo se mide lo que queda de cada suscripción
type: referencia
actualizado: 2026-12-12
---

Claude Pro y ChatGPT Plus tienen una ventana de 5 h y un límite semanal. Codex: `rate_limits` en sus sesiones locales. Claude Code: el JSON de la barra de estado trae `rate_limits.five_hour` y `seven_day`, con `used_percentage` y `resets_at`; solo existe mientras hay una sesión abierta que ya hizo una llamada. El tab Equipo AI guarda instantáneas y registra los reinicios.

Relacionado: [[codex-cli-de-la-app]], [[asistente-ollama-qwen3]].
