---
titulo: Corrida 2026-12-16 · Que Casita entienda lo que le dices
estado: activo
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-16 · Que Casita entienda lo que le dices

Plan aprobado por Gabriel: [PLAN.md](PLAN.md). Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás. Fuentes: `revisiones/asistente-2026-12-15-1833.md` y `revisiones/asistente-2026-12-15-2105.md` (lo que Gabriel y Stephany le dijeron a Casita por voz).

| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · etapa 1 | [brief](brief-codex-etapa1.md) | `server/**`, `tests/**`, `scripts/**`, `.gitignore` |
| Claude · web etapa 1 | [brief](brief-web-etapa1.md) | `web/**` |
| Codex · etapa 2 | [brief](brief-codex-etapa2.md) | `server/**`, `tests/**`, `scripts/**` |
| Codex · etapa 3 | [brief](brief-codex-etapa3.md) | `server/**`, `tests/**`, `scripts/**` |
| Claude · música, teléfonos y Estado | [brief](brief-claude-musica-estado.md) | `web/**`, `server/spotify.mjs`, `server/sistema.mjs`, `server/api.mjs`, `server/notify.mjs`, `server/household.mjs` |
| Claude · web dividido | [brief](brief-claude-web-dividido.md) | `web/pages/Asistente.svelte`, `web/components/**` del asistente |

Codex y el agente web corren a la vez, en archivos separados. Nadie reinicia la app ni usa el puerto 4300: el reinicio lo coordina Claude con Gabriel.

## Contrato servidor ↔ web (etapa 1)
1. **Probar Casita.** `POST /api/asistente/probar` con `{ modo: 'comprobar' | 'equipos' }`. Solo administrador. Tarda hasta 60 s. Responde:
   `{ modo, inicio, ms, foto: true|false, pasos: [{ id, nombre, ok: true|false|null, ms, detalle }] }`.
   - `comprobar`: solo lee (Alexa, Spotify, LG, TV, Whisper y Dalia) y actualiza la foto real `tests/fixtures/casa-real.json`.
   - `equipos`: además manda órdenes reversibles a los equipos reales y los deja como estaban.
   - `ok: null` = no aplica (por ejemplo, la TV apagada).
2. **Aprendidas.** `GET /api/asistente/aprendidas` → `[{ id, frase, entendio, origen: 'ia'|'eleccion'|'musica'|'like', creada }]`, solo del perfil que pregunta. `DELETE /api/asistente/aprendidas/:id` → 204.
3. **Opciones en el orbe.** Las respuestas con `choices` ya traen `[{label, text}]`. La web las muestra también en la pantalla del orbe (Enfoque).
4. **Frases por aprobar.** Desaparece de la web. El servidor deja de crear propuestas nuevas y descarta las pendientes. La ruta `/api/asistente/propuestas` puede seguir existiendo, pero queda vacía.
