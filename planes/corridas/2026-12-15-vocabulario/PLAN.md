# Plan · Vocabulario de Casita × 10 y revisión general de la app

## Contexto
La mayoría de los fallos de hoy vienen de que Casita no entiende **cómo** dice las cosas Gabriel:
- «la canción el Sonidito» sin verbo;
- «pongo una canción…»;
- Whisper oyendo «Ecuador» en vez de «Echo»;
- «Hijos de la Luna» cortado en el primer «de».

Cuando el motor no reconoce la frase, la pregunta cae a un modelo de respaldo. Ese modelo es lento y a veces inventa acciones.

Hoy el motor entiende con expresiones regulares escritas a mano, intención por intención: `server/asistente/entender.mjs`, `musica.mjs`, `hogar.mjs` y `agenda.mjs`. Cada forma nueva de decir algo exige tocar varias de ellas. Por eso el vocabulario crece de a una frase, no en cantidad.

Además, la revisión del servidor y de la web encontró errores de lógica, demoras y conexiones flojas, que se suman en la fase B.

**Por qué «tarjeta ocupada» sin ningún juego abierto.** `server/voz.mjs` pregunta si la GPU está ocupada sin descontar a **Ollama**. Cuando una pregunta cae al respaldo, Ollama carga qwen3.5:9b (unos 6–8 GB) y lo deja en la tarjeta 5 minutos. Mientras tanto, cualquier dictado ve «otro programa usando más de 3 GB» y concluye que hay un juego.

Detrás hay otro problema: un ajuste viejo sigue pidiendo `qwen3:4b`, que no está instalado. Eso explica «modelo no instalado» y deja la medición de memoria de Ollama en 0.

## Fase 0 · Retirar Ollama y Qwen lo antes posible
Gabriel quiere dejar de usar Ollama cuanto antes, porque ocupa 6–8 GB de la tarjeta gráfica y varios de RAM. Hoy Ollama hace cuatro cosas, y cada una pasa a otra parte:

| Lo que hace hoy Ollama | Qué lo reemplaza |
| --- | --- |
| Entender frases que el motor no reconoce | El motor con más vocabulario (fase A) y el clasificador local (A3). Las frases de la casa nunca van a un modelo |
| Preguntas abiertas («recomiéndame una película», «explícame…») | Se **alternan** entre Claude **Haiku 5.5** y Codex **GPT-6 Luna**. Son los modelos más baratos de cada familia y cuestan lo mismo ($0.10 de entrada / $0.50 de salida por millón de tokens, según la comparación de precios de la fase 5). Alternarlos reparte el uso entre las dos suscripciones. Si uno falla o llegó a su límite, responde el otro. Sin datos de la casa, salvo cuando la pregunta los necesita (regla `<datos>` actual). Si ninguno está disponible: «Ahora no puedo responder eso; pregúntame algo de la casa». Sin Groq para datos reales |
| Separar gastos dictados (`ai-gastos.mjs`) | Las reglas que ya existen como respaldo (`ai-gastos.mjs:365`) pasan a ser el camino principal, con más vocabulario |
| Música y entretenimiento dentro de `ollama-assistant.mjs` (`entertainment`, `music`, `titleRequest`, `followUp`) | Las reglas sin modelo se mudan a `server/asistente/musica.mjs` y `entretenimiento.mjs`. La regla que convierte «pon X en la alexa» en una lista se borra |
| «Analizar con IA» y resúmenes (`ai-router.mjs:363`) | Se alternan entre Haiku y Luna, igual que las preguntas. Ya no se usa Ollama como respaldo |

**Pasos**
1. **Un interruptor, «Modelo local (Ollama)»**, en Estado › Servidor, solo para el administrador. Por defecto queda **apagado**. Con él apagado:
   - Casita no arranca Ollama (`startLocalOllama`, `index.mjs:57`);
   - no lo precalienta;
   - ninguna ruta lo llama.
2. Mover el código útil de `ollama-assistant.mjs`: `compactContext`, `hechosGenerales`, las reglas de entretenimiento y el dictado de gastos.
3. **Una semana con el interruptor apagado.** Se mide con el registro (`Asistente · <ruta> · ms`) y el panel Aprendizaje que nada empeora. Después se borra el código de Ollama y te aviso para desinstalarlo de la PC.
4. **`gpuOcupada` y la voz** dejan de tener en cuenta a Ollama. Esto resuelve de raíz el falso «tarjeta ocupada».

