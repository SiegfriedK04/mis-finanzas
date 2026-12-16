# Brief · Codex · etapa 2 · estado del diálogo y lector de órdenes por partes

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-16-entender/REGLAS.md` y las capas 1 y 2 de `PLAN.md`. Solo `server/**`, `tests/**` y `scripts/**`. La etapa 1 ya está en este árbol: no rompas sus pruebas. Tu reserva ya está en el tablero. Todo en español.

**Objetivo:** dejar de entender frase por frase. Hoy el contexto está repartido en piezas que no se hablan entre sí:
- `previos` y `recientes` en `server/asistente/motor.mjs`;
- `pendientes` en `musica.mjs`;
- `habilidades.eleccion`;
- `conversacion.mjs`.

Y las órdenes a equipos se reconocen con expresiones regulares en `entender.mjs` y `hogar.mjs`.

## Casillas
- [x] **1 · `server/asistente/dialogo.mjs`.** Un estado por perfil, en memoria, con vencimiento de 10 min:
  - `tema` (equipo, música, viaje, finanzas u otro);
  - `equipo` (id, nombre, atributo);
  - `musica` (canción, artista, uri, aparato);
  - `pendiente` (qué dato falta, opciones y hasta cuándo vale);
  - `ultima` (última respuesta);
  - `turnos` (los últimos 6, incluidos los locales).
  - API corta: `leer`, `anotar(perfil, {…})`, `preguntar(perfil, pendiente)`, `resolver(perfil)` y `olvidar`.
  - `motor.mjs` deja de usar `previos` y `recientes` y usa esto. `musica.mjs` y `habilidades.eleccion` guardan ahí su elección pendiente. `conversacion.mjs` (viajes y guías) conserva su tabla, pero anota el tema.
  - Así salen: «ponlo/súbele/bájale» → último equipo; «luego de esa canción» → la que suena; «eso» → el tema del plan; respuestas cortas («la segunda», «el 4», «sí») → la pregunta pendiente. Una frase que no contesta a la pregunta pendiente la descarta y se procesa normal.
- [x] **2 · `server/asistente/ordenes.mjs`.** Lector de órdenes a equipos: **equipo + atributo + valor**.
  - **Catálogo:** se arma con `fuentes.devices.entities()` (`actions` con `options`, `min` y `max` reales), los apodos (`equipos:alias`) y las Echo (Alexa y aparatos de Spotify). Se guarda 60 s y no hace consultas nuevas: usa la foto de `hogar.mjs`.
  - **Equipo:** se busca por nombre, apodo o tipo («el aire», «la tele», «la Echo»), con `aproximar` (`entidades.mjs`) para errores de dictado («Dultron», «Ultrón», «Estiví»). Si no se nombra, se usa el del diálogo.
  - **Atributo:** encendido, temperatura, modo, ventilador, volumen, entrada/HDMI, app y silencio. Cada atributo existe solo si el equipo lo tiene en `actions`.
  - **Valor:**
    - números en cifra o palabra, pegados («A4») o con «a/en/al/nivel»;
    - relativos («sube», «baja», «un poco más», «al máximo/mínimo»);
    - palabras de nivel («baja», «medio», «alta», «automático»);
    - modos en español («frío», «seco», «ventilador», «automático»);
    - porcentajes.
  - **Equipos antes que música.** Si hay equipo o atributo, la orden nunca va a música.
  - **Falta un dato:** se pregunta solo ese, por ejemplo «¿A qué nivel? Del 1 al 5 o automático.», y queda como `pendiente`.
  - **Ejecución:** se reutiliza lo que ya existe en `hogar.mjs` (confirmación, «Deshacer», `ultimoEquipo`). `hogar.mjs` sigue siendo el único que habla con los equipos.
  - **Orden en `motor.mjs`:** después de ruido y ayuda, y antes del clasificador. Solo responde con confianza alta (equipo y atributo claros). Si no, sigue el camino actual.
- [x] **3 · Frases reales.** `tests/frases-reales.mjs` reúne todas las frases marcadas con 👎 en `revisiones/*.md` desde el 12-dic, con la intención y los datos esperados según el «Esperabas».
  - `scripts/evaluar-asistente.mjs` muestra aparte «Frases reales: X/Y» y cuántas fueron al respaldo. Debe sumar la foto real `tests/fixtures/casa-real.json` si existe (si no, la casa simulada).
  - **Meta de esta etapa:** las de equipos y música, 100 % en local; el resto, sin acciones inventadas.
- [x] **4 · `npm run revision:pruebas`** (`scripts/`). Lee la revisión más nueva y agrega a `tests/frases-reales.mjs` los 👎 que falten, como casos `pendiente: true`, con su «Esperabas» como comentario. No borra nada.

## Revisión de las 03:33 (`revisiones/asistente-2026-12-16-0333.md`), ya con la etapa 1 corriendo
Gabriel probó con el servidor nuevo. Incluye estas frases en `tests/frases-reales.mjs` y resuélvelas en esta etapa:
- [x] **«Casita, dime el estado de la televisión» → «No pude ver los equipos de la casa ahora mismo».** Pasó la primera vez; la segunda funcionó. Si la primera lectura falla o tarda, se reintenta una vez antes de rendirse (por ejemplo, LG en frío o la TV despertando).
- [x] **«¿la televisión está en sentido?»** es «encendida» mal dictada. Agrégalo al vocabulario de dictado (`normalizar.mjs` o el lugar que corresponda) para que funcione en cualquier equipo: «en sentido», «encendida», «prendida».
- [x] **Decimales al hablar:** «25.5» se lee «veinticinco cinco». En `server/voz.mjs`, antes de sintetizar, un número con punto o coma decimal se dice «25 punto 5». Solo cambia lo hablado, no el texto. Cuidado con las horas (3:30), las fechas y los montos.
- [x] **El plan de viaje pierde el hilo:** «No tenemos la visa» y «Preferiríamos no gastar más de N dólares» → «¿Quisiste decir…?» y «¿Qué quieres consultar…?». Con `dialogo.mjs`, mientras el tema sea viaje, una frase que aporta un dato del plan (visa, presupuesto, personas, fechas, hotel) va a la conversación del viaje y no al clasificador.
- [x] **«Casita, ¿tengo alguna canción reproduciendo?»** → «Ahora no suena nada en ningún aparato» o lo que suene, revisando todos los aparatos (Spotify y Echo).
- [x] **«Casita, pon música en Echo Dot de Stephany»** → pregunta qué canción o artista y deja la Echo como destino de la pregunta pendiente.
- [x] **«Casita, pon música» → «¿Qué canción o artista?» → «Justin Bieber»** → pone Justin Bieber. La respuesta corta contesta la pregunta pendiente. Es el caso central de `dialogo.mjs`.
- [x] **«Estoy muy bien, gracias»** (respaldo de charla) no debe responder con el menú completo de lo que sabe hacer. Una respuesta corta y cálida.
- [x] «Casita, Estado del Aire» → «Están encendidos Ultron y Estivi». Mezcla una TV con los aires: «el aire» solo son aires acondicionados.

**No toques** `server/spotify.mjs`, `server/sistema.mjs`, `server/api.mjs`, `server/notify.mjs` ni `web/**`. Un agente de Claude trabaja ahí a la vez.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs` (cotidianas y corpus sin bajar, 0 inventadas) y `npm run wiki:lint`. Anota en la bitácora de la corrida, bajo «Codex · etapa 2», con el «Frases reales X/Y» antes y después, y borra tu fila del tablero. No reinicies la app ni uses el puerto 4300.
