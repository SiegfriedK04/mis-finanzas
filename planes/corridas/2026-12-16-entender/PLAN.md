# Plan · Que Casita entienda de verdad lo que le dices

## Contexto
Hablar con Casita sigue siendo el mayor problema. Cada revisión trae fallas nuevas, se arreglan esas frases y la siguiente revisión trae otras. La de las 21:05 lo confirma: «Ultrón A4», «ponlo en velocidad bajo», «Pon Ultron en velocidad baja» (buscó canciones), «luego de esa canción, una de Justin Bieber», *covers* en vez de «Golden», «no pude confirmar» con la canción sonando, el DJ y la «Echo» pronunciada «esho».

La presentación es en más de 17 h, así que hay tiempo para arreglarlo de fondo.

**Decisiones de Gabriel (15-dic, 21:30–21:45):**
- **Intérprete con IA que enseña.** Interpreta solo lo que el motor no entiende y le enseña al motor local. Se usan **Haiku y Codex Luna**, alternándose.
- **Aprendizaje automático.** Se aprende solo si la orden funcionó y no hubo 👎. **«Frases por aprobar» se elimina**: aprobar a mano lo que falló no tenía sentido.
- **La música elegida a mano se aprende.** Si Casita da opciones y alguien elige una, por ejemplo Stephany con «Wicked Wonderland» de Kylie Cantrall, esa canción y su artista quedan como referencia del perfil para próximas búsquedas.
- **Pruebas con los equipos reales.** Se permiten varias veces **solo durante esta sesión**, y siempre devolviendo el equipo a como estaba. Al cerrar la sesión se vuelve a las simulaciones, aunque Gabriel no lo diga, y queda anotado en la memoria.

## Por qué se repite (diagnóstico)
1. **Se prueba contra una casa inventada.** Las 700 pruebas y el corpus de 17 446 frases usan equipos simulados. La realidad es distinta:
   - el ventilador real trae `NATURE`, y LG ThinQ lo muestra como 1–5 y automático;
   - Spotify devuelve *covers* primero;
   - la Echo tarda más de 15 s en sonar.
2. **Se entiende frase por frase.** Esto pasa en `entender.mjs` (expresiones regulares), el clasificador de n-gramas, `interpretar.mjs` y el análisis dentro de `hogar.mjs` y `musica.mjs`. Cada forma nueva de decir algo falla. Cuando la confianza es media, «pon X» acaba en búsqueda de música.
3. **El contexto está repartido en piezas que no se hablan entre sí:**
   - `previos` y `recientes` en `motor.mjs`;
   - `pendientes` en `musica.mjs`;
   - `habilidades.eleccion`;
   - `conversacion.mjs`.

   Además, el respaldo (`ai-router.mjs` → `respaldo`) recibe `history: []`. Por eso «ponlo en…» se pierde y Claude responde «No tengo el texto anterior».
4. **«No sé todavía» se toma como «falló».** La confirmación de música consulta con un límite de 1,5 s (`musica.mjs`, cerca de 293), y `ordenar` corta a los 15 s (`server/plazo-musica.mjs`). Con eso dice «No pude confirmar» o «Alexa no respondió» aunque la canción sí empiece a sonar.
5. **Cada revisión tarda en diagnosticarse.** Falta una traza de cada turno: por qué camino fue, con qué confianza y qué partes de la frase reconoció.

## Diseño: cuatro capas
Las capas van en orden. La que entiende con seguridad responde; si ninguna está segura, Casita pregunta y nunca adivina.

### Capa 1 · Estado del diálogo (nuevo `server/asistente/dialogo.mjs`)
Un solo estado por perfil, que reemplaza a `previos`, `recientes`, `pendientes` y la elección de música. Guarda:
- el tema actual: equipo, música, viaje u otro;
- el último equipo y su atributo;
- la canción y el aparato actuales;
- la **pregunta pendiente**: qué dato falta, qué opciones hay y hasta cuándo vale;
- la última respuesta;
- los últimos 6 turnos, también los locales.

Lo leen y lo escriben todas las habilidades. Así se resuelven:
- «ponlo / súbele / bájale» → el último equipo;
- «luego de esa canción» → la canción que suena;
- «*repeat*», «repite» y «¿qué dijiste?» → la última respuesta;
- «se escribe como lo escribiste» → la pregunta pendiente;
- «eso» → el tema del plan de viaje.

