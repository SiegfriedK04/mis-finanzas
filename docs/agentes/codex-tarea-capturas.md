# Tarea para Codex · Pruebas visuales automáticas en tamaño iPhone

Trabajas en `C:\Projects\Casita Hub` (app privada de Gabriel y Stephany: Node 24, SQLite con `node:sqlite`, Svelte 5, Vite). Responde a Gabriel en español.

Gabriel usa la app sobre todo en el iPhone y le molesta todo lo que se corta: botones que se salen del borde, títulos encimados, texto truncado. Hoy Claude lo revisa a mano con capturas a 390 px. Tu tarea es convertir eso en un comando que lo detecte solo.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`. Tu reserva ya está anotada: **solo puedes crear o editar** `tools/capturas.mjs`, `tools/capturas-datos.mjs` y `tests/capturas.test.mjs`. En `package.json` solo puedes **agregar** el script `"capturas"` y la dependencia de desarrollo `playwright-core`. En `.gitignore` solo puedes **agregar** la carpeta de salida.
2. Otra corrida de Codex trabaja en paralelo en los respaldos (`server/backups.mjs`, `server/index.mjs`), y Claude en `server/ai-providers.mjs`, `server/ai-router.mjs`, `server/api.mjs` y `web/**`. No toques esos archivos. Si encuentras un fallo visual, **no lo arregles**: anótalo en la Bitácora para Claude.
3. No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. **No leas `.env`, `.secrets` ni `data/`.**
4. Ningún proceso hijo abre ventanas (`windowsHide: true`).

## Qué construir: `npm run capturas`

1. **Una copia aparte de la app.** Arranca `server/index.mjs` en un puerto libre (por defecto 4310) con `DATA_DIR` en una carpeta temporal nueva y un `APP_SECRET` de prueba. Nunca usa la base real ni el puerto 4300. Al terminar la detiene y borra la carpeta.
2. **Datos inventados** (`tools/capturas-datos.mjs`): crea la cuenta local por la API (`/api/auth/setup`) y llena la app con datos verosímiles, solo por la API. Por ejemplo: 15 gastos con nombres largos de comercios, 6 pagos fijos (facturas y suscripciones), ingresos, 2 listas de compra, 2 proyectos, eventos y tareas en la agenda, y una conversación del asistente con viñetas y resumen. Los nombres deben ser inventados: nada de datos reales de Gabriel ni de Stephany.
3. **Navegador:** `playwright-core` con el Chrome instalado (`C:/Program Files/Google/Chrome/Application/chrome.exe`, o `CHROME_PATH`). Viewport de iPhone: 390×844, `deviceScaleFactor` 2, `isMobile`, `hasTouch`. Pasa por **tema claro y oscuro**.
4. **Recorrido:** todas las páginas de `web/lib/secciones.js`, incluidas las pestañas internas que cambian el diseño. Por ejemplo: Gastos (Resumen, Movimientos, Pagos fijos, Por revisar; vista Rápida y Detallada), Ajustes, Entretenimiento (cada `?vista=`), el chat flotante abierto y la página del Asistente con la conversación.
5. **Chequeos automáticos en cada pantalla:**
   - Ningún elemento visible se sale del ancho de la pantalla. Ignora el menú lateral cerrado (`.rail`) y los contenedores con scroll horizontal a propósito.
   - Texto cortado: botones, pestañas, chips, títulos y etiquetas con `scrollWidth > clientWidth + 1` o con elipsis activa.
   - Elementos encimados: título y texto de una misma cabecera que se cruzan (comprueba los rectángulos de los hijos de `header` y `.row`).
   - Botones tocables de menos de 40 px de alto.
   - La caja de texto del asistente muestra todo su texto (`scrollHeight <= clientHeight + 2`) después de escribir una pregunta larga.
6. **Salida:**
   - Capturas en `capturas/<fecha-hora>/<tema>/<página>.png` (carpeta ignorada por git).
   - Un `informe.md` con cada problema: página, tema, selector, texto y medida.
   - Código de salida 1 si hay problemas y 0 si no hay.
   - Con `--base <carpeta>`, compara contra una corrida anterior y lista las pantallas que cambiaron (por tamaño o hash del PNG; no hace falta comparar píxel a píxel).

## Pruebas: `tests/capturas.test.mjs`

Prueba las **funciones de chequeo** con HTML de ejemplo, sin abrir Chrome: desborde, texto cortado, encimado y botón pequeño, más un caso limpio sin falsos positivos. `npm test` no debe necesitar Chrome.

## Al terminar

1. Corre `npm run capturas` una vez de verdad y deja en la Bitácora el resumen del informe: cuántos problemas y en qué páginas, para que Claude los arregle.
2. `npm test`: todas deben pasar.
3. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste. Otra corrida puede estar escribiendo en el tablero: vuelve a leerlo justo antes de editarlo.
