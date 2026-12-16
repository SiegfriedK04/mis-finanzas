---
titulo: Corrida 2026-12-15 · Casita lista para la presentación
estado: activo
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Casita lista para la presentación

Gabriel presenta Casita mañana, fuera de casa, desde el iPhone y otra computadora por Tailscale. Va a mostrar el orbe y la voz, Hogar y música, Finanzas, Compras, Agenda y Proyectos. Pidió que no fallen botones ni comunicaciones. Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás.

Base: la revisión `revisiones/asistente-2026-12-15-1833.md` (lo que Gabriel le dijo a Casita por voz) y dos auditorías de solo lectura (web y servidor). **Gabriel reinició y los problemas siguieron:** son reales con el código actual. `verificar-revision.mjs` (en esta carpeta) pasa las frases por el motor con una casa simulada; úsalo antes y después.

| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · tanda 0 | [brief](brief-codex-tanda0.md) | `server/**`, `tests/**`, `scripts/evaluar-asistente.mjs` |
| Codex · tanda A | [brief](brief-codex-tandaA.md) | `server/**`, `tests/**`, `iniciar.cmd` |
| Codex · tanda B | [brief](brief-codex-tandaB.md) | `server/**`, `tests/**` |
| Claude · web | [brief](brief-web.md) | `web/**` |

Los tres encargos de Codex corren uno tras otro, nunca a la vez. El agente web corre en paralelo.

## Contrato servidor ↔ web
1. **Orden a un equipo que falla.** `POST /api/devices/action` y la confirmación del asistente responden **502** con `{ error: '<mensaje en español para mostrar>', detalle }` cuando ThinQ o webOS devuelven `ok:false`. Nunca 200 con `ok:false`. La web muestra `error` y no actualiza la tarjeta.
2. **Agenda acotada.** `GET /api/agenda?from=AAAA-MM-DD&to=AAAA-MM-DD` ya existe. La web pide de hoy a hoy+7 para el contador de alertas.
3. **Sin recargas por música y voz.** El servidor deja de anunciar `cambio` tras `/api/assistant/warm`, `/api/assistant/ask`, `/api/assistant/feedback`, `/api/alexa/*` y `/api/spotify/*`. La web no depende de ese anuncio para refrescar la música: ya lo hace por su cuenta.
4. **Foto vieja de equipos.** Si LG limita las consultas (1314/1306), `/api/home/devices` y el resumen siguen respondiendo 200 con la última foto y `{ stale: true, aviso: '<texto>' }`. La web, si ve `stale`, muestra el aviso pequeño («Datos de hace un momento; LG está saturado») sin bloquear botones.
5. **Carátula de Casita.** Las respuestas de música del asistente ya traen la canción (título, artista, imagen). La web abre `PantallaCancion` con esos datos; no hace falta ruta nueva.

## Verificación de la corrida
`npm test`, `npm run build`, `npm run wiki:lint`, `node scripts/evaluar-asistente.mjs` (cotidianas sin bajar, corpus sin bajar) y `node planes/corridas/2026-12-15-demo/verificar-revision.mjs`. Nadie reinicia la app ni usa el puerto 4300: el reinicio lo coordina Claude con Gabriel al final.
