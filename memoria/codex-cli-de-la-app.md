---
name: codex-cli-de-la-app
description: Codex se lanza con la CLI que trae su app de Windows
type: referencia
actualizado: 2026-12-12
---

La CLI de Codex no está en el PATH. La trae la app de la Microsoft Store en `<InstallLocation de OpenAI.Codex>\app\resources\codex.exe`, que se obtiene con `Get-AppxPackage OpenAI.Codex`, y comparte la sesión de ChatGPT. La configuración apunta a `gpt-5.5`, que ya no se admite, así que hay que pasar `-m` con un modelo vigente (el 2026-12-12 se usó `gpt-6.3-astra`). Su uso de 5 h y semanal se lee del último `rate_limits` en `~/.codex/sessions/`, sin tocar `auth.json`.

Relacionado: [[uso-de-limites-de-ia]].
