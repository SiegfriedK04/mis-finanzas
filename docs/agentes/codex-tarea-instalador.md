# Tarea para Codex · Instalador automático de Entretenimiento

Trabajas en `C:\Projects\Casita Hub` (app privada de Gabriel y Stephany: Node 24, Windows 11). Responde a Gabriel en español.

Gabriel no quiere instalar y conectar a mano, uno por uno, los servicios de la fase 0 de `planes/entretenimiento-y-mejoras.md`. Haz un comando que lo haga solo: **`npm run entretenimiento`**. Él lo correrá y aceptará las ventanas de permisos de Windows. Claude lo revisará antes.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md`, la fase 0 de `planes/entretenimiento-y-mejoras.md`, `server/media-services.mjs` (qué variables espera la app) y `scripts/agregar-secreto.ps1` (cómo se guardan los secretos).
2. Tu reserva ya está anotada: **solo** puedes crear o editar `scripts/entretenimiento/**`, `tests/instalador-entretenimiento.test.mjs` y, en `package.json`, **agregar** el script `"entretenimiento"`. Otra corrida de Codex trabaja en `server/api.mjs` y `web/pages/Ajustes.svelte`, y Claude en dispositivos. No toques nada más.
3. **No instales nada de verdad ni cambies la PC**: tu sandbox no lo permite y no debe. Todo se prueba con simulaciones (winget, archivos de configuración y APIs falsas en carpetas temporales).
4. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. Ningún proceso hijo abre ventanas (`windowsHide: true`), salvo winget cuando Windows pida permisos.

## Qué debe hacer `npm run entretenimiento`

Archivo principal: `scripts/entretenimiento/instalar.mjs`, con módulos pequeños por servicio en la misma carpeta.

1. **Preguntar una sola vez** (con valores sugeridos): la carpeta de Series, la de Películas, la de Descargas y la de Cuarentena. Antes, sugiere el disco con más espacio libre. Crea las carpetas.
2. **Instalar lo que falte** con `winget install --id <id> -e --accept-package-agreements --accept-source-agreements`:
   - Jellyfin, Sonarr, Radarr, Prowlarr, Bazarr y qBittorrent (este último ya está instalado: detéctalo y sáltalo).
   - Antes de instalar, confirma cada id con `winget show --id`. Si un paquete no existe en winget (puede pasar con Bazarr), explica el paso manual exacto y sigue con los demás.
   - Detecta lo ya instalado (winget list, servicio de Windows o puerto respondiendo) y no lo reinstales.
3. **Esperar a que cada servicio responda** en su puerto local:
   - Jellyfin 8096, Sonarr 8989, Radarr 7878, Prowlarr 9696, Bazarr 6767, qBittorrent WebUI 8080.
   - Espera hasta 2 minutos por servicio y muestra el avance.
4. **Leer las claves sin mostrarlas** y guardarlas en `.secrets`, en formato `NOMBRE=valor`, con los mismos nombres que usa `server/media-services.mjs`:
   - Sonarr, Radarr y Prowlarr: `ApiKey` de su `config.xml` en `%ProgramData%\<Servicio>`.
   - Bazarr: su `config.yaml`.
   - Escribe `.secrets` de forma atómica (temporal y luego renombrar), conserva las demás líneas y reemplaza solo las claves de este instalador. **Nunca imprimas un valor**: en pantalla solo "guardada ✓".
   - Si una clave no se puede leer, dilo y continúa.
5. **qBittorrent:**
   - Si está abierto, pide cerrarlo y espera.
   - En `%APPDATA%\qBittorrent\qBittorrent.ini`, guardando antes una copia `.bak`:
     - Activa la WebUI solo en `127.0.0.1:8080`, con un usuario y una contraseña aleatoria fuerte. Guárdalos en `.secrets` con los nombres que espera la app.
     - Pon la carpeta de descargas.
     - Agrega a la lista de exclusión los tipos peligrosos del plan (`*.exe; *.scr; *.bat; *.cmd; *.ps1; *.vbs; *.js; *.msi; *.lnk; *.zip; *.rar; *.7z`…).
   - Ábrelo de nuevo.
6. **Conectar los servicios por sus APIs** (v3 en Sonarr y Radarr, v1 en Prowlarr):
   - Sonarr y Radarr:
     - Carpeta raíz (Series o Películas).
     - qBittorrent como cliente de descargas, con su propia categoría (`series` / `peliculas`).
     - Elige el perfil de calidad "HD-1080p" si existe, o el primero si no, y guarda su id en `SONARR_QUALITY_PROFILE` / `RADARR_QUALITY_PROFILE`.
     - Guarda `SONARR_ROOT_FOLDER` / `RADARR_ROOT_FOLDER`.
     - En ambos, la dirección es solo `127.0.0.1`.
   - Prowlarr: agrega Sonarr y Radarr como aplicaciones (sincronización completa). **No agregues indexadores**: eso lo elige Gabriel a mano; al final dile dónde se hace.
   - Bazarr: conecta Sonarr y Radarr y crea un perfil de idioma "Español", con inglés de respaldo.
   - Jellyfin: no tiene clave hasta terminar su asistente inicial. Si sigue sin configurar, abre `http://127.0.0.1:8096` en el navegador, explica los 3 pasos y sigue. En otra corrida, si ya está listo, pide crear una clave de API en el panel y guárdala con entrada oculta.
   - Guarda también `MEDIA_DOWNLOADS`, `MEDIA_LIBRARY` y `MEDIA_QUARANTINE`, más las URL de cada servicio (`http://127.0.0.1:<puerto>`).
7. **Cada paso se puede repetir:** se corre otra vez y solo hace lo que falta. Opciones:
   - `--revisar`: solo muestra el estado, sin cambiar nada.
   - `--solo=<servicio>`.
   - `--simular`: muestra lo que haría, sin hacerlo.
8. **Resumen final:** una tabla con instalado, responde, clave guardada y conectado por servicio, y "Lo que te falta a ti" (indexadores en Prowlarr, asistente de Jellyfin). Recuerda reiniciar Casita: Claude lo hará.

Mensajes claros y en español, sin jerga. Si algo falla, di qué pasó y cómo seguir; nunca muestres claves ni rastros de errores con datos.

## Pruebas: `tests/instalador-entretenimiento.test.mjs`

Con winget, sistema de archivos y servidores HTTP falsos:
1. Detecta qBittorrent ya instalado y no lo reinstala.
2. Lee la clave de un `config.xml` falso, la escribe en un `.secrets` temporal conservando otras líneas y no la imprime nunca. Revisa toda la salida capturada.
3. Edita el `.ini` de qBittorrent con copia `.bak`, la WebUI en 127.0.0.1 y la lista de exclusión.
4. Llama a la API de Sonarr con la carpeta raíz, el cliente qBittorrent y el perfil correctos, y no repite lo que ya existe.
5. `--simular` no escribe nada.
6. Rechaza URL que no sean de esta PC.

## Al terminar

1. `npm test` y `npm run wiki:lint`: todo pasa.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Incluye los ids de winget que confirmaste y los que no pudiste confirmar sin red. Vuelve a leer el tablero justo antes de editarlo: otra corrida escribe ahí.
