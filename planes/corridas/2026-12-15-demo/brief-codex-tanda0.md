# Brief · Codex · tanda 0 · lo que Gabriel le dijo a Casita

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-demo/REGLAS.md`. Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Todo en español.

**Fuente:** `revisiones/asistente-2026-12-15-1833.md`. Gabriel reinició y los fallos siguen, así que son reales. Antes de tocar nada, corre `node planes/corridas/2026-12-15-demo/verificar-revision.mjs` para ver la respuesta actual de cada frase. Al terminar, todas deben dar una respuesta útil.

**Primero las pruebas:** crea `tests/revision-1833.mjs`, con el mismo formato que `tests/revision-1534.mjs`, con todas las frases de la revisión y sus variantes, y súmalo a `scripts/evaluar-asistente.mjs`. Usa la casa simulada del script de verificación: aire «Ultron» encendido, aire «Jarvis» desconectado, TV webOS «LG webOS TV UA8000PSB» y la Echo «Echo Dot de Stephany» en Alexa y en Spotify. El ventilador tiene `options` reales de ThinQ, por ejemplo `LOW, LOW_MID, MID, MID_HIGH, HIGH, AUTO`. Nada de acciones inventadas: el contador de `inventadas` debe seguir en 0.

## Casillas
- [ ] **1 · Ventilador del aire.**
  - Funcionan «pon / ajusta / cambia / sube / baja el ventilador de Ultron a / en 4 / cuatro / máximo / mínimo / automático».
  - El número n va a la n-ésima opción de `options` sin contar AUTO. Si se pasa del rango, dice cuáles hay.
  - «¿Cuáles son los modos de ventilador de Ultron?» lista las opciones en español: bajo, medio bajo, medio, medio alto, alto y automático.
  - Tolera «Dultron», «de Ultrón» y «Ultrón».
  - Si entendió «ventilador» pero falta el valor, pregunta solo el valor y nombra las opciones. **Nunca** repite el menú genérico «¿Qué quieres que haga con Ultron? Puedo encenderlo…». Si ese menú hace falta, que varíe y sea corto.
  - «Casita, sabes qué es Ultrón» → «Ultron es tu aire acondicionado LG. Ahora está…».
- [ ] **2 · TV.**
  - **Estado real.** El estado sale de la conexión real con webOS: busca en `server/webos-control.mjs` y en `unificarTV` de `server/asistente/hogar.mjs` por qué una TV encendida figura «Apagada». Si Casita la encendió hace menos de 2 min, la da por encendida.
  - **Orden antes que estado.** Si la frase trae una orden, se ejecuta la orden. «Casita, la TV ya está encendida, pon HDMI 2» cambia la entrada; no responde el estado.
  - **Entradas.** Funcionan «pon HDMI 2», «abre HDMI», «cambia a la entrada 2» y «pon la entrada HDMI». Con una sola entrada en uso, «HDMI» a secas va a esa entrada: guárdala como ajuste del equipo, por defecto HDMI_2. «Abre HDMI» nunca busca una app llamada HDMI.
  - **Apodo.** Gabriel quiere llamar a la TV «Estivi». Si ya hay apodos de equipos, úsalos en nombres y respuestas. Si no hay, agrega un apodo por equipo, guardado como ajuste en la base por código, y anota en la bitácora cómo lo pone Gabriel. Hasta que exista, el motor reconoce «Estivi», «Estiví» y «la tele».
  - **Spotify en la TV.** «Abre Spotify en la TV» abre la app de verdad con el lanzador de `webos-control`, siguiendo la política de confirmación que ya existe. Ya no devuelve el botón «Toca el botón para abrir Entretenimiento».
  - **Detección.** «Casita, ¿detectas a la TV?» responde si está conectada y en qué estado está.
- [ ] **3 · Las Echo como equipos del asistente.** Salen de `alexa.devices()` y de los aparatos de Spotify, sin consultas periódicas nuevas: usa lo que ya está en caché.
  - **Estado de Alexa.** «¿cuál es el estado de Alexa?» → conectada o no, y qué Echo hay.
  - **Detección.** «¿detectas a la Echo Dot de Stephany?» → sí o no y qué suena.
  - **Qué suena.** «¿Qué suena en la Echo de Stephany?», «¿Estoy escuchando alguna canción?», «¿Qué tengo en Spotify?» y «¿La Echo de Stephany está sonando?» → `nowPlaying` con canción, artista y aparato.
  - **Volumen.** «Sube / baja el volumen de la Echo Dot de Stephany» por Alexa o por Spotify, lo que ya exista.
  - **Anuncios.** «Haz que Alexa diga buenos días» → `alexa.say` en la Echo.
  - **Lista de equipos.** «No sé a qué equipo te refieres» incluye a las Echo.
- [ ] **4 · Música.**
  - **Bandas sonoras.** «Reproduce Golden de K-Pop Demon Hunters y luego Crush de Freya Sky»: si el «artista» no existe como artista, se busca como álbum o banda sonora y gana la canción más popular. La cola (`luego`) sigue funcionando.
  - **Sin título.** «Reproduce una canción» o «pon música» pone algo del historial del perfil, o pregunta qué quiere. Nunca busca el título literal «Una canción».
  - **Cola.** «Luego de esta canción, pon X» y «después de esta, pon X» ponen X en la cola del aparato que suena.
  - **Errores.** Los errores de Spotify dicen la causa real: aparato dormido o no disponible, sin sesión, red, o límite de Spotify. Se acabó «No se pudo completar la petición a Spotify.».
  - **Confirmación.** «Aún no confirma» cambia de forma:
    - Respuesta inmediata con algo de la canción: «Mandé «Closet» de Kylie Cantrall a la Echo; es de su álbum X. Te aviso cuando suene.»
    - Después, cuando `nowPlaying` la confirme (unos 15 s como máximo), un mensaje de seguimiento en el chat del perfil, por el mecanismo de avisos o eventos que ya exista. Si no suena, lo dice.
    - Si no hay mecanismo para un segundo mensaje, espera hasta 6 s antes de responder y anótalo en la bitácora.
- [ ] **5 · Contexto.**
  - «Literalmente se escribe como lo escribiste» usa el nombre que Casita acaba de preguntar («¿Cómo se escribe el nombre?») y reintenta.
  - En un plan de viaje, «No tenemos visa, ¿cuánto costaría eso en Panamá?» entiende «eso» como la visa del destino. Actualiza el plan con la línea del costo de la visa estadounidense para panameños: usa la investigación que ya existe (`server/asistente/investigar.mjs`, con Haiku) y, si no hay red, un valor aproximado marcado como tal.
- [ ] **6 · Reporte.** «Dame un reporte de Casita» empieza con un resumen hablado que nombra **todo** lo de «Para revisar», agrupado: «Tienes 4 cosas: vence YouTube Premium, Jarvis desconectado, 4 equipos nuevos en la red y AdGuard al límite». El detalle queda en la respuesta completa. Revisa que la voz (`server/asistente/voz.mjs`) no corte a la mitad.
- [ ] **7 · Casita habla de sí misma, en local.**
  - «Háblame sobre la aplicación», «¿qué puedes hacer?», «¿qué es Casita?» y «¿qué sabes hacer?» → texto local corto por secciones, sin Claude ni Codex.
  - «¿Por qué no me entiendes?» → respuesta local con un consejo y la última frase que no entendió (está en `ai_desconocida`).
  - El ruido se ataja en local, como en el arreglo de las 15:34: «En hún er hún er hún.», «www.sdc.com.br», «¿Quién quiere hacerlo?» suelto y risas.
- [ ] **8 · Viaje sin trampas.** Hoy, después de «Serían tres días para febrero de 2027», el motor repite «¿Desde qué día de febrero?» ante todo.
  - Un mes sin día se acepta con fechas flexibles: 3 días en febrero de 2027.
  - «Somos dos», «un hotel no tan caro» y la visa actualizan el plan.
  - Lo que no contesta al flujo sale de él y se responde normal: «Estoy muy bien, gracias» (charla corta, menos de 80 caracteres), otra orden o un tema nuevo.
  - Ninguna pregunta del flujo se repite más de una vez seguida.
- [ ] **9 · Resumen de viaje natural.** «Para 2 personas, 3 días en Nueva York en febrero, calculo unos $X: vuelo…, hotel…». Nada de un «Precios sin verificar» seco: en su lugar, «son precios aproximados; si quieres los reviso en internet».

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs` (cotidianas y corpus sin bajar), `node planes/corridas/2026-12-15-demo/verificar-revision.mjs` y `npm run wiki:lint`.
- Pega la salida final del script de verificación en `planes/corridas/2026-12-15-demo/bitacora.md`, bajo «Codex · tanda 0».
- Borra tu fila del tablero.
- No reinicies la app, no uses el puerto 4300 ni mandes órdenes reales.
