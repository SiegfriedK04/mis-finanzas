# Brief · Codex · tanda 3 (A3 clasificador local y A4 aprendizaje)

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-15-vocabulario/REGLAS.md` (sobre todo la sección «Tanda 3») y las secciones A3 y A4 de `PLAN.md`. Solo `server/**`, `tests/**`, `scripts/**` y `conocimiento/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Objetivo
Que las frases que las reglas todavía no reconocen («pasa», «otra», «la de antes», formas nuevas de pedir cosas) las resuelva un **clasificador local**, sin GPU ni internet. Así no se van a Haiku o Luna, y Casita aprende de las frases que Gabriel aprueba.

## Casillas
- [x] **Plantillas.** `conocimiento/frases/<intencion>.json`, una por intención que ya tiene el motor (música, equipos, compras, recordatorios, gastos, pagos, agenda, clima, red, reporte, viajes, charla, avisar, abrir y las demás que existan). Cada una tiene `plantillas` con ranuras (`{cortesia}`, `{verbo}`, `{cancion}`, `{artista}`, `{equipo}`, `{categoria}`, `{monto}`, `{fecha}`…) y `ejemplos` libres.
- [x] **Paráfrasis.** Escríbelas tú, entre 30 y 60 por intención, en español de Panamá, natural y hablado:
  - incluye errores de Whisper, frases cortas («otra», «pasa», «la de antes» con contexto de música) y frases largas con relleno;
  - **sin datos reales de la casa**: ni montos, ni nombres de personas fuera de los perfiles genéricos, ni canciones de su historial;
  - usa artistas y equipos inventados o muy conocidos;
  - van en `ejemplos` y Claude las revisa después.
- [x] **Generador.** `scripts/generar-frases.mjs` combina las plantillas con el vocabulario de `conocimiento/vocabulario/normalizar.json` y deja `conocimiento/frases/corpus.json` con entre 5 000 y 20 000 frases etiquetadas. Es determinista, con semilla fija, y no usa la base de datos. Agrega `npm run frases`.
- [x] **Clasificador.** `server/asistente/clasificador.mjs`:
  - n-gramas de caracteres (3–5) sobre el texto ya normalizado, con TF-IDF, similitud coseno y k vecinos más cercanos;
  - el índice se arma al arrancar desde `corpus.json`, más los ejemplos aprobados (tabla de abajo), más `ai_ejemplo`;
  - debe tardar menos de 2 s en armarse y menos de 15 ms por frase en esta PC, y no ocupar más de unos 80 MB.
  - **Dónde entra:** en `ai-router` y en el motor, **solo cuando las reglas no resolvieron y antes del respaldo**. Según la confianza:
    - **Alta** (umbral calibrado con el corpus): reescribe la frase en la forma canónica de esa intención y la pasa otra vez por las reglas para sacar los datos (canción, equipo, monto). Si las reglas siguen sin poder, cae a «media».
    - **Media:** «¿Quisiste decir…?» con 2–3 opciones, usando `aprendizaje.mjs › sugerencias`.
    - **Baja, pero hablando de la casa** (equipos, música, dinero, agenda, según el vocabulario de entidades): pide aclarar y **nunca** va al modelo.
    - **Baja y abierta:** respaldo alternado Haiku/Luna, como hoy.
  - **Contexto:** «pasa», «otra», «la siguiente», «más bajo» y similares se resuelven como control de música si en los últimos 10 minutos hubo música en ese perfil (o como control del equipo que se usó último), y si no, se pregunta. Resuelve las 36 frases que todavía van al respaldo.
- [x] **A4, propuestas.** Tabla `ai_vocab_propuesta(id, profile, texto, intencion, origen, confianza, estado, creada, resuelta)`:
  - **`origen='respaldo'`:** la frase fue al respaldo, pero el clasificador tenía confianza media o alta en una intención de la casa.
  - **`origen='quisiste'`:** se eligió una opción de «¿Quisiste decir…?».
  - **`origen='pulgar'`:** 👎 con comentario, y el clasificador sugiere una intención.
  - **`origen='codex'`:** propuestas de `conocimiento/vocabulario/propuestas/*.json`, archivos que Claude o Codex escriben a partir de una revisión exportada. Se importan al arrancar, sin duplicados.
  - Sin texto duplicado por perfil, con un tope de 300 pendientes y limpieza automática a los 60 días.
  - Al **aprobar**, la frase entra al índice del clasificador como ejemplo de esa intención para todos los perfiles (es vocabulario, no datos). Al **rechazar**, no se vuelve a proponer.
- [x] **Rutas, solo para el administrador** (si no, 403), con el contrato de la sección «Tanda 3» de las reglas:
  - `GET /api/asistente/propuestas?estado=pendiente`;
  - `POST /api/asistente/propuestas/:id` con `{accion:'aprobar'|'rechazar', intencion?}`; con `intencion` se puede corregir la etiqueta;
  - `GET /api/asistente/cobertura`.
- [x] **Cobertura.** Cada lunes, en el reporte semanal que ya existe, y al pedirla con `GET /api/asistente/cobertura`, se calcula:
  - el % del corpus resuelto (en caché por versión del corpus);
  - cuántas preguntas reales de la semana resolvieron las reglas, el clasificador y el respaldo, **solo como conteos, sin texto**.
- [x] **Evaluador.** `--corpus` también informa cuánto resuelve el clasificador. Deja fuera de su índice el 20 % del corpus (partición fija) y mide sobre esa parte para no hacer trampa. **Metas:**
  - ≥ 99 % del corpus sin respaldo;
  - en la parte reservada, ≥ 95 % de la intención correcta con confianza alta o media;
  - 0 acciones inventadas;
  - 100 % de las cotidianas.
- [x] **Pruebas:** umbrales, contexto de música, propuestas (aprobar, rechazar, sin duplicados), rutas con 403 y rendimiento (índice < 2 s y < 15 ms por frase, con una tolerancia amplia en las pruebas).

## Verificación
Corre `npm run frases`, `npm test`, `node scripts/evaluar-asistente.mjs`, `node scripts/evaluar-asistente.mjs --corpus` y `npm run wiki:lint`. Marca `items-codex-t3.md`, anota en la bitácora las metas medidas y borra solo tu reserva. No reinicies la app, no uses el puerto 4300, no llames modelos reales, no toques `web/` y no leas `revisiones/` ni `data/`.
