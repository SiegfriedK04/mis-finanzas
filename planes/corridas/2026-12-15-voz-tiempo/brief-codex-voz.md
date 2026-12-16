# Brief · Codex · voz

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-voz-tiempo/REGLAS.md`. Solo `server/**` y `tests/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Casillas
- [ ] **Registro.** Cada fallo de `transcribir` deja en el log una sola línea, sin el texto ni el audio:
  `Voz · <paso> · <ms> ms · <motivo>`.
  - Pasos: ffmpeg, servidor, cli-gpu y cli-cpu.
  - Motivos: gpu-ocupada, arranque, tiempo, salida o error.

  Una línea por fallo, sin repetir en bucle.
- [ ] **Arranque en frío.** Si el servidor de Whisper no está activo, la primera inferencia tiene más margen: hasta 15 s para frases cortas, sin pasarse del límite total.
- [ ] **Respaldo realista.** El paso por CPU solo se intenta si queda tiempo para la duración del audio: unos 4 s de proceso por cada segundo de audio, más 3 s.
  - Si no alcanza, responde un 503 claro: «La PC está ocupada y no pude entenderte a tiempo. Intenta de nuevo.»
  - Si la causa fue la GPU ocupada (por un juego), lo dice: «La tarjeta gráfica está ocupada (¿un juego abierto?). Intenta de nuevo o escribe.»
- [ ] **`POST /api/voz/preparar`**, según el contrato de la corrida. Carga Whisper (el servidor persistente de `voz-procesos.mjs`) sin inferir nada.
  - Respeta `gpuOcupada` y el cierre por inactividad que ya existe.
  - Nunca arranca Whisper si está activo el modo juego.
- [ ] **Pruebas** con procesos falsos:
  - el log por paso;
  - el margen en frío;
  - que no se intenta CPU cuando no alcanza;
  - los dos mensajes 503;
  - `preparar` hace una sola carga aunque lo llamen dos veces y no hace nada con la GPU ocupada;
  - el límite por minuto.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs` y `npm run wiki:lint`. Anota en la bitácora de la corrida y borra tu reserva. No reinicies la app, no uses el puerto 4300 y no grabes ni envíes audio real.
