# Brief · Codex · arreglos de la revisión de las 13:29

Lee `docs/agentes/REGLAS.md` y las reglas de esta corrida. Solo `server/**`, `tests/**`, `scripts/evaluar-asistente.mjs` y `conocimiento/vocabulario/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español. **No leas `revisiones/`**: Claude ya copió abajo lo necesario, con los montos tapados.

## Lo que falló después del reinicio (perfiles owner y member)
| Lo que se dijo | Lo que respondió | Lo que se esperaba |
| --- | --- | --- |
| «ponme una canción de Freya Sky y luego de eso ponme Closet de Kylie Cantrell» | «No encontré una coincidencia clara. ¿Cuál quieres?» | Poner una canción de Freya Skye y dejar «Closet» de Kylie Cantrall en cola |
| «Reproduce una canción de Freya Sky y luego una canción de Kyle Cantrat» | Lo mismo | «¡Claro! Encontré estas de Freya Skye, ¿cuál pongo?» o poner su canción más popular |
| «Elijo la pista 1» / «Elijo la pista 2» | Lo mismo otra vez, con opciones de **otra artista** | Que elija la opción 1 o 2 de la lista anterior. Perdió a Kylie Cantrall, que ya había detectado |
| «No me gusta ninguna de esas canciones. Ponme una canción de Freya Sky.» | «No entendí bien la orden.» | Otras canciones de esa artista |
| «Con una canción de Freya Sky» | «Ahora no puedo responder eso…» | Igual que arriba |
| «¿Cuánto me sale un viaje de una semana a Bogotá con mi pareja con el salario que ya tenemos registrado?» | Codex, genérico | El plan de viaje de la fase 5 (investigación con Haiku/Luna), con destino, 7 días y 2 personas ya llenos, y el presupuesto cruzado con las finanzas en la PC |
| «Estima un presupuesto de una semana en Bogotá para dos personas» | «¿Quisiste decir…?» | Lo mismo |
| «Estoy muy bien, gracias.» | Claude, con una lista larga de lo que sabe hacer | Charla corta y local: «¡Me alegra! ¿En qué te ayudo?» |
| «Llamar a Gabriel», «Casita, llama a Gabriel» y «Jamal e Stefani» (Whisper por «llama a Stephany») | Codex o Claude: «No puedo hacer llamadas…» | Ver la casilla 5 |

Además, el registro muestra muchas líneas `Música · falló la consulta de reproducción Spotify (error de red)` seguidas. Desde la PC, `accounts.spotify.com` responde 200.

## Casillas
- [ ] **1. Música por artista.**
  - «una canción de X», «algo de X», «música de X», «ponme a X», «con una canción de X» y «otra de X» ponen una canción de la artista.
  - La artista se busca con `type=artist` en Spotify, que tolera erratas («Freya Sky» → Freya Skye, «Kyle Cantrat» o «Kylie Cantrell» → Kylie Cantrall). Se acepta la primera si se parece lo suficiente (entidades.mjs).
  - Se pone una de sus canciones más escuchadas, sin repetir la última que sonó. Si hay dudas, se ofrecen 3 opciones **de esa artista**.
  - «X y luego (de eso) Y» funciona con artistas y con canciones en cualquiera de las dos partes.
- [ ] **2. Elegir por voz.** Las opciones que se ofrecen quedan guardadas por perfil durante unos 10 minutos, con su contexto (artista, Echo y lo que falta poner en cola).
  - Estas frases eligen de esa lista: «la 1», «la pista 2», «elijo la primera», «la segunda», «esa», «la última» y el título o parte del título.
  - «Ninguna», «no me gusta ninguna» u «otras» ofrecen otras 3 de la misma artista o búsqueda.
  - Al elegir, sigue pendiente lo que venía después del «y luego».
- [ ] **3. Respuestas naturales para la música:**
  - «¡Claro! Encontré estas de Kylie Cantrall. ¿Cuál pongo?»;
  - «Listo: suena «Crushed» de Freya Skye en la Echo de Stephany. Después viene «Closet».»;
  - nunca «No encontré una coincidencia clara» si hay opciones.
- [ ] **4. Charla local.** «¿Cómo estás?», «¿qué tal?», «estoy bien, gracias», «bien, ¿y tú?», «gracias», «de nada», «buenos días/tardes/noches», «te quiero», «jaja» y similares se responden en el motor: cortas, variadas y con el nombre de quien habla.
  - Además, las instrucciones del respaldo Haiku/Luna piden **respuestas breves (2–3 frases) sin listar lo que Casita sabe hacer**, salvo que se lo pidan.
- [ ] **5. «Llama a X» o «avísale a X».** Casita no hace llamadas. Con el nombre o apodo de un perfil de la casa:
  - manda un **aviso al teléfono** de esa persona («Stephany te está buscando»), con el sistema de avisos que ya existe;
  - si la otra persona tiene una Echo asignada y Alexa está conectada, además lo **anuncia** en esa Echo con `alexa.say(serial, texto, true)`;
  - responde: «Le avisé a Gabriel en su teléfono (y en su Echo).»
  - Los errores de Whisper «jamal e», «llamal e» y «yamá a» → «llama a» van al JSON, **solo** cuando los sigue un nombre de perfil.
- [ ] **6. Viajes y presupuestos.** Las frases de la tabla arrancan el plan de viaje de la fase 5, con destino, días y personas tomados de la frase. Otros ejemplos:
  - «cuánto cuesta/sale un viaje a X»;
  - «presupuesto para ir a X»;
  - «cuánto necesito para X días en Y»;
  - «estima un presupuesto…».
- [ ] **7. Spotify, el motivo real.** Dentro del `catch` de `request` (`spotify.mjs:99`), el registro guarda la clase del error **sin el mensaje ni la URL**:
  - `error.cause?.code` (ENOTFOUND, ECONNRESET, UND_ERR_CONNECT_TIMEOUT);
  - `redirect`, si fue `redirect: 'error'`;
  - `AbortError`.

  Si el motivo se repite, espera escalonada (backoff) para la consulta de lo que suena, de 30 s a 5 min, y una sola línea en el registro por cada racha.
- [ ] **8. Evaluador.** Agrega todas las frases de la tabla, con artistas inventados además de los reales, al conjunto cotidiano y al corpus. La meta sigue: 100 % de las cotidianas, ≥ 98 % del corpus y 0 acciones inventadas.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs`, `node scripts/evaluar-asistente.mjs --corpus` y `npm run wiki:lint`. Marca `items-codex-revision-1329.md`, anota en la bitácora y borra solo tu reserva. No reinicies la app, no uses el puerto 4300, no llames modelos reales, no mandes órdenes ni avisos reales y no toques `web/`.
