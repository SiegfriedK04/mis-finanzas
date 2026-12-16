# Brief · Codex · arreglos del historial

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-casita-enfoque-2/REGLAS.md` (contrato `controles`). Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Reserva en `docs/agentes/TABLERO.md` como «Codex · arreglos». Español. Un agente de Claude cambia `web/**` a la vez.

## Contexto: lo que falló en el iPhone (frases reales de Gabriel)
| Frase | Qué pasó | Causa |
| --- | --- | --- |
| «Ok, reproduce Crush de Freya Sky en Echo, no en el dispositivo Echo 2 de Stephanie» | Qwen dijo «estoy reproduciendo» **sin hacerlo** y agregó finanzas no pedidas | El motor no la entendió y una orden de la casa cayó al modelo. `conversar()` manda `<datos>` de finanzas en toda pregunta (`hechosGenerales`, `server/ollama-assistant.mjs:62`) |
| La misma: «ingresaste $3,600» | Es lo **previsto**; lo recibido va en ~$1,200 | `ingresos_del_mes: c.indicators.expected_income` (`ollama-assistant.mjs:69`) |
| «Casita reproduce Crush de Freya Sky en Alexa» | «No encontré una coincidencia clara» | Puntaje de pista demasiado estricto con erratas (`server/asistente/musica.mjs:236`); «en Alexa» debería preguntar en qué Echo |
| «Reproduce Crushed de Freya Skye y luego Closet de Kylie Cantral» | Sonó otra canción («yayA») | `pedidoMusical()` no separa «y luego» |
| «Baja el volumen de Alexa a 2» | «No sé a qué equipo te refieres» | Las Echo no están entre los equipos; ya existe `alexa.volume(serial, 0–100)` (`server/alexa.mjs:122`) |
| «Casita, pon HMI2» | Opciones sin sentido | Errata HMI → HDMI. Gabriel esperaba «¿Quisiste decir HDMI 2?» |
| «Quisiera un reporte de Casita» | Fue a Groq | `localPrioritaria` en `server/asistente/entender.mjs` no cubre «reporte de Casita» |
| «¿Qué dispositivos están conectados a la red?» | «¿Quisiste decir…?» | Debe responder directo |
| «Casita, komast al klima» (cómo está el clima) | Groq **inventó** el clima | No hay intención de clima actual |
| «Adiós, Casita», «No gracias» | Groq | Falta charla corta local |
| «Stephany sigue durmiendo, ¿cómo la levanto?»; rutina de ejercicio | Qwen habló del salario y de gastos | `<datos>` en todo |
| «Qué está reproduciendo ahorita en el dispositivo eco», «Dime qué estoy escuchando» | No entendió | Faltan variantes |

## Casillas
- [ ] **A1 · Sin acciones inventadas:**
  - Una orden de la casa que el motor no entendió (verbos poner, reproducir, pausar, subir, bajar, encender, apagar, cambiar o abrir, sobre música, tele, aire, Echo o Alexa) **no va a ningún modelo**. El motor responde «No entendí bien la orden» con `choices` de su mejor interpretación. Revisa `dominioCasa` en `server/ai-router.mjs`.
  - En la personalidad de Qwen y Claude: nunca afirmar que se hizo una acción.
  - `<datos>` solo si la pregunta trata de dinero, agenda o la casa (reusa `needsAppData` o similar).
  - Etiquetas `ingresos_previstos_del_mes` e `ingresos_recibidos_hasta_hoy` (`incomes_received`).
- [ ] **A2 · Música** (`musica.mjs`):
  - Erratas en título y artista con distancia de edición (Crush/Crushed, Sky/Skye, Cantral/Cantrall). Si hay una candidata clara, se pone; si no, opciones.
  - «y luego», «después», «y después»: la primera suena y el resto va a la cola.
  - Quitar «ok», «oye» y «casita» al inicio.
  - Destino con negación («en Echo, no en el Echo 2 de Stephanie»).
  - «en Alexa» o «en la Echo» con varias Echo: preguntar con botones.
  - Volumen de la Echo con escala 1–10 → 0–100 («baja el volumen de Alexa a 2», «sube la Echo»).
  - Variantes de «qué suena».
  - `controles` tras poner o pausar: pausa o seguir, siguiente, anterior.
- [ ] **A3 · Resto:**
  - HMI o HDMl → HDMI, con «¿Quisiste decir HDMI 2?» si no está claro. `controles` con las otras entradas tras cambiar la entrada o abrir una app (`server/asistente/hogar.mjs`).
  - Aire: `controles` para subir o bajar la temperatura y el ventilador.
  - Equipos de la red: respuesta directa desde `red-equipos`.
  - Reporte: cualquier frase con reporte, informe o resumen general, sin palabras de finanzas, va a `reporte_casa`.
  - Clima actual con Open-Meteo `forecast` en `server/asistente/clima.mjs` (temperatura, sensación, lluvia, máximas y mínimas de hoy y mañana), con las coordenadas de la casa. Si no hay, usa las de Ciudad de Panamá. Solo viajan coordenadas; caché de 15 min.
  - Charla corta local: adiós, gracias, no gracias, cómo estás, buenas noches.
- [ ] Agrega **todas** las frases de la tabla como casos en `scripts/evaluar-asistente.mjs` y pruebas en `tests/` (con fuentes falsas): ninguna orden de la casa llega a un modelo; sin `<datos>` en preguntas personales; ingresos previstos y recibidos bien etiquetados.

## Verificación
`npm test`, `node scripts/evaluar-asistente.mjs` (60/60 + 8/8 o más) y `npm run wiki:lint`. Marca `items-codex-arreglos.md`, anota en `bitacora.md`, borra tu reserva. No reinicies la app.
