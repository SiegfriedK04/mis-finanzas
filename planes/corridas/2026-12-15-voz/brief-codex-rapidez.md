# Brief · Codex · voz más rápida

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-voz/REGLAS.md`. Solo `server/**` y `tests/**`. Reserva en `docs/agentes/TABLERO.md` como «Codex · rapidez». Español. Claude cambia `web/**` al mismo tiempo.

## Contexto
Gabriel nota un vacío entre enviar y oír la respuesta. Hoy cada frase de Dalia arranca un PowerShell nuevo (~0,4 s de arranque + ~0,6 s de síntesis) y cada dictado carga el modelo de Whisper desde cero (~0,9 s de carga + ~0,9 s de trabajo).

## Casillas
- [ ] **Dalia con un proceso persistente:** un solo `powershell.exe` que se queda abierto con `System.Speech` cargado y `Microsoft Dalia` elegida, y recibe pedidos por stdin (una línea JSON por pedido: texto en base64 o JSON escapado, ruta wav temporal validada, Rate) y responde una línea al terminar. Se arranca la primera vez que se usa, se reinicia solo si se cae o se cuelga (con tiempo máximo por pedido), se cierra tras 15 min sin uso y al apagar la app. Los pedidos van en cola, uno a la vez. El texto nunca va en argumentos ni se interpola en el script.
- [ ] **Whisper persistente:** usa `whisper/Release/whisper-server.exe` (mismo modelo, `-l es`, `--host 127.0.0.1`, puerto libre alto elegido por la app, sin abrirlo a la red) arrancado la primera vez que alguien dicta y cerrado tras 10 min sin uso, para no ocupar la GPU todo el día (Ollama y los juegos la usan). Envía el wav de 16 kHz por HTTP local (`/inference`, multipart con `file`, `response_format=json`, el mismo `prompt`). Si el servidor no arranca o falla, vuelve al `whisper-cli` de hoy.
- [ ] Si `sistema.gpuOcupada()` dice que hay un juego, no arranques el servidor persistente de Whisper: usa `whisper-cli` como hoy.
- [ ] Pruebas en `tests/voz.test.mjs` con procesos falsos: reutiliza el proceso, reinicio tras caída, cierre por inactividad, respaldo a la CLI, nada de texto en argumentos.

## Verificación
`npm test`, `npm run wiki:lint`. Anota en `bitacora.md`, marca `items-codex-rapidez.md` y borra la reserva. Las pruebas reales con CUDA y SAPI fallan en tu entorno aislado: no las persigas, Claude las mide fuera. No reinicies la app ni uses el puerto 4300.