### Capa 2 · Lector de órdenes por partes (nuevo `server/asistente/ordenes.mjs`)
Una orden a un equipo se lee como **equipo + atributo + valor**, a partir del catálogo real:
- de `fuentes.devices.entities()`, con sus `actions` y `options` reales;
- de los apodos (`equipos:alias`);
- de las Echo, que salen de Alexa y de los aparatos de Spotify.

Reglas:
- **Valores.** «A4», «a cuatro», «nivel 4», «en el 4», «baja/bajo», «máxima», «automático» y «al 30 %».
- **Ventilador.** 1 = LOW … 5 = HIGH, con `RANGO` de `hogar.mjs`. AUTO o NATURE → «automático». Se responde siempre «nivel 4» o «automático», como LG ThinQ.
- **Los equipos ganan a la música.** Si la frase nombra un equipo, un apodo o un atributo de equipo (ventilador, velocidad, temperatura, modo, volumen, HDMI, entrada), nunca va a música. A música solo se va con verbo de música y sin palabras de equipo.
- **Si falta una parte,** se pregunta solo esa y queda como pregunta pendiente en la capa 1. El menú genérico no se repite.
- **Ejecución.** Usa lo que ya existe en `hogar.mjs` (`ejecutar`, confirmación y «Deshacer») y en `musica.mjs`, sin duplicar el control de los equipos.

### Capa 3 · Intérprete con IA que enseña (nuevo `server/asistente/interprete.mjs`)
**Cuándo entra:** cuando el motor y las capas 1 y 2 no están seguros, en lugar de «¿Quisiste decir…?», de una búsqueda de música por adivinar o de mandarlo a charla.

**Cómo se llama:**
- **Claude Haiku** con la CLI, como hoy en `ai-providers.mjs`: `-p --output-format json --json-schema`, modelo `MODELO_BUSQUEDA.claude`, sin herramientas, con un *system prompt* corto propio (no el de Claude Code) y con 8 s como máximo.
- **Codex Luna** (`MODELO_BUSQUEDA.codex`), con `codex exec` y salida con esquema (`--output-schema`, si la versión lo trae; si no, se lee el JSON).
- **Reparto:** se alternan, igual que el respaldo de hoy (`ia:turno`). Si a una cuenta le queda menos de 25 % de su ventana de 5 h (tab Equipo AI), se usa solo la otra. Si las dos están bajas, Casita pregunta qué quisiste decir.
- Recibe:
  - la frase;
  - el estado del diálogo;
  - los últimos turnos;
  - un catálogo compacto: equipos con atributos y valores válidos, Echo, música actual y las intenciones permitidas de `clasificador.intenciones`.
- No recibe finanzas, montos ni datos de la red.

**Qué devuelve:** un JSON con `intencion`, `equipo`, `atributo`, `valor`, `cancion`, `artista`, `cola`, `destino`, `pregunta` y `confianza`.

**Validación:** Casita revisa que el equipo exista, que el valor esté en las opciones y que la intención esté en la lista. Si no pasa, hace la `pregunta`. Después ejecuta por el mismo camino que la capa 2. Haiku nunca ejecuta nada.

**Aprendizaje automático:** si la orden se ejecutó bien y no hubo 👎 en 2 min, la frase y su orden se guardan para ese perfil:
- con `crearAprendizaje().aprender(..., 'haiku')`;
- y como propuesta aprobada con origen `haiku` (`propuestas.mjs`).

La próxima vez la resuelve el motor local, al instante.

**Ajustes › Asistente:**
- Se elimina «Frases por aprobar», incluida la burbuja de `web/App.svelte`. Las propuestas pendientes se descartan: el aprendizaje ahora es automático y solo con órdenes que funcionaron.
- En su lugar aparece la lista «Aprendidas», con botón para borrar cada frase. Muestra qué entendió Casita y de dónde lo aprendió: IA, elección manual o 👍.

**Música aprendida por perfil.** Ya existe un catálogo por perfil (`catalogo` en `entidades.mjs`, con `veces`).
- Cuando se elige una opción a mano, la pista se guarda con peso alto (`elegida: true`), con su artista y su `uri`.
- La búsqueda y el reconocimiento de artistas usan primero ese catálogo: «Wicked Wonderland» va directo a la versión que eligió Stephany, y «Kylie» se entiende como Kylie Cantrall.
- Se aplica también a «Frey Sky» → Freya Skye.

