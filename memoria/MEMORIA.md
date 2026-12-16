# Memoria de Casita Hub

Una nota por hecho. Antes de crear una, busca si ya existe y actualízala. Nunca guardes secretos ni montos reales.

## Personas

- [Quiénes usan Casita Hub y cómo](usuarios-de-la-casa.md) — Gabriel y Stephany, en Panamá

## Decisiones

- [La app se usa solo en español por ahora](solo-espanol.md) — Decidido el 2026-12-12: no hay selector de idioma
- [Las finanzas son compartidas entre los dos perfiles](finanzas-compartidas.md) — Gastos, ingresos, presupuesto y pagos fijos se ven y se editan desde ambos perfiles, en dó
- [Lo marcado Solo para mí y el historial del asistente son de cada perfil](privacidad-por-perfil.md) — Las tareas y eventos con `private_for` solo los ve su dueño: el filtro lo aplica la base c
- [Acceso privado por Tailscale Serve, sin puertos abiertos](acceso-tailscale.md) — La app escucha solo en `127
- [La cuenta de la casa es solo para integraciones](cuenta-de-la-casa.md) — La cuenta de correo de la casa (`HOME_EMAIL`) no entra a la app como perfil: se reserva pa
- [Respaldar la base con la app cerrada antes de tocar datos](respaldo-antes-de-tocar-la-base.md) — Antes de un cambio de esquema o de datos: cerrar la app, copiar `data/finanzas
- [Los secretos viven en .secrets, fuera de git, y nunca se muestran](secretos-en-dot-secrets.md) — `
- [Los modelos rápidos externos nunca reciben datos de la casa](ruta-rapida-sin-datos.md) — El enrutador (`server/ai-router
- [Home Assistant está retirado](home-assistant-retirado.md) — Se quitó `server/home-assistant
- [Importación bancaria: CSV o Excel iniciado por el usuario, o API oficial](importacion-bancaria.md) — Banco General dejó de enviar ciertos avisos por correo, así que Gmail por IMAP no basta

## Proyectos

- [Descargas seguras en qBittorrent](descargas-seguras.md) — Exclusiones compartidas con el guardián y verificación local sin reinstalar.

- [El asistente responde con su motor propio](asistente-ollama-qwen3.md) — Lo cotidiano lo responde `server/asistente/` sin modelo; qwen3.5:9b es solo el respaldo verificado y, en modo juego, Claude con totales.
- [La TV usa un launcher propio en tv-launcher/](tv-launcher-propio.md) — `tv-launcher/` es una app webOS con inicio automático, apps y fondos configurables y repos
- [La red usa AdGuard DNS privado en el router](adguard-dns-en-router.md) — El DNS privado de AdGuard está configurado en el router Tigo ARRIS, con filtros, cuota y r

- [La laptop tiene 16 GB soldados y qué se apagó para liberar RAM](memoria-ram-de-la-laptop.md) — Fuga de OCControl (AWCC), optimización del 14-dic y cómo deshacerla

## Referencias

- [Codex se lanza con la CLI que trae su app de Windows](codex-cli-de-la-app.md) — La CLI de Codex no está en el PATH
- [Cómo se mide lo que queda de cada suscripción](uso-de-limites-de-ia.md) — Claude Pro y ChatGPT Plus tienen una ventana de 5 h y un límite semanal
- [Cómo reiniciar la app sin duplicar instancias](reinicio-de-la-app.md) — La app es una ventana minimizada `cmd /k npm start` ("Mis Finanzas")