Esta fase va **primero**, junto con A1 y A2: el vocabulario nuevo es lo que permite apagar Ollama sin que Casita entienda menos.

## Fase A · Vocabulario «exponencial»

**Prioridad:** fase 0 y A1–A2 juntas. El vocabulario es lo que permite apagar Ollama.

La idea es multiplicar en vez de sumar. Cada capa se aplica a todas las intenciones a la vez, así que el número de formas entendidas crece como el producto de sus variantes.

### A1. Capa de normalización (`server/asistente/normalizar.mjs`, nueva)
Corre antes de `entender()` y convierte cualquier forma de decir algo en una forma canónica. Todo vive en archivos de datos, no en las expresiones regulares:

| Capa | Ejemplos de lo que acepta → forma canónica |
| --- | --- |
| **Relleno y cortesía** | «oye», «Casita», «por fa», «¿me puedes…?», «¿podrías…?», «quisiera que…», «necesito que…», «ayúdame a…», «dale», «ahorita» → se quitan |
| **Verbos por acción** | poner música: pon, ponme, ponle, pongo, toca, reproduce, quiero escuchar, mete, coloca, échale, suéltame… → `poner_musica`. Igual para encender, apagar, subir, bajar, agregar, recordar, buscar, pausar y seguir |
| **Errores de Whisper** | Ecuador, eco, el eco → Echo; klima → clima; HMI o HDML → HDMI; comas, tildes y números escritos en letras → normalizados |
| **Panameñismos y coloquial** | «ponme algo pa' bailar», «chequea», «fíjate», «ahorita», «qué xopá», «la compu», «el split» |
| **Números y tiempo** | «a veintidós», «en dos», «mañana temprano», «el finde» |

`entender()` sigue igual, pero recibe el texto ya normalizado. Una sola regla nueva sirve para todas las formas de decir el verbo.

### A2. Diccionarios de entidades con búsqueda aproximada (`server/asistente/entidades.mjs`, nueva)
- **Equipos y alias:** «la tele de la sala», «Estivi», «Ultron», la Echo de Stephany. Se reconocen aunque Whisper los escriba mal, con distancia de edición y una comparación fonética del español (b/v, s/z/c, ll/y, h muda).
- **Música:** canciones y artistas del historial reciente de Spotify y de las listas de la casa, cacheados en la PC. Arregla «Hijos de la Luna»: se prueban todos los cortes posibles en «de» y gana el que coincide con el catálogo o con la búsqueda.
- **Finanzas:** las categorías reales y sus sinónimos. Hoy están en el objeto `SINONIMOS` de `entender.mjs`; pasan a datos.
- **Personas y perfiles:** Gabriel, Stephany y sus apodos.

### A3. Corpus generado y clasificador local (fase 6 del plan anterior)
- **Plantillas:** `conocimiento/frases/<intencion>.json`, con plantillas y ranuras como «{cortesia} {verbo_poner} {cancion} {en_equipo}».
- **Generador:** `scripts/generar-frases.mjs` produce entre 5 000 y 20 000 frases combinando las listas de A1 y A2 con canciones, equipos y categorías **inventados**. No usa datos de la casa.
- **Paráfrasis:** Claude (Haiku) y Codex escriben paráfrasis naturales de cada intención **una sola vez, al programar**. Se revisan y se guardan en el repositorio. Casita no consulta a nadie mientras funciona.
- **Clasificador local, sin GPU ni internet:** n-gramas de caracteres con TF-IDF y vecino más cercano en `server/asistente/clasificador.mjs`. Entra **solo cuando las reglas no reconocen la frase y antes del respaldo**:
  - Confianza alta: ejecuta la intención, extrayendo los datos con las reglas de siempre.
  - Confianza media: «¿Quisiste decir…?» con 2–3 opciones. Ya existe en `aprendizaje.mjs › sugerencias`.
  - Confianza baja y la frase habla de la casa (equipos, música, dinero): pide aclarar y **nunca** va al modelo.
- Con esto Casita ya no necesita a Qwen para entender. Las preguntas abiertas se alternan entre Haiku y Luna (fase 0).
- **Cómo se alterna:** turno por turno, con un contador guardado en los ajustes. Se usa `MODELO_BUSQUEDA` de `server/ai-providers.mjs` (`claude-haiku-5-5` y `gpt-6-luna`), y «Analizar con IA» se alterna igual. El registro anota qué modelo respondió, para comparar calidad y tiempos.