**Cuánto aguanta la cuota (estimación, se mide en la etapa 3):**
- Cada interpretación es pequeña: unos 3–6 mil tokens con el *system prompt* propio, y Haiku gasta bastante menos que los modelos grandes.
- Anthropic no publica un número exacto para Pro. Estimo **entre 200 y 500 interpretaciones de Haiku por ventana de 5 h** si nada más usa la cuenta. Codex Luna suma su propia cuota, aparte.
- Esta sesión de Claude Code también gasta de la misma cuenta de Claude, y bastante más.
- En casa probablemente serán 20–60 frases dudosas al día al principio, y cada vez menos, porque se aprenden.
- **Medición real:** las primeras 10 llamadas anotan los tokens que devuelve la CLI (`usage` en el JSON) y cuánto baja el % en Equipo AI. Con eso se fija un tope diario si hace falta.

**Si Haiku no contesta** (sin red o sin cuota), Casita pregunta qué quisiste decir; no adivina.

**El respaldo de charla también recibe los últimos turnos**, por perfil y sin datos privados. Así deja de responder «no tengo el texto anterior».

### Capa 4 · La realidad dentro de las pruebas
- **Foto real de la casa.** `POST /api/asistente/capturar`, solo admin y una vez. La corre el servidor, porque es el que tiene las sesiones. Escribe `tests/fixtures/casa-real.json`, ignorado por git, con:
  - los equipos: tipo, controles y opciones reales;
  - los apodos y las Echo;
  - lo que Spotify devuelve para las canciones de las revisiones: título, artista, álbum y popularidad.

  No guarda tokens, montos ni datos de la red. Los evaluadores corren contra esta foto, además de la simulada.
- **Pruebas reales** (permitidas por Gabriel solo durante esta sesión; después, simulaciones). Cada orden deja el equipo como estaba:
  - Ultron: ventilador a 4 y de vuelta;
  - Estivi: volumen +1 y −1, si está encendida;
  - Echo: volumen −1 y +1;
  - Spotify: pausa y reanudar.

  Se anota en la foto si se aceptó y cuánto tardó.
- **Frases reales.** `tests/frases-reales.mjs` reúne todas las frases marcadas con 👎 en `revisiones/` desde el 12-dic, con la orden que se esperaba. `scripts/evaluar-asistente.mjs` muestra aparte «Frases reales X/Y». La meta es 95 % o más entre motor e intérprete, con 0 acciones inventadas.
- **Las revisiones se vuelven pruebas solas.** `npm run revision:pruebas` agrega los 👎 nuevos como casos pendientes.
- **Traza por turno.** Cada respuesta guarda la ruta (motor, lector, intérprete o charla), la confianza, las partes reconocidas y los ms. `revision.mjs` la pone en el archivo de revisión, así se diagnostica en minutos.
- **Botón «Probar Casita»** en Estado › Servidor. Comprueba sin cambiar nada, en unos 30 s, que Alexa, Spotify, LG, la TV, Whisper y Dalia respondan. Se usa a pedido, sin consultas periódicas.

## Arreglos concretos de la revisión 21:05 (van en la etapa 1)
- **Ventilador:** 1–5 y automático, con «A4» (capa 2, primera versión).
- **Voz «Eco»:** en `server/voz.mjs`, antes de `Speak`, «Echo» se pronuncia «Eco». Solo cambia lo que se dice, no el texto.
- **«Echo Dot» a secas:** la Echo del perfil, o la única.
- **Volumen de la Echo:** por Alexa si Spotify no responde. Además, revisar en vivo por qué decía «Alexa no está conectada».
- **Música original antes que los *covers*** (`musica.mjs`, búsqueda):
  - baja el puntaje de cover, karaoke, tribute, instrumental, versión, «in the style of», «originally performed», lullaby, piano y 8-bit;
  - sube el de la popularidad y del artista o álbum de la banda sonora.
- **Artistas por parecido:** «Frey Sky» → Freya Skye, con `aproximar` sobre el caché de artistas del perfil.
- **Cola por artista:** «luego de esta, pon una de X» manda a la cola la canción más popular de X, sin pedir elegir.
- **Confirmación de música:**
  - la consulta pasa de 1,5 a 5 s y se reintenta hasta unos 40 s;
  - al dar la orden, «Se lo pedí a la Echo; te aviso cuando suene», nunca «falló»;
  - al final solo «Ya suena…» o «Todavía no la oigo; ¿la revisas?».
