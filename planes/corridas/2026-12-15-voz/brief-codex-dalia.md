# Brief · Codex · voz Dalia

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-voz/REGLAS.md`. Solo `server/**` y `tests/**`. Reserva en `docs/agentes/TABLERO.md` como «Codex · Dalia». Español.

## Contexto
Gabriel eligió la voz **Dalia** (voz natural de Microsoft, es-MX, mujer). Kokoro y Piper ya se **borraron** de `herramientas/voz/` (no existen `piper/` ni `voces/`). Dalia ya está instalada y registrada en SAPI 5 (64 bits) mediante NaturalVoiceSAPIAdapter, solo con voces locales:
```powershell
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Dalia'); $s.Rate = 0   # -10..10
$s.SetOutputToWaveFile('<salida.wav>'); $s.Speak('<texto>'); $s.Dispose()
```
Probado: 15 s de audio en 0,66 s.

## Casillas
- [ ] En `server/voz.mjs`, quita Piper (catálogo, rutas, `--length_scale`) y usa Dalia por SAPI: `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command <script fijo>`. El **texto va por stdin** en UTF-8 (nunca interpolado en el script ni en argumentos) y la ruta del wav temporal y el `Rate` van como argumentos validados. Luego ffmpeg → mp3 64 kbps como hoy. Tiempo máx. 20 s y temporales siempre borrados.
- [ ] Disponibilidad: comprobar una vez (y en caché 10 min) que `Microsoft Dalia` está entre las voces instaladas. Si no está (por ejemplo, tras una actualización de Windows que rompa el puente), `estado().voz = false` y la web usa la voz del aparato; deja un aviso en el log una sola vez.
- [ ] Ajustes: `voz:modelo` acepta `'dalia'` (por defecto si está disponible) o `'navegador'`. `voz:velocidad` de 0,5 a 2 se convierte a `Rate` (1 → 0; 2 → +10; 0,5 → −5, redondeado y acotado). `GET /api/voz/voces` lista `[{modelo:'dalia', nombre:'Dalia · México'}, {modelo:'navegador', nombre:'Voz del aparato'}]` con la elegida y la velocidad.
- [ ] Opcional si es sencillo: un proceso de PowerShell persistente para no pagar el arranque en cada frase, que se reinicie si se cae. Si complica, déjalo por llamada.
- [ ] Actualiza `tests/voz.test.mjs` con `run` falso: estado con y sin Dalia, texto por stdin (no en argumentos), conversión de velocidad a Rate, caché y temporales.

## Verificación
`npm test` y `npm run wiki:lint`. Prueba real fuera de `npm test` con un `node -e` que llame a `decir()` y mida el tiempo. Marca `items-codex-dalia.md`, anota en `bitacora.md`, borra tu reserva. No reinicies la app ni uses el puerto 4300.