### A4. Que aprenda de lo que dicen en casa
- Se reutiliza lo que ya existe: `ai_ejemplo` (elecciones de «¿Quisiste decir?» y acciones confirmadas), los 👎 y «Preparar revisión».
- **Nuevo:** las frases que tuvieron que ir al respaldo o que se marcaron con 👎 entran en la revisión semanal.
  - Codex propone plantillas o sinónimos nuevos y Gabriel los aprueba en «Aprendizaje».
  - El texto de la base nunca sale de la PC. Lo que se comparte con Codex o Claude es la revisión que Gabriel exporta, como hoy.
- Los nombres de canciones y artistas del historial de Spotify también se agregan al `--prompt` de Whisper, para que los escuche bien desde el principio.

### A5. Medir
- `scripts/evaluar-asistente.mjs` pasa de unas 100 frases al corpus completo. Informa la cobertura por intención, cuántas frases cayeron al respaldo y cuántas acciones se inventaron.
- **Meta:** ≥ 98 % de las frases de la casa entendidas sin respaldo y 0 acciones inventadas. `npm test` corre una muestra fija de unas 1 000 frases.

## Fase B · Arreglos de la revisión (servidor)
**Prioridad alta**
1. **GPU:** `gpuOcupada` descuenta los procesos propios, como whisper-server (por PID con `nvidia-smi --query-compute-apps`), y pide 2 muestras de uso alto. Con Ollama apagado (fase 0), lo de «modelo no instalado: qwen3:4b» deja de importar. Ese ajuste viejo se borra.
2. **Modo juego en el router** (`ai-router.mjs:286-346`): try/catch, límite de unos 25 s y respuesta del motor si falla. Esto probablemente causó el error de Siri.
3. **Música:**
   - quitar la regla de `ollama-assistant.mjs:142-146` que trata «pon X en la alexa» como lista y pone `playlists[0]`;
   - separar el plazo de la orden (unos 15 s) del de lectura (6 s), en `plazo-musica.mjs` y `spotify.mjs`;
   - confirmar con `nowPlaying` antes de decir «Listo: suena».
4. **Acciones inventadas:**
   - `verificarAccion` también reconoce verbos en pasado y en futuro: «subí», «anoté», «te recordaré», «envié».
   - Wake-on-LAN responde «Mandé la señal…» en vez de «Encendí».
5. **`soloAcciones`** (`ai-router.mjs:214-259`): «resumen», «plan» y «por qué» dejan de mandar al modelo las intenciones de finanzas que el motor ya entiende.

**Prioridad media**
6. **ThinQ** (`thinq.mjs`, `hogar.mjs`, `api.mjs:273`):
   - guardar en caché los perfiles;
   - pausar 10 minutos el equipo con error 1222;
   - que las órdenes usen la foto en caché.
   Hoy una orden puede tardar más de 60 s.
7. **Siri** (`api.mjs:651-685`):
   - plazo de unos 10 s;
   - aviso al teléfono cuando termina una respuesta diferida;
   - el motivo del error en el registro, una sola línea;
   - un mensaje claro si el dictado sale vacío.
8. **Investigaciones** (`investigar.mjs:138`, `index.mjs`): igualar el límite a 5 minutos y, al arrancar, marcar como error las que quedaron a medias.
9. **Sondeo:** en Spotify, el motivo real en el registro y una espera escalonada (backoff) al arrancar. El lanzador de la TV deja de sondear cada 350 ms.

**Prioridad baja**
10. `unhandledRejection` con el error real (`index.mjs:39`), caché de GPU única (`sistema.mjs:234`) y la cola de PowerShell separada por monitor.

## Fase C · Arreglos de la revisión (web)
**Prioridad alta**
1. **Botones de Aprendizaje que siempre fallan:** «Quitar» y «Vaciar lista» (`AjustesCasita.svelte:75,80`) usan DELETE sin JSON, y el servidor responde 403. Se cambian a `del()` (`web/lib/api.svelte.js`).
2. **El orbe cancela todo.** Si Casita está pensando o hablando, tocarlo detiene y calla. Además:
   - límites de tiempo con `AbortSignal.timeout`: unos 90 s para preguntar, 30 s para transcribir y 15 s por fragmento de voz;
   - hoy, sin teclado abierto, no hay forma de cortar un «Pensando…» eterno.
