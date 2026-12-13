# Tarea para Codex · Estado de los respaldos en Ajustes

Trabajas en `C:\Projects\Casita Hub` (Node 24, Svelte 5 con runes). Responde a Gabriel en español.

Los respaldos automáticos ya funcionan (`server/backups.mjs`, creados en `server/index.mjs`). Falta que Gabriel los vea en la app.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`. Tu reserva ya está anotada: **solo** puedes editar `server/api.mjs` (solo la ruta nueva), `server/index.mjs` (solo para pasar `backups` a `createApp`), `web/pages/Ajustes.svelte` y crear `tests/respaldos-api.test.mjs`. Otra corrida de Codex hace el instalador en `scripts/entretenimiento/**`. No toques nada más.
2. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app: lo hace Claude.

## Qué construir

1. `createApp` recibe `backups` (opcional, `null` si no hay).
2. `GET /api/backups/status`, **solo para el administrador**. Responde `backups.status()` sin la ruta completa de la carpeta: solo su nombre final, más `{ last, count, failed }`.
3. `POST /api/backups/run`, solo administrador: hace un respaldo ahora y responde el estado nuevo. Si ya hay uno en curso, espera a ese en vez de empezar otro.
4. En **Ajustes**, una sección "Respaldos", visible solo para el administrador, con el mismo estilo de las demás secciones:
   - Último respaldo en lenguaje humano ("hoy 3:00 a. m.", "ayer"…), su tamaño y cuántos se guardan (de 14).
   - Si hubo un fallo, un aviso visible con el motivo y la fecha.
   - Si el último tiene más de 26 h, un aviso "Hace más de un día que no se respalda".
   - El botón "Respaldar ahora", con estado de carga y aviso al terminar.
   - Una nota corta: "Se respaldan solos cada día a las 3:00 a. m. Para restaurar: `npm run restaurar` con la app apagada".
   - En el teléfono (390 px) nada se corta y los botones miden al menos 40 px de alto. Compruébalo con `npm run capturas`, que ya existe.
5. Agrega "Respaldos" al índice de secciones de Ajustes.

## Pruebas: `tests/respaldos-api.test.mjs`

- Un administrador ve el estado; otro perfil recibe 403.
- La respuesta no incluye la ruta completa.
- `POST /run` llama a `backups.run()` una sola vez aunque lleguen dos pedidos juntos.
- Sin `backups`, responde 503 con un mensaje claro.

Arma la app como en `tests/entretenimiento-api.test.mjs`.

## Al terminar

1. `npm test`, `npm run build` y `npm run capturas`: sin problemas nuevos en Ajustes.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Vuelve a leer el tablero justo antes de editarlo: otra corrida escribe ahí.
