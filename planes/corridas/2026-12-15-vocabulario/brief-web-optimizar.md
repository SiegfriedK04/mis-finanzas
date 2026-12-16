# Brief · Claude · web, panel «Optimizar memoria»

Lee `docs/agentes/REGLAS.md` y la sección «Optimizar» de `planes/corridas/2026-12-15-vocabulario/REGLAS.md`. Solo `web/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español, Svelte 5 con runes y el estilo del archivo.

## Casillas
- [ ] **Panel en `web/pages/Servidor.svelte`.** Va dentro o justo debajo del panel «Memoria» (cerca de la línea 155), visible solo para el administrador. Tiene:
  - una barra de memoria libre del total y el texto «X GB libres de Y GB». Debajo de 1,5 GB, la barra se ve en color de advertencia;
  - **«Casita usa»**: el servidor, Whisper y Dalia, con su memoria;
  - **«Se pueden cerrar»**: una casilla por cada `apps[]` con su nombre, MB y `nota`. Si `cerrable` es falso, la casilla queda deshabilitada y se ve la nota;
  - una casilla **«Apagar la voz hasta que se use»** (`voz`);
  - **«Otros programas»**: la lista de `otros[]`, solo informativa, en texto pequeño;
  - el botón **«Optimizar»**, que manda `POST /api/sistema/optimizar` con las casillas marcadas. Antes pide confirmación con una frase: «Se cerrarán: Epic Games, … ¿Seguir?». Al terminar muestra un aviso: «Se liberaron X MB».
- [ ] **Datos.** Se cargan con `GET /api/sistema/memoria` al abrir la pantalla y con un botón de recargar. Nada de sondeo automático. Si la ruta da 404 o 403, el panel no aparece.
- [ ] **Casillas marcadas por defecto:** `spotify-overlay`, `xbox-gamebar` y `widgets`, cuando aparecen. `epic`, `codex-app` y `phone-link` empiezan sin marcar.
- [ ] **Accesibilidad:** botones de al menos 44 px y etiquetas asociadas a cada casilla.

## Verificación
Corre `npm run build` y `npm test`. Marca `items-web-optimizar.md`, anota en la bitácora y borra solo tu reserva. No reinicies la app, no uses el puerto 4300 ni toques `server/`. No lances subagentes.
