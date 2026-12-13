# Tarea para Codex · Panel de seguridad y qBittorrent con usuario limitado

Trabajas en `C:\Projects\Casita Hub` (Node 24, Svelte 5, Windows 11 Home). Responde a Gabriel en español.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md`, `server/media-gate.mjs`, `server/media-guard.mjs`, `server/media-policy.mjs`, `server/media-services.mjs` (`protectDownloads`, `requireStopped`), `web/pages/Administrador.svelte` y `scripts/entretenimiento/`.
2. Tu reserva: **solo** `server/api.mjs` (una ruta nueva), `web/pages/Administrador.svelte`, `web/components/PanelSeguridad.svelte` (nuevo), `scripts/entretenimiento/usuario-limitado.ps1` (nuevo), `scripts/entretenimiento/sin-ejecucion.ps1` (nuevo), `package.json` (solo scripts nuevos), `tests/seguridad-api.test.mjs` (nuevo) y `memoria/descargas-seguras.md`. No cambies la lógica de `media-gate`, `media-guard` ni `media-policy`: Claude acaba de corregirla (los patrones `*.ext.*` se retiraron porque rechazaban películas como "Ready.Player.One").
3. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app. **No ejecutes los scripts `.ps1` de administrador**: solo escríbelos y compruébalos con el analizador de PowerShell. Ningún proceso hijo abre ventanas.

## 1. Panel de seguridad en Administrador

Ruta nueva `GET /api/media/security`, solo para el administrador. Devuelve:
- `gate.status()`: cada torrent revisado, con estado (en revisión, aprobado, importado o rechazado) y motivo; más los avisos.
- La cuarentena (`guard.quarantined()`).
- Las protecciones de qBittorrent, solo como sí o no: agrega detenidos, ejecución de programas desactivada y exclusiones activas (con cuántas).

Nunca devuelve claves ni rutas fuera de `C:\Casita`. Si un servicio falla, ese bloque dice "Sin información" y el resto se muestra igual.

`PanelSeguridad.svelte`, dentro de Administrador, debajo de los servicios:
- Una línea de resumen arriba: "Todo protegido", o el problema concreto.
- Las protecciones como lista de verificación.
- Las últimas 20 revisiones, con título, estado, motivo y fecha.
- La cuarentena.
- Un botón "Revisar ahora", que usa `POST /api/media/sweep`.
- **Alerta visible** si: algo entró a cuarentena en las últimas 24 h, Defender no respondió, una protección de qBittorrent está apagada, o hay una descarga en espera por más de 1 hora.

Estilo de la app y sin cortes a 390 px. Revísalo con `npm run capturas`.

## 2. Impedir ejecutar archivos en Descargas (`sin-ejecucion.ps1`)

Script para correr como administrador:
- Niega **ejecutar** (no leer ni escribir) a Todos (`*S-1-1-0`) en `MEDIA_DOWNLOADS`. La ruta la lee de `.secrets` dentro del script, sin mostrarla, o usa `C:\Casita\Descargas` por defecto.
- Debe heredarse a los archivos nuevos: `(OI)(IO)(X)` para archivos y `(CI)` para las subcarpetas, igual que ya se hizo en la cuarentena.
- Comprueba con `icacls` que quedó aplicado y que qBittorrent y Sonarr siguen pudiendo escribir y mover: crea un archivo de prueba, lo mueve y lo borra.
- Si se corre dos veces, no duplica nada.
- Lo corre `npm run entretenimiento:sin-ejecucion`.

## 3. qBittorrent con un usuario limitado (`usuario-limitado.ps1`)

Script para correr como administrador, por pasos y con confirmación antes de cada cambio grande:
1. Crea la cuenta local estándar `casita-descargas`. No va al grupo Administradores, va solo a Usuarios. La contraseña es larga y aleatoria y no se muestra.
2. La oculta de la pantalla de inicio de sesión (`HKLM\...\Winlogon\SpecialAccounts\UserList`).
3. Le da permiso de modificar **solo** `C:\Casita\Descargas`, y de leer la carpeta de qBittorrent en Program Files.
4. Copia la configuración y los torrents de qBittorrent de `%APPDATA%\qBittorrent` y `%LOCALAPPDATA%\qBittorrent` de Gabriel al perfil de la cuenta nueva. Antes guarda una copia con fecha y no borra los originales.
5. Crea una tarea programada `Casita - qBittorrent`:
   - Se ejecuta "al iniciar el sistema" con esa cuenta, sin ventana.
   - Usa `qbittorrent.exe` normal, sin interfaz, porque el usuario no inicia sesión.
   - Si no funciona así, explica la alternativa: `qbittorrent-nox` no existe para Windows, y NSSM no viene instalado. No instales nada sin decirlo.
6. Cierra el qBittorrent de Gabriel. Quita el acceso directo del escritorio y del menú Inicio, y pone uno llamado "qBittorrent (página)" que abre `http://127.0.0.1:8080`.
7. Comprueba que la WebUI responde en 127.0.0.1:8080, y que el proceso corre como `casita-descargas` y no como Gabriel.
8. Tiene `-Deshacer`: borra la tarea y la cuenta y restaura los accesos directos. Los archivos copiados quedan.

Explica en un comentario al inicio del script las desventajas:
- qBittorrent queda sin ventana y se maneja desde la página.
- Las descargas manuales solo pueden ir a `C:\Casita\Descargas`.
- Hay una cuenta oculta más.

Lo corre `npm run entretenimiento:usuario-limitado`.

## Pruebas

- La ruta `/api/media/security`:
  - Rechaza a quien no es administrador.
  - No expone claves.
  - Funciona si qBittorrent o el guardián fallan.
  - Las alertas salen en los casos descritos.
- Los dos `.ps1`: 0 errores con `[System.Management.Automation.Language.Parser]::ParseFile`.

## Al terminar

1. `npm test`, `npm run build` y `npm run capturas`: sin problemas nuevos.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste y qué comandos debe correr Gabriel como administrador, en orden. Vuelve a leer el tablero justo antes de editarlo.
