# Brief · Codex · etapa 3 · intérprete con IA que enseña

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-16-entender/REGLAS.md` y la capa 3 de `PLAN.md`. Solo `server/**`, `tests/**` y `scripts/**`. Las etapas 1 y 2 ya están en este árbol. Tu reserva ya está en el tablero. Todo en español.

**Decisión de Gabriel:** cuando el motor y el lector de órdenes no están seguros, una IA traduce la frase a una orden. Se alternan Claude Haiku y Codex Luna. Casita valida y ejecuta, y lo que funcionó se aprende solo.

## Casillas
- [x] **1 · `server/asistente/interprete.mjs`.**
  - **Llamada:**
    - **Claude:** `MODELO_BUSQUEDA.claude` por la CLI, reutilizando `run` de `server/ai-providers.mjs`. Usa `-p --output-format json --json-schema <esquema>`, sin herramientas y con un *system prompt* propio y corto (`--system-prompt` o equivalente, no el de Claude Code), para gastar pocos tokens.
    - **Codex:** `MODELO_BUSQUEDA.codex` con `codex exec`, `model_reasoning_effort="low"` y salida con esquema (`--output-schema`, si la versión lo trae; si no, se lee el JSON).
    - Se alternan como `ia:turno` en `ai-router.mjs`. 8 s como máximo.
  - **Entrada:**
    - la frase;
    - el estado de `dialogo.mjs` (tema, equipo, música y pregunta pendiente);
    - los últimos turnos, sin los de finanzas;
    - un catálogo compacto: equipos con atributos y valores válidos, Echo, lo que suena y las intenciones permitidas de `clasificador.intenciones`, con su nombre.
    - Nada de montos, finanzas, red, IP ni MAC.
  - **Salida (esquema):** `{ intencion, equipo, atributo, valor, cancion, artista, cola, destino, pregunta, confianza }`.
  - **Validación:**
    - la intención está en la lista, el equipo existe y el valor está en sus opciones o en su rango;
    - si algo falla, o la confianza es menor a 0,6, se responde con la `pregunta`, o con «¿Qué quisiste decir?» si no la trae.
    - La ejecución va por el mismo camino que `ordenes.mjs` o la habilidad (`habilidades[intencion]`). La IA nunca ejecuta nada. `verificarAccion` sigue activo.
  - **Lugar en `motor.mjs`:** después de `ordenes.mjs` y del clasificador. Reemplaza los casos en que hoy se devuelven `sugerencias` («¿Quisiste decir…?») o `aclararOrden`, o se manda una orden de la casa al respaldo de charla. Las preguntas abiertas que no son de la casa (recetas, chistes, viajes nuevos) siguen yendo al respaldo de charla.
  - **Sin red, sin cuota o con 8 s vencidos:** se pregunta qué quiso decir. Nunca se adivina.
- [x] **2 · Aprendizaje automático.** Si la orden interpretada se ejecutó bien y no hubo 👎 en 2 min:
  - la frase se guarda para ese perfil con `crearAprendizaje().aprender(perfil, frase, intencion, 'ia')`;
  - y, si es orden de equipo, también como plantilla (equipo, atributo y valor) que `ordenes.mjs` reconoce la próxima vez.

  Las aprendidas salen en `GET /api/asistente/aprendidas` con `origen:'ia'`. Un 👎 sobre una respuesta interpretada borra lo aprendido de esa frase.
- [x] **3 · Cuota.**
  - Cada llamada anota proveedor, ms y los tokens que devuelve la CLI (`usage`, si viene) en el registro de uso que ya existe (`log` en `ai-router.mjs`), con `module:'interprete'`.
  - Si a una cuenta le queda menos del 25 % de su ventana de 5 h (lo que ya calcula `ai-team.mjs` para el tab Equipo AI), se usa solo la otra.
  - Tope diario configurable (`interprete:tope`, 300 por defecto). Al llegar, se pregunta en vez de interpretar.
- [x] **4 · Pruebas** con la CLI simulada: JSON válido; JSON inválido; equipo inexistente; valor fuera de rango; tiempo agotado; sin red; que se alternen; que funcione el corte por cuota; que se aprenda y se olvide con 👎. Además, las frases reales que no resuelve el motor local resueltas por un intérprete simulado de respuestas fijas.
- [x] **5 · Medición real (sin reiniciar).** Un script `scripts/medir-interprete.mjs` que manda 5 frases de la revisión 21:05 al intérprete real, con la casa simulada (sin órdenes reales). Imprime latencia, tokens y lo que entendió. Córrelo una vez y pega el resultado en la bitácora.

## Primero: revisión de las 04:23 (`revisiones/asistente-2026-12-16-0423.md`), ya con la etapa 2 corriendo
Hazlo antes que el intérprete. Las frases van a `tests/frases-reales.mjs`.
- [x] **El plan de viaje no arranca.** «Casita, quiero hacer un plan para ir a Nueva York», «Casita un plan de viaje para ir a Nueva York» y «Casita, quiero ir a Nueva York» dan «¿Quisiste decir…?». Con el motor actual pasa lo mismo: está verificado con `planes/corridas/2026-12-15-demo/verificar-revision.mjs`. El `inicio` de `conversacion.mjs` exige la palabra viaje o vacaciones. Agrega «(quiero|vamos a|queremos) ir a <lugar>», «plan para ir a <lugar>» y «plan de viaje (a|para ir a) <lugar>». El destino sale de la frase.
- [x] **«No tenemos un presupuesto como tal, recomiéndame uno»**, en medio del plan, debe proponer un presupuesto con lo que ya sabe (personas, días, mes, estilo) y seguir con el plan. No debe perder el hilo.
- [x] **La investigación en internet falla siempre.** «buscar ficha <id>» responde «Estoy investigando» y después «No pude verificar los datos, los precios o las fuentes» (`server/asistente/investigar.mjs`, cerca de las líneas 25 y 214). Gabriel dice que es muy importante: el plan debe armarse con referencias reales que buscan Claude y Codex.
  - **Diagnóstico:** reproduce con la CLI real (un script en `scripts/`, sin datos de la casa), ve qué devuelve el modelo y por qué no pasa `exigir`, y corrígelo. Puede ser el formato, las fuentes, el tiempo, los permisos de búsqueda web de la CLI o el esquema.
  - **Si una parte se verifica y otra no:** se entrega lo verificado y se marca lo que falta, en vez de fallar todo.
  - Escribe la causa en la bitácora.
- [x] **«Reproduce Golden de K-Pop»** ya elige bien la canción (HUNTR/X y EJAE), pero no sonó en la Echo. En el log hay «Música · falló la consulta de reproducción Spotify (tiempo agotado)» y «(error de red)». Revisa el camino de reproducir en la Echo que no es de la cuenta (`server/asistente/musica.mjs` y `server/plazo-musica.mjs`; `server/spotify.mjs` es de solo lectura para ti):
  - si Spotify falla, ¿se intenta por Alexa?
  - ¿se avisa con honestidad si no suena?
  - Agrega una prueba.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs` (con «Frases reales X/Y» y sin acciones inventadas) y `npm run wiki:lint`. Anota en la bitácora, bajo «Codex · etapa 3», y borra tu fila del tablero. No reinicies la app ni uses el puerto 4300.
