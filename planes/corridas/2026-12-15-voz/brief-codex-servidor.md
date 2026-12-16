# Brief · Codex · servidor de voz

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-voz/REGLAS.md` (contratos que la web ya usa). Solo `server/**` y `tests/**`. Reserva en `docs/agentes/TABLERO.md` como «Codex · voz». Español.

## Ya instalado (no descargues nada)
En `herramientas/voz/` (ignorado por git; ruta base configurable con `VOZ_DIR`):
- `whisper/Release/whisper-cli.exe` (CUDA) y `modelos/ggml-large-v3-turbo-q5_0.bin`. Probado: `whisper-cli -m <modelo> -l es -nt -np -f <wav16k>` imprime el texto en stdout en ~2 s.
- `ffmpeg/ffmpeg.exe`. El iPhone graba `audio/mp4` (AAC); whisper necesita WAV: `ffmpeg -loglevel error -y -i <entrada> -ar 16000 -ac 1 -c:a pcm_s16le <salida.wav>`. Probado con m4a.
- `piper/piper.exe` y voces en `voces/`: `es_MX-claude-high.onnx` (por defecto) y `es_AR-daniela-high.onnx`. Uso: texto por stdin, `piper -m <voz.onnx> -f <salida.wav>` (opcional `--length_scale`). `es_ES-sharvard-medium` falla con palabras en inglés: no la ofrezcas.

## Casillas
- [ ] `server/voz.mjs` con `createVoz({ dir, run, now, store })` inyectable (en pruebas, `run` falso; nada de binarios reales en `npm test`).
- [ ] `GET /api/voz/estado` → `{ transcribir, voz, nombreVoz }` según existan los archivos.
- [ ] `POST /api/voz/transcribir`: cuerpo crudo (no JSON), máx. 5 MB, `Content-Type` `audio/*` o `video/mp4`. Archivo temporal en `os.tmpdir()` con nombre aleatorio, ffmpeg → wav → whisper; **borra los temporales siempre** (también si falla). Tiempo máx. 30 s. Una transcripción a la vez (cola). Pasa a whisper un `--prompt` corto con vocabulario de la casa (Casita, nombres y apodos de los equipos, Spotify, Echo) para que acierte los nombres. Responde `{ texto }`; si no se oyó nada, `{ texto: '' }`. El audio nunca se guarda ni sale de la PC.
- [ ] `POST /api/voz/decir { texto }` → `audio/mpeg` (piper → wav → ffmpeg a mp3 de 64 kbps). Máx. 1500 caracteres. Limpia el texto para hablarlo: sin Markdown ni emojis ni enlaces; «$1,234.50» → «1234 dólares con 50», «24 °C» → «24 grados», «%» → «por ciento», «B/.» → «balboas». Caché en memoria de las últimas 30 frases (por hash de voz + texto). Tiempo máx. 30 s.
- [ ] Voz elegida: ajuste `voz:modelo` (por defecto `es_MX-claude-high`) y velocidad `voz:velocidad` (`length_scale`, por defecto 1). `GET /api/voz/voces` (lista con nombre amable: «Claude · México», «Daniela · Argentina») y `PUT /api/voz/ajustes { modelo, velocidad }` solo para el administrador.
- [ ] Permisos: cualquier perfil con sesión puede transcribir y oír; límite simple de 30 peticiones por minuto por perfil. Revisa cómo `api.mjs` protege los POST (origen, CSRF) y que la ruta de audio crudo pase por las mismas protecciones.
- [ ] Pruebas `tests/voz.test.mjs`: estado con y sin archivos, límite de tamaño, temporales borrados tras éxito y error, limpieza del texto hablado, caché, permisos del ajuste.

## Verificación
`npm test`, `npm run wiki:lint`. Además, una prueba manual real fuera de `npm test` (un script en el scratchpad o `node -e`), que use los binarios con `herramientas/voz/muestras/iphone.m4a` y diga cuánto tardó. No reinicies la app ni uses el puerto 4300. Marca `items-codex-servidor.md`, anota en `bitacora.md`, borra tu reserva.
