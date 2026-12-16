# Brief · Codex · «El Sonidito»

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-musica-orbe/REGLAS.md`. Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Lo que pasó tras el reinicio de las 11:34
1. **Siri.** Gabriel usó el atajo «Casita» y Siri dijo «Ocurrió un error». No hay ninguna línea `Atajo dictado …` en `casita-hub.log` después de las 11:34.
2. **«la canción el Sonidito».** El motor la manda al respaldo; se reproduce con `scripts/evaluar-asistente.mjs`. El modelo contestó, inventando, «Gabriel, he seleccionado la canción «El Sonidito» para que suene en tu dispositivo principal.», con una nota de advertencia. En la Echo seguía sonando otra canción.
3. **«Reproduce la canción El Sonidito»** desde la app. La pantalla mostró solo la pregunta: sin respuesta, sin error y sin «Pensando…».
4. El registro solo tiene `Voz · servidor · 0 ms · gpu-ocupada`.

## Casillas
- [ ] **Música sin verbo.** «la canción X», «canción X», «X en la Echo», «el sonidito» después de hablar de música, y «pon el sonidito» llegan al motor de música, nunca al respaldo. Con pruebas.
- [ ] **Ninguna acción inventada.** Si la respuesta de un modelo de respaldo dice que hizo algo en la casa sin haberlo hecho («he seleccionado», «puse», «reproduje», «encendí», «apagué», «para que suene»…), se reemplaza por una respuesta honesta del motor: «No pude ponerla. Dime "pon <canción> en la Echo…"». Es un filtro a la salida del router, con pruebas.
- [ ] **Atajo de Siri a prueba de fallos.**
  - `/api/ingest/dictado` responde siempre 200 con `message`, aunque algo falle por dentro. Solo una llave inválida da 401.
  - Si la respuesta tardaría más de unos 20 s, contesta «Sigo en eso; te aviso en la app.» y deja que termine en segundo plano.
  - Cada llamada deja su línea `Atajo dictado · <dispositivo> · <código> · <ms> ms`, también cuando falla. Si hay excepción, agrega `· error <nombre>`, sin el texto.
- [ ] **Errores del asistente en el registro.** Todo 4xx o 5xx de `/api/assistant/ask` deja una línea `Asistente · error <código> · <ruta> · <ms> ms`, sin el texto de la pregunta.
- [ ] **Caso 3.** Con fuentes falsas que tarden o fallen, por ejemplo una búsqueda de Spotify que tira una excepción o un Alexa colgado, comprueba que `/api/assistant/ask` siempre devuelve una respuesta o un error con mensaje, y que nunca guarda en el historial la pregunta sin respuesta.
- [ ] Agrega las frases nuevas al evaluador.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs` y `npm run wiki:lint`. Anota en la bitácora y borra solo tu reserva. No reinicies la app, no uses el puerto 4300 y no mandes órdenes reales.
