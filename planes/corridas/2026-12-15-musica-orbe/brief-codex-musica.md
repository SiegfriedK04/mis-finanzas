# Brief · Codex · música

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-musica-orbe/REGLAS.md`. Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Casillas
- [ ] **Preguntar en cuál Echo.** Si el pedido de música no nombra un equipo:
  - con una sola Echo disponible, se usa esa;
  - con varias, Casita pregunta con `choices` y deja primero la última que se usó, marcada como `primary`.

  Aplica también cuando se elige una opción de una lista anterior («la pista 1»), si el pedido original no tenía equipo. Por Siri (`mensajeSiri`), la pregunta va en una frase («¿En cuál Echo? Di "en la Echo de Stephany" o "en la Echo Dot"»).
- [ ] **Equipo mal escuchado.** «en Ecuador», «en eco», «en el eco», «en la echo» y «en Echo Dot» se entienden como Echo, con pruebas. No debe chocar con un país real cuando la frase es de música.
- [ ] **«Pensando…» largo.** Reproduce «Pongo una canción de Pokémon en Ecuador» y «Reproduce una canción de Pokémon» con fuentes falsas. Averigua qué ruta tomaron, por ejemplo si cayeron en un modelo lento o en una espera de Spotify o Alexa sin límite.
  - Un pedido de música nunca debe ir a Ollama ni a la nube.
  - Toda llamada a Spotify o Alexa dentro de una respuesta tiene un tope de tiempo, unos 6 s, y un mensaje claro si se pasa.
  - Toda respuesta que tarde más de 4 s deja una línea en el log, sin el texto: `Asistente · <ruta> · <ms> ms`.
- [ ] **`cancion` en la respuesta**, según el contrato. Usa los datos de la búsqueda de Spotify (título, artistas y la imagen más chica que pase de 200 px) y la Echo elegida.
- [ ] **Opciones cortas:** `label` de hasta 60 caracteres con «…» y `text` completo.
- [ ] **Spotify al arrancar.** Averigua por qué sale «Música · falló la consulta de reproducción Spotify» sin leer `.env`, `.secrets` ni `data/`: solo el código y el mensaje.
  - La línea del log debe llevar el código HTTP o el motivo, nunca tokens.
  - Si es normal que no haya nada sonando (204), no lo anotes como fallo.
- [ ] Agrega las frases nuevas al evaluador.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs` y `npm run wiki:lint`. Anota en la bitácora de la corrida y borra solo tu reserva. No reinicies la app, no uses el puerto 4300 y no mandes órdenes a equipos ni a Spotify reales.