3. **Al volver de la pantalla bloqueada:** callar al ocultar la app y, al volver, recargar el historial si quedó un error o una pregunta sin respuesta. Hoy se pierde la respuesta y sale un «¿Tailscale?» falso.
4. **Orbe trabado en «Te escucho…»:** `pararGrabar()` llama a `escuchando(false)` también cuando se suelta antes de que abra el micrófono.
5. **Voz en el iPhone:** desbloquear el audio en `pointerup` (`pulsoAlto`), no en `pointerdown`. En iOS, el primer toque no cuenta como gesto para el audio.

**Prioridad media**
6. Guardar el modo Auto/Rápido/Profundo (`chat.mode`).
7. Transcripción con límite de tiempo y sin pisarse con una grabación nueva.
8. **A 390 px:** la fila de botones se parte en dos líneas o la pastilla queda solo como ícono, y el área de la respuesta bajo el orbe tiene scroll. Hoy las tarjetas de gastos se cortan arriba.
9. **Tarjetas resueltas:** «Cancelar», «Descartar» y las elecciones se guardan en el servidor, así no reaparecen al volver con el botón de confirmar (riesgo de registrar dos veces).
10. **Voz con la pantalla bloqueada:** «Hablando…» no se queda pegado y la voz del servidor no sigue con el siguiente fragmento en segundo plano.
11. **En el iPhone, el micrófono de Inicio lleva a la pestaña Casita**, donde funciona Whisper. Además se precalienta el modelo con `/api/assistant/warm` junto a `/api/voz/preparar`.
12. **Límite de voz del servidor:** 30 por minuto en total se agota fácil. Se separa el límite de transcribir del de leer en voz alta.

**Prioridad baja**
- **«Volver a preguntar»:** que no deje la pregunta duplicada.
- **Carga de pantallas:** las importaciones diferidas tienen un camino de error; un sondeo de investigación no se duplica.
- **Botones de al menos 44 px:** la X de gastos, 👍/👎, «Editar» y «Quitar».
- **Orbe:** a unos 30 fps en reposo y en pausa con una hoja abierta (gasta batería).
- **Música:** el sondeo deja de correr cada segundo al final de la canción.
- **Código muerto:** se borra `MOSTRAR_SUGERENCIAS`.

## Reparto
- **Codex** (servidor y pruebas):
  - A1, A2 y A3 en el servidor, el generador y el clasificador;
  - toda la fase B;
  - las paráfrasis con GPT-6 Luna.
- **Claude, agente web:** la fase C, la aprobación de frases en «Aprendizaje» y el informe de cobertura en Estado.
- **Yo:**
  - escribo las listas de sinónimos, panameñismos y errores de Whisper (A1);
  - reviso las paráfrasis (que no traigan datos de la casa);
  - integro, verifico y te aviso para reiniciar.
- **Orden y tandas:**
  1. Fase 0 (interruptor apagado y reglas mudadas), con B1–B5 y C1–C5;
  2. A1 y A2, con A5 midiendo antes y después;
  3. A3 y A4, con la semana de prueba sin Ollama y luego el borrado de su código;
  4. el resto de B y C.
  Como máximo 1 Codex y 1 agente web a la vez, por la memoria de la PC.

## Verificación
- **Antes y después:** `node scripts/evaluar-asistente.mjs --corpus` mide la cobertura por intención, cuántas frases van al respaldo y cuántas acciones se inventan.
- **Siempre:** `npm test`, `npm run build` y `npm run wiki:lint`.
- **Pruebas con el registro:**
  - después de «Reiniciar Casita», hacer una pregunta abierta y enseguida dictar por voz: no debe salir «gpu-ocupada»;
  - en el registro no debe aparecer «se ignora qwen3:4b»;
  - con el interruptor de Ollama apagado, `ollama ps` está vacío y la tarjeta gráfica queda libre;
  - dos preguntas abiertas seguidas responden una por Haiku y otra por Luna, y el registro muestra cuál respondió.
- **Pruebas en el iPhone:**
  - «la canción el Sonidito», «pon Hijos de la Luna en la eco», «ponme algo pa' bailar en la Echo de Stephany» y «¿me pones el aire en 22, porfa?»;
  - Siri con «pon El Sonidito en la Echo».
