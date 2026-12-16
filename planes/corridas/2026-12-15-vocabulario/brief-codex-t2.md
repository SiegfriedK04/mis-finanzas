# Brief · Codex · tanda 2 (A1, A2 y A5)

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-15-vocabulario/REGLAS.md` y las secciones A1, A2 y A5 de `PLAN.md`. Solo `server/**`, `tests/**`, `scripts/**` y `conocimiento/vocabulario/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

Claude ya escribió las listas en `conocimiento/vocabulario/normalizar.json`: relleno, verbos por acción, errores de Whisper, coloquial, números y palabras de música, con sus `_reglas` de uso. Puedes corregirlas o ampliarlas, pero respeta esas reglas.

## Casillas
- [ ] **A5, primero la línea base.** `scripts/evaluar-asistente.mjs --corpus` genera variantes de las frases cotidianas actuales: combina relleno, verbos y errores de Whisper del JSON, con equipos y canciones inventados. Informa:
  - la cobertura por intención;
  - cuántas frases van al respaldo;
  - cuántas acciones se inventan.

  Anota la línea base en la bitácora **antes** de cambiar el motor.
- [ ] **A1, `server/asistente/normalizar.mjs`.** Lee el JSON al arrancar y devuelve `{ texto, cambios }`. Se aplica dentro de `entender()` y de los analizadores de música, hogar y agenda, antes de sus expresiones regulares.
  - Los verbos se canonizan solo al principio de la frase.
  - Las palabras ambiguas se desempatan por el objeto (las `_reglas` del JSON).
  - Nunca toca el texto entre comillas ni los títulos ya separados.
  - Con pruebas, que incluyan casos que **no** deben cambiar.
- [ ] **A2, `server/asistente/entidades.mjs`.** Diccionarios con búsqueda aproximada (distancia de edición y comparación fonética del español: b/v, s/z/c, ll/y, h muda) para:
  - los equipos y sus alias;
  - las Echo por su nombre en Alexa;
  - las canciones y artistas del historial reciente de Spotify, guardados en caché en la PC con un tope de unos 500;
  - las categorías y sus sinónimos (el objeto `SINONIMOS` de `entender.mjs` pasa al JSON);
  - los perfiles y sus apodos.

  `pedidoMusical` prueba los cortes en «de» y «por» contra el catálogo. Con pruebas, usando datos inventados.
- [ ] **A4 (solo la parte de Whisper).** El `--prompt` de `server/voz.mjs` suma los nombres de las Echo, los alias y los artistas recientes, hasta el límite actual de 300 caracteres y priorizando los más usados.
- [ ] **A5, después.** Corre de nuevo `--corpus` y anota el antes y el después. La meta es ≥ 98 % sin respaldo y 0 acciones inventadas. `npm test` corre una muestra fija de unas 1 000 frases, sin que tarde más de unos 20 s.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs`, `node scripts/evaluar-asistente.mjs --corpus` y `npm run wiki:lint`. Anota en la bitácora y borra solo tu reserva. No reinicies la app, no uses el puerto 4300, no llames a modelos de verdad y no mandes órdenes a equipos.
