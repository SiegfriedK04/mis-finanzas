# Tarea para Codex · Respaldos automáticos de la base

Trabajas en `C:\Projects\Casita Hub` (app privada de Gabriel y Stephany: Node 24, SQLite con `node:sqlite`, Svelte 5). Responde a Gabriel en español.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`. Tu reserva ya está anotada: **solo puedes crear o editar** `server/backups.mjs`, `tests/backups.test.mjs`, `scripts/restaurar.mjs` y, en `server/index.mjs`, **solo** las líneas para crear y programar los respaldos (no cambies nada más ahí). En `package.json` solo puedes **agregar** el script `"restaurar"`.
2. Otra corrida de Codex trabaja en paralelo en las pruebas visuales (`tools/capturas*.mjs`), y Claude en `server/ai-providers.mjs`, `server/ai-router.mjs`, `server/api.mjs` y `web/**`. No toques esos archivos.
3. No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. **No leas `.env`, `.secrets` ni `data/`**: las pruebas usan bases en carpetas temporales.
4. Ningún proceso hijo abre ventanas (`windowsHide: true`).

## Qué construir: `server/backups.mjs`

```js
export function createBackups({ dbFile, dir, keep = 14, now = Date.now, log = console })
// → { run(), list(), status(), start() }
```

- `run()` copia la base **en caliente y de forma consistente**, con `backup()` de `node:sqlite` (o `VACUUM INTO` si no está). Nunca copies el archivo a mano mientras la app escribe: la base usa WAL.
  - Nombre: `casita-AAAA-MM-DD-HHmm.db`, en hora de Panamá.
  - Primero escribe a un archivo temporal y lo renombra al terminar, para que nunca quede un respaldo a medias con nombre válido.
  - Comprueba el respaldo: ábrelo en solo lectura y corre `PRAGMA integrity_check`. Si no da `ok`, bórralo y cuenta el intento como fallido.
- Conserva los **14 más recientes** (`keep`) y borra los más viejos. Solo borra archivos con el patrón `casita-*.db` de esa carpeta, nada más.
- `start()` hace un respaldo al arrancar si el último tiene más de 24 h, y luego uno cada día a las 3:00 a. m. de Panamá. Usa temporizadores con `unref()`.
- `status()` → `{ last: { file, at, bytes } | null, count, failed: { at, error } | null, dir }`, sin datos de la base. Guarda el último fallo en memoria y en un `estado.json` dentro de la carpeta de respaldos.
- **Carpeta:** `BACKUP_DIR` si existe (Gabriel puede apuntarla a OneDrive o a otro disco); si no, `data/respaldos`. Créala si falta.
- Avisa en el log (`casita-hub.log`) con una línea corta por respaldo: archivo y tamaño, sin contenido.

## `scripts/restaurar.mjs` y `npm run restaurar`

- Sin argumentos, lista los respaldos con fecha y tamaño.
- `npm run restaurar -- <archivo>` restaura **solo si la app está apagada** (comprueba que nada escuche en el puerto 4300 o en `PORT`). Antes de reemplazar, guarda una copia de la base actual como `casita-antes-de-restaurar-<fecha>.db` y pide escribir `RESTAURAR` para confirmar.
- Nunca borra respaldos.

## Pruebas: `tests/backups.test.mjs`

Base temporal con datos falsos. Como mínimo:
1. El respaldo se puede abrir y tiene los mismos datos, aunque se escriba en la base mientras se copia.
2. Se conservan exactamente 14 y no se toca ningún otro archivo de la carpeta.
3. Un respaldo corrupto (simulado) se descarta y queda en `status().failed`.
4. El horario: con `now` falso, el siguiente respaldo cae a las 3:00 a. m. de Panamá, y al arrancar se respalda si el último tiene más de 24 h.
5. `restaurar` se niega si el puerto está ocupado (simúlalo).

## Al terminar

1. `npm test`: todas deben pasar (hoy son 327 más las tuyas).
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste y qué probaste. Propón la ruta HTTP de estado (por ejemplo `GET /api/backups/status`, solo administrador) para que Claude la muestre en Ajustes. Otra corrida puede estar escribiendo en el tablero: vuelve a leerlo justo antes de editarlo.
3. No reinicies la app: lo hará Claude.
