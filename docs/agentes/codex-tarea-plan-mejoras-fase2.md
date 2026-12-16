# Tarea para Codex · Plan de mejoras, fase 2: dinero y servidor

Trabajas en `C:\Projects\Casita Hub`. Responde en español. Lee primero `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`.

El plan completo está en `docs/agentes/plan-mejoras-2026-12.md` (en inglés). Revisó una versión anterior del código (`ce4baa9`), así que **antes de cada punto comprueba si el problema sigue existiendo en el código actual**. Si ya está resuelto, anótalo en la Bitácora y pasa al siguiente. Los números de línea ya no coinciden: busca por nombre de función.

Haz los puntos **en este orden, uno a la vez**. Para cada uno:
1. Escribe primero la prueba que pide su «Done when».
2. Haz el arreglo.
3. Corre `npm test`.
4. Anota una línea en la Bitácora: `2026-12-14 · Codex · Fase 2 · <ID> · <qué cambió o «ya estaba resuelto»>`.

Si se acaba la cuota, lo hecho queda anotado.

1. **BUG-1**: fechas mensuales y anuales que se quedan en el 28. Usa un helper de fechas compartido y un día ancla. Reemplaza los demás helpers de fecha solo si es trivial; el resto de MAINT-1 queda fuera.
2. **BUG-3**: editar la fecha de inicio de un ingreso duplica lo recibido. Incluye el índice único de `income_entry(source_id, date)` de BUG-8.
3. **BUG-4**: archivar una categoría saca su gasto del total del mes.
4. **BUG-2**: el mismo cobro se cuenta dos veces, una por el pago fijo y otra por el recibo de correo. Une el recibo al gasto existente en vez de crear otro.
5. **SEC-5**: el proceso de Codex que lee recibos hereda todos los secretos. Usa `sessionEnv()` y `shell: false`.
6. **BUG-13**: rutas que pueden tumbar el servidor (promesas sin `.catch`, ImapFlow sin escuchar `'error'`, `unhandledRejection`).
7. **BUG-18**: activar la copia externa hace el respaldo dos veces.
8. **BUG-17**: una fecha inválida se convierte en hoy en silencio. Debe responder 400.

**No hagas** SEC-3, SEC-4, SEC-7, BUG-5 ni BUG-10: necesitan una decisión de Gabriel.

## Cambios en la base de datos (muy importante)
- Las migraciones deben ser **seguras con los datos reales**: `ALTER TABLE … ADD COLUMN` con valor por defecto, rellenadas desde los datos que ya existen. Nunca `DROP` ni borrado masivo.
- **Índice único (BUG-3):** antes de crearlo, comprueba si hay duplicados de `(source_id, date)`. Si los hay, **no crees el índice ni borres nada**: registra un aviso con `console.warn` y sigue. Pruébalo con una base en memoria que ya tenga duplicados.
- No leas ni toques `data/`. Las pruebas usan bases en memoria.
- **No reinicies la app.** Lo hace Claude, con el respaldo previo que hace el botón «Reiniciar Casita».

## Reserva (solo estos archivos)
- `server/db.mjs`, `server/reminders.mjs`, `server/codex.mjs`, `server/gmail.mjs`, `server/briefing.mjs`, `server/media-gate.mjs`, `server/index.mjs` (solo el `unhandledRejection` y los `.catch`).
- Un módulo nuevo de fechas, si hace falta, por ejemplo `server/fechas.mjs`.
- `server/api.mjs`: **solo** `syncGmail`, la ruta de la copia externa de respaldos (BUG-18) y la validación de fechas de las rutas de gastos, ingresos y aportes (BUG-17).
- `tests/**`: pruebas nuevas o las que cambien por estos arreglos.

Claude y un agente suyo editan al mismo tiempo `web/**`, `server/household.mjs` y el inicio de `handle()` en `api.mjs`, donde está la comprobación de Origin y Host. **No los toques.**

## Reglas
- No hagas commit, push, `git reset`, `git checkout --` ni `git stash`.
- No leas `.env`, `.secrets` ni `data/`.
- Todo el texto que vea el usuario va en español.
- Al terminar todo, corre `npm test` y `npm run wiki:lint`. Después borra tu fila de Reservas del tablero.
