# Tarea para Codex · Pagos fijos con cobro automático (suscripciones)

Trabajas en `C:\Projects\Casita Hub`. Responde y escribe todo en español. Firma en el tablero como `Codex · cobro automático`.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`. Reserva en la tabla: **solo puedes editar `server/db.mjs` (solo lo de pagos fijos `recurring` y su migración), `server/index.mjs` (solo para programar el cobro), `web/pages/Pagos.svelte`, y crear `tests/recurring-auto.test.mjs`**. Si necesitas que `api.mjs` pase un campo nuevo, no lo edites: déjalo anotado en la Bitácora para Claude. Otras instancias trabajan en paralelo en otros archivos.
2. Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas ni muestres `.env`, `.secrets` ni nada de `data/`. **No ejecutes nada contra la base real**: pruebas con `openStore(':memory:')`.
3. La interfaz es solo en español, estética de la app (mira cómo están hechos los demás controles de `Pagos.svelte`), y debe verse bien a 440 px.

## Contexto

Muchas suscripciones (Netflix, iCloud, Spotify, Claude, ChatGPT…) se cobran solas a la tarjeta. Hoy hay que marcarlas "Pagado" a mano. Queremos que un pago fijo marcado como **"Se cobra solo"** se registre automáticamente como gasto confirmado en su fecha, y avance a la siguiente.

## Qué construir

- **Base**: columna `auto INTEGER NOT NULL DEFAULT 0` en `recurring` con migración segura (mira cómo se agregan columnas existentes en `db.mjs`). `saveRecurring` acepta y devuelve `auto`.
- **`store.chargeDueAutomatically(day = hoy en Panamá)`**: para cada pago fijo activo con `auto = 1`, monto > 0 y `next_due <= day`, registra el gasto **confirmado** del mismo modo que el botón "Pagado" (reutiliza la lógica existente, p. ej. `markRecurringPaid`/el flujo de pago, sin duplicarla), con `source: 'recurring'`, `method` existente o `"Cobro automático"`, `note: 'Cobro automático'` y `source_key` = `auto:<id>:<fecha de vencimiento>` para que nunca se repita. Si se pasaron varios ciclos (la PC estuvo apagada), registra cada vencimiento atrasado, como máximo 12. Respeta pausas/archivados. Todo en una transacción. Devuelve `{ day, count, total, items: [{ id, name, amount, date }] }`.
- **Programación** (`server/index.mjs`): ejecutar al arrancar y luego cada hora (`setInterval(...).unref()`), registrando en consola solo un resumen sin datos personales (p. ej. "Cobro automático: 2 pagos"). Que un error no tumbe el servidor.
- **Interfaz** (`web/pages/Pagos.svelte`): interruptor "Se cobra solo" en el formulario del pago fijo, con una ayuda corta ("Se registra como gasto en su fecha, sin tocar nada"), y una etiqueta discreta "Automático" en la lista. Si el campo no llega al servidor porque `api.mjs` lo filtra, anótalo para Claude.

## Pruebas: `tests/recurring-auto.test.mjs`

Como mínimo: se cobra en la fecha y avanza `next_due`; no se cobra antes; correrlo dos veces el mismo día no duplica; con 3 meses atrasados crea 3 gastos con sus fechas; los que no son `auto`, en pausa o sin monto no se tocan; el gasto cuenta en el resumen del mes; frecuencia semanal y anual.

## Al terminar

1. `npm test` completo en verde y `npm run build` sin errores.
2. Entrada en la Bitácora (qué hiciste, qué probaste, qué falta) y borra tu fila de Reservas. **No reinicies la app**: lo hará Claude.