- **DJ:** «pon el DJ», «DJ Fabi» y «DJ de Spotify» → la Echo por Alexa (`alexa.textCommand`, la ruta ya existe en `/api/alexa/dj` y `tests/alexa-dj.test.mjs`).
- **Whisper:** la lista de palabras que se le da (`promptVoz` en `server/voz.mjs`) incluye apodos, nombres de equipos y artistas recientes: Ultron, Estivi, Echo Dot, Freya Skye.
- **Web:**
  - las opciones de «Encontré estas, ¿cuál pongo?» se ven en la pantalla del orbe (`web/pages/Asistente.svelte` y `ChatMensaje.svelte`);
  - la lista «Aprendidas» en Ajustes, en lugar de «Frases por aprobar»;
  - el botón «Probar Casita».

## Etapas y reparto
Codex trabaja en `server/**` y `tests/**`; un agente de Claude (sonnet), en `web/**`. Yo reviso, integro y hago la prueba real. La corrida va en `planes/corridas/2026-12-16-entender/`, con reservas en `docs/agentes/TABLERO.md`.

1. **Etapa 1, esta noche (~1 h).** Los arreglos de la 21:05, la foto real, las pruebas reales y la música elegida a mano que se aprende. Después, reinicio y prueba con Gabriel.
2. **Etapa 2.** Capas 1 y 2: estado del diálogo y lector por partes. Las frases reales pasan a ser parte de las pruebas.
3. **Etapa 3.** Capa 3: intérprete con Haiku y Codex Luna, aprendizaje automático, «Aprendidas» en Ajustes y medición real de la cuota.
4. **Etapa 4.** Traza por turno, «Probar Casita» y revisiones que se vuelven pruebas solas.

Las etapas 1 a 3 van antes de la presentación; la 4, si da el tiempo. Después de cada etapa: pruebas, reinicio con el botón y una ronda corta de Gabriel hablando con Casita.

## Archivos clave
- **Nuevos:**
  - `server/asistente/dialogo.mjs`, `server/asistente/ordenes.mjs` y `server/asistente/interprete.mjs`;
  - `tests/frases-reales.mjs` y `tests/fixtures/casa-real.json` (ignorado por git).
- **Cambian:**
  - `server/asistente/motor.mjs` (orden de las capas), `server/asistente/hogar.mjs`, `server/asistente/musica.mjs`;
  - `server/ai-router.mjs` (turnos al respaldo) y `server/ai-providers.mjs` (reutilizar `run` para el intérprete);
  - `server/voz.mjs`, `server/asistente/revision.mjs`, `scripts/evaluar-asistente.mjs`, `server/api.mjs` (capturar y probar);
  - `web/pages/Asistente.svelte`, `web/components/ChatMensaje.svelte`, `web/pages/Servidor.svelte` y Ajustes › Asistente.
- **Se reutiliza:**
  - `aproximar` y `equipoMencionado` (`entidades.mjs`);
  - `RANGO` y `opcionLG` (`hogar.mjs`);
  - `crearAprendizaje` y `crearPropuestas`;
  - `limitar` y `ordenar` (`plazo-musica.mjs`);
  - `alexa.textCommand`, `promptVoz` y `verificarAccion` (`ai-router.mjs`, que sigue filtrando acciones inventadas).

## Verificación
- `npm test`, `npm run build`, `npm run wiki:lint` y `node scripts/evaluar-asistente.mjs`, con las cotidianas y el corpus sin bajar y «Frases reales» de 95 % o más.
- `node planes/corridas/2026-12-15-demo/verificar-revision.mjs` con las frases de 18:33 y 21:05 y la foto real.
- **Intérprete:** pruebas con la CLI simulada (JSON válido, JSON inválido, equipo inexistente, sin red) y una medida real de latencia, que debe quedar por debajo de 5 s.
- **Pruebas reales** de los equipos (solo en esta sesión), con resultados en la bitácora. Al terminar, anotar en la memoria que se vuelve a las simulaciones.
- **Ronda de Gabriel después de cada reinicio:** las frases de las revisiones de 18:33 y 21:05 por voz. La revisión siguiente debe mostrar menos 👎 y la ruta de cada turno.
