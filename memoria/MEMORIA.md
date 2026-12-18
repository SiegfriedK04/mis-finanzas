# Memoria de Casita Hub

Una nota por hecho. Antes de crear una, busca si ya existe y actualízala. Nunca guardes secretos ni montos reales.

## Personas


## Decisiones

- [La app se usa solo en español por ahora](solo-espanol.md) — Decidido el 2026-12-12: no hay selector de idioma
- [Respaldar la base con la app cerrada antes de tocar datos](respaldo-antes-de-tocar-la-base.md) — Antes de un cambio de esquema o de datos: cerrar la app, copiar `data/finanzas
- [Los secretos viven en .secrets, fuera de git, y nunca se muestran](secretos-en-dot-secrets.md) — `
- [Los modelos rápidos externos nunca reciben datos de la casa](ruta-rapida-sin-datos.md) — El enrutador (`server/ai-router
- [Home Assistant está retirado](home-assistant-retirado.md) — Se quitó `server/home-assistant

## Proyectos

- [Descargas seguras en qBittorrent](descargas-seguras.md) — Exclusiones compartidas con el guardián y verificación local sin reinstalar.

- [El asistente responde con su motor propio](asistente-ollama-qwen3.md) — Lo cotidiano lo responde `server/asistente/` sin modelo; qwen3.5:9b es solo el respaldo verificado y, en modo juego, Claude con totales.
- [La TV usa un launcher propio en tv-launcher/](tv-launcher-propio.md) — `tv-launcher/` es una app webOS con inicio automático, apps y fondos configurables y repos


## Referencias

- [Codex se lanza con la CLI que trae su app de Windows](codex-cli-de-la-app.md) — La CLI de Codex no está en el PATH
- [Cómo se mide lo que queda de cada suscripción](uso-de-limites-de-ia.md) — Claude Pro y ChatGPT Plus tienen una ventana de 5 h y un límite semanal
- [Cómo reiniciar la app sin duplicar instancias](reinicio-de-la-app.md) — La app es una ventana minimizada `cmd /k npm start` ("Mis Finanzas")
