# Tarea Codex · MCP privado, atajos y pruebas que faltan

Lee primero `AGENTS.md`, `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`. Todo en español. Sin commits, push, stash, reset ni checkout. No leas `.env`, `.secrets` ni `data/`.

Claude está rediseñando la interfaz (`web/**`): **no toques `web/`**, ni `server/api.mjs` ni `server/household.mjs`. Si necesitas cambiarlos, escribe en la bitácora qué y por qué y no lo hagas.

## Archivos que puedes cambiar
`server/mcp.mjs`, `server/mcp-tools.mjs`, `server/gmail.mjs`, `server/webos-discovery.mjs`, `tests/**`, y una entrada en `docs/agentes/TABLERO.md`.

## 1. MCP de solo lectura (`server/mcp.mjs`, `server/mcp-tools.mjs`)
Es un servidor stdio local que abre la base completa. Revisa y corrige:
- **Privacidad entre perfiles**: tareas, eventos e historial marcados como privados de un perfil (ver cómo filtra `server/db.mjs` por `owner`/`private`) no deben salir en `consultar_agenda_financiera` ni en ninguna herramienta. El MCP debe actuar como un perfil concreto (por defecto el administrador) o mostrar solo lo compartido; elige lo más simple y documéntalo en el encabezado del archivo.
- **Sin secretos ni texto crudo**: ninguna herramienta devuelve `data.raw` de recibos, correos completos, tokens, claves, cookies, hashes ni filas de `hub_access`/`settings` sensibles. Revisa `pendingReceipts` en especial.
- Límites razonables en listas (máximo de filas) para no volcar la base entera.
- Pruebas en `tests/mcp-tools.test.mjs` con base en memoria: tarea privada de la miembro no aparece; un recibo con `raw` no lo expone; los límites se respetan.

## 2. Pruebas donde hoy no hay ninguna
- `server/gmail.mjs`: con un cliente IMAP falso (inyección o mock de `imapflow`), prueba que convierte correos en recibos pendientes, ignora remitentes no permitidos si existe esa regla, y que un error de conexión no tumba el servidor ni registra la contraseña. Sin credenciales reales ni red. Si para probarlo hace falta un pequeño parámetro de inyección, agrégalo sin cambiar el comportamiento.
- `server/webos-discovery.mjs`: prueba el análisis de respuestas SSDP (respuesta válida de LG, basura, IP fuera de la red local) sin abrir sockets reales.

## 3. Atajos de Siri y Wallet
Busca en `tests/api.test.mjs` y otros si ya existen pruebas de: token revocado → 401, token de un perfil no actúa como el otro, límite por hora. Agrega solo las que falten (puedes crear `tests/atajos.test.mjs`). Si encuentras un fallo en `server/api.mjs`, **no lo corrijas**: descríbelo en la bitácora.

## Al terminar
- `npm test` completo en verde y `npm run wiki:lint` sin errores.
- Entrada en la Bitácora del tablero (fecha y hora, «Codex», qué cambiaste, qué encontraste) y quita tu reserva.
- Resumen final corto: archivos cambiados, fallos encontrados, número de pruebas.
