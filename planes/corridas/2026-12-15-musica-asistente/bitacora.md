---
titulo: Bitácora · corrida 2026-12-15 música y asistente
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora · corrida 2026-12-15

Cada agente anota al terminar qué hizo, qué probó y qué falta.

- 2026-12-15 · Codex · arreglos · ThinQ con diagnóstico, motivos de error y ventilador según perfil. Ollama vuelve a sondear tras un 404. Las consultas de casa quedan locales salvo Profundo manual y se registra quién respondió en `ai_desconocida`. El motor maneja cola, DJ, consultas de reproducción y estado, HDMI, apps y apodos. Corregido el 500 de apodos inválidos. Pasaron 35 pruebas específicas y `npm test` (586/586), evaluador 60/60 + 8/8 y `npm run wiki:lint` sin avisos. Solo pruebas en memoria y con servicios simulados. Pendiente para integración de Claude el respaldo antes de aplicar la migración, el reinicio y la comprobación con equipos reales.

- 2026-12-15 00:19 · Codex · música · Servidor de Spotify y Alexa listo. Listas y canciones paginadas, inicio por pista o posición, repetir, aleatorio, cola y recomendaciones por artista. La caché actualiza el progreso, se registra el estado HTTP y se respeta Retry-After por cuenta. DJ por orden de voz en la Echo. Se verificaron permisos entre perfiles con simulaciones. Pasaron 44 pruebas específicas, 581 de la suite completa y la evaluación del asistente (60/60 y 8/8). Wiki pendiente por el tablero de corrida y los archivos de tareas de web y arreglos. Quedan para integración la compilación web, el reinicio por Claude y las pruebas reales de letras, cola y DJ.

- 2026-12-15 05:15 · Claude · Corrida creada con contratos en [REGLAS.md](REGLAS.md). Lanzados Codex · arreglos, Codex · música y Claude · web.
- 2026-12-15 06:00 · Claude · web · Hecho todo `web/` del brief: (1) `ListaDetalle.svelte` (canciones de `playlist-tracks`, «Cargar más», Reproducir/Aleatorio, tocar canción manda `offset`); `PonerEn` acepta `offset`, `aleatorio` y trae «DJ de Spotify» por Echo. (2) `PantallaCancion`: sin sondeo propio (lee `musica.spotify`), posición por reloj con `timestamp` y corrección suave, ajuste de letra ±0,5 s por canción, «Ampliar letra» con barra mini, aleatorio/repetir (con «1»), «Añadir parecidas» en la hoja «…», volumen y salidas pasan a la hoja en el teléfono (chip del aparato) y carátula máx. 32dvh con letra. Almacén de música: refresca al volver (`visibilitychange`, `pageshow`, `focus`) sin el retorno por `document.hidden`, ~5 s con la pantalla completa abierta (`ritmoPantalla`); `App.svelte` reconecta el EventSource si está cerrado o callado >30 s. (3) botón DJ también por Echo en `AlexaPanel`. (4) apodos en Hogar. (5) Orbe de partículas (`components/asistente/Orbe.svelte`), `chat.estado`, escritura progresiva (~1,5 s), «Leer respuestas en voz alta» y rediseño de Asistente y chat flotante (clase global `.azul-profundo`). Build sin advertencias nuevas. `npm test`: solo falla `tests/thinq.test.mjs` (apodos, de Codex · arreglos, 500 !== 400). **Falta:** revisión visual en 390 y 1280 px y probar con la Echo, Spotify y el iPhone reales (no se abrió la app en 4300); reiniciar Casita.

