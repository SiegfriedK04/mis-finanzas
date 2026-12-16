# Brief · Codex · botón «Optimizar memoria» (servidor)

Lee `docs/agentes/REGLAS.md` y la sección «Optimizar» de `planes/corridas/2026-12-15-vocabulario/REGLAS.md`. Solo `server/sistema.mjs`, `server/api.mjs`, `server/voz.mjs`, `server/voz-procesos.mjs`, `server/notify.mjs` (si hace falta), un módulo nuevo `server/optimizar.mjs` y `tests/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Por qué
La PC queda seguido con unos 4 GB libres. Hoy tres trabajos se detuvieron por falta de memoria, y el primer dictado tras un reinicio tardó 14 s porque Windows había sacado de la caché el modelo de Whisper. Gabriel pidió un botón «Optimizar».

## Casillas
- [ ] **`GET /api/sistema/memoria`**, solo para el administrador (si no, 403). Devuelve:

  ```
  { total, libre,
    casita: [{ id:'servidor'|'whisper'|'dalia', nombre, mb }],
    apps:   [{ id, nombre, mb, procesos, cerrable:true, nota }],
    otros:  [{ nombre, mb }] }
  ```

  - **`apps`:** solo los grupos de la lista permitida (abajo) que estén abiertos, sumando la memoria de todos sus procesos.
  - **`otros`:** los 6 programas que más memoria usan y no están en la lista. Solo informativos: no tienen id ni se pueden cerrar.
  - **Medición:** con `tasklist /FO CSV /NH` (o CIM, sin abrir ventanas), agrupando por ejecutable y por la ruta del paquete. La respuesta se guarda en caché unos 5 s.
- [ ] **Lista permitida**, fija en el código. El cliente **nunca** manda un PID ni una ruta, solo estos ids:

  | id | Qué cierra | Nota |
  | --- | --- | --- |
  | `epic` | `EpicGamesLauncher.exe`, `EpicWebHelper.exe`, `EOSOverlayRenderer-Win64-Shipping.exe` | — |
  | `spotify-overlay` | `SpotifyXboxGamebarWebView.exe` | No cierra Spotify |
  | `codex-app` | `ChatGPT.exe` y `codex.exe` dentro de `\WindowsApps\OpenAI.Codex_` | «Detiene también los trabajos de Codex en curso» |
  | `xbox-gamebar` | `GameBar.exe`, `GameBarFTServer.exe` | — |
  | `widgets` | `Widgets.exe`, `WidgetService.exe` | — |
  | `phone-link` | `PhoneExperienceHost.exe` | «Enlace móvil» |

  - Nunca procesos del sistema, ni el propio Casita, ni Tailscale, ni el navegador.
  - `codex-app` **no** se ofrece si hay un `codex exec` corriendo, es decir, un `codex.exe` cuyo proceso padre no es `ChatGPT.exe`. Su `nota` lo explica y `cerrable` queda en `false`.
- [ ] **`POST /api/sistema/optimizar`**, solo para el administrador. Recibe `{ apps:[ids], voz:boolean }`.
  - Los ids desconocidos dan 400.
  - Cierra con `taskkill /T /F`, solo los PID que en ese momento coinciden con la lista permitida.
  - Con `voz:true`, apaga whisper-server y Dalia (`motores.liberar()` y el cierre de Dalia). Se vuelven a abrir solos cuando hacen falta.
  - Devuelve `{ libreAntes, libreDespues, cerradas:[ids], errores:[{id,motivo}] }`.
  - El registro anota una línea: `Sistema · optimizar · <ids> · +<MB> MB`.
- [ ] **Aviso automático.** Cada 5 minutos se lee `os.freemem()`; es una medición local, no tráfico de red. Si queda menos de 1,5 GB libre durante 2 lecturas seguidas, se manda **un** aviso al administrador como máximo cada 3 horas: «La PC tiene poca memoria libre (X GB). Abre Estado › Servidor › Optimizar.», con el enlace `#estado`. Usa el sistema de avisos que ya existe.
- [ ] **Pruebas** con `tasklist` y `taskkill` falsos:
  - un proceso fuera de la lista nunca se cierra;
  - `codex-app` no se cierra mientras hay un `codex exec`;
  - un no administrador recibe 403;
  - un id desconocido da 400;
  - el aviso no se repite antes de 3 horas.

## Verificación
Corre `npm test` y `npm run wiki:lint`. Marca `items-codex-optimizar.md`, anota en la bitácora y borra solo tu reserva. No reinicies la app, no uses el puerto 4300, no cierres programas de verdad (solo los falsos de las pruebas) y no toques `web/`.
