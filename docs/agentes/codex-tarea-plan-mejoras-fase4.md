# Tarea para Codex · Plan de mejoras, fase 4: bugs y seguridad del servidor

Trabajas en `C:\Projects\Casita Hub`. Responde en español. Lee primero `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`.

El plan está en `docs/agentes/plan-mejoras-2026-12.md`. Revisó una versión anterior del código, así que **antes de cada punto comprueba si sigue pasando**. Si ya está resuelto, anótalo y sigue. Busca por nombre de función, no por número de línea.

Haz un punto a la vez y en este orden. Para cada uno:
1. Escribe primero la prueba.
2. Haz el arreglo.
3. Corre `npm test`.
4. Anota una línea en la Bitácora: `2026-12-14 · Codex · Fase 4 · <ID> · <qué cambió o «ya estaba resuelto»>`.

Ya existen `server/fechas.mjs` (día ancla, `sumarMeses`) y `tests/fase2.test.mjs`, que hiciste tú en la fase 2. Reutilízalos.

1. **BUG-6**: borrar un gasto de un pago fijo no deshace el pago. Hay que devolver `next_due` y `last_paid`, usando el día ancla.
2. **BUG-7**: archivar una persona o una categoría deja sus pagos fijos en la previsión, pero sin cobrarse.
3. **BUG-8**: incluye `busy_timeout`, el modo de solo lectura para `mcp.mjs` (sin migraciones) y sacar `syncDueIncomes` de las rutas GET para llevarlo a la tarea periódica. El índice único ya existe.
4. **BUG-9**: se pierden recibos de Gmail después de más de 7 días apagado o con más de 80 de golpe.
5. **BUG-12**: la exportación CSV se corta en 1000 filas. Solo el servidor; la etiqueta del botón la cambia Claude.
6. **BUG-15**: un solo `panamaToday()` para calcular «hoy» en todo el servidor.
7. **BUG-16**: un solo `round2` compartido y correcto. Por ahora **sin** pasar a centavos enteros.
8. **BUG-19**: la clave de duplicado de Apple Pay depende del minuto.
9. **BUG-20**: `importMissing` vuelve a conciliar en el servidor y no confía en la lista que manda el navegador.
10. **SEC-6**: la galería de la TV y `/api/network/private` y `/content` deben pedir el permiso que les toca.
11. **SEC-9**: los GET con efectos (`assistant/status?start=1`, `ai/team?refresh=1`, `spotify/auth`) pasan a POST. **Avísale a Claude en la Bitácora qué ruta cambió**, porque la interfaz hay que ajustarla.
12. **SEC-10**: cabeceras `Permissions-Policy` y `X-Content-Type-Options`, mensajes de error 500 genéricos con el detalle solo en el registro, y `serveStatic` con `path.relative` (rechaza `..`).
    - Lo de **CSP** déjalo en solo-reporte (`Content-Security-Policy-Report-Only`) o no lo hagas, porque podría romper la página.
    - Lo de **HSTS** no lo hagas: Tailscale Serve ya usa HTTPS.
13. **BUG-14**: frecuencia quincenal (el 15 y el último día del mes) en los ingresos, con pruebas. Solo el servidor; Claude agrega la opción en la pantalla.

**No hagas** BUG-5, BUG-10, BUG-11, SEC-3, SEC-4, SEC-7, SEC-8 ni SEC-11: esperan una decisión de Gabriel. Tampoco SEC-12: instalar o cambiar paquetes necesita su sí.

## Base de datos
- Las migraciones deben ser seguras con datos reales: `ADD COLUMN` con valor por defecto, nunca `DROP` ni borrado masivo.
- No leas ni toques `data/`.
- **No reinicies la app.**
- Si cambias la base, anótalo claramente en la Bitácora.

## Reserva (solo estos archivos)
- `server/**`, **salvo** `server/household.mjs`. En `server/api.mjs` sí puedes tocar lo que estos puntos necesiten.
- `tests/**`.

Un agente de Claude edita al mismo tiempo `web/**`. **No toques `web/`.**

## Reglas
- No hagas commit, push, `git reset`, `git checkout --` ni `git stash`.
- No leas `.env`, `.secrets` ni `data/`.
- El texto que vea el usuario va en español.
- Al terminar, corre `npm test` y `npm run wiki:lint`, y borra tu fila de Reservas del tablero.
