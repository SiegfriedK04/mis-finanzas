---
titulo: Bitácora · corrida 2026-12-15 Enfoque y reporte
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora · corrida Enfoque y reporte

- 2026-12-15 05:38 · Codex · servidor · Separé el reporte local del financiero y lo excluí del historial enviado a modelos. Servidor, red y vigilancia respetan el acceso de administrador. Los reinicios son solicitudes auditadas y se indica la recuperación del vigilante si consta. AdGuard usa la última lectura de esta sesión. Agregué controles, respaldo de Alexa, selección por título, artista y popularidad, opciones ante dudas y cola. Limité los avisos repetidos de ThinQ y Ollama. Pasaron 602 pruebas, el evaluador (60/60 y 8/8) y wiki:lint (0 errores y 0 avisos). Las frases nuevas están en tests. No llegó `consultas.md`. Queda probar con el iPhone y los equipos reales tras la integración. No reinicié la app.

- 2026-12-15 05:30 · Claude · Corrida creada a partir de lo que Gabriel probó en el iPhone. Se lanzan Codex · servidor y Claude · web.
- 2026-12-15 · Claude · web · Hecho: orbe grande y pegajoso (sin avatar), modo Enfoque (`Asistente.svelte`, se recuerda en `localStorage`), sugerencias escondidas (`MOSTRAR_SUGERENCIAS` en `chat.svelte.js`), «Datos usados» y ruta con interruptor, menú de ajustes en grupos (Vista, Voz, Respuestas, Conversación, Administración), voz desbloqueada en iOS con `voiceschanged` y «Probar voz», y «Escuchar después» en `ListaDetalle.svelte` y en los resultados de búsqueda. `npm run build` y `npm test` (594) pasan. Pendiente: probarlo en el iPhone real; Enfoque no se añadió al chat flotante.
- 2026-12-15 · Claude · web · Botón «Preparar revisión» en Administración (`Asistente.svelte`), con error amable si la ruta aún no existe.
- 2026-12-15 05:55 · Claude · Revisión e integración: amplié las frases del reporte («el reporte», «dame el reporte de hoy», «cómo está la casa»; «reporte de gastos» sigue en finanzas), conecté `POST /api/assistant/revision` (`server/asistente/revision.mjs`, solo administrador, archivo en `revisiones/` ignorado por git, montos tapados) y su prueba. 604/604 pruebas, evaluador 60/60 + 8/8, build y wiki:lint. Corrida cerrada; falta reiniciar y probar en el iPhone.
