---
titulo: Corrida 2026-12-15 · voz de Casita y modo Enfoque por defecto
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · voz y Enfoque

Gabriel quiere una voz femenina más natural, hablarle a Casita con un botón y que el modo Enfoque sea la vista por defecto. Antes, lee `docs/agentes/REGLAS.md`.

## Agentes
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Claude · web | Enfoque por defecto y mejorado, selector de voz, botón «mantén para hablar» | Solo `web/**` |
| Codex · voz | [brief-codex-servidor.md](brief-codex-servidor.md) | `server/**`, `tests/**` |

## Contratos (la web los usa con respaldo si no existen)
- `GET /api/voz/estado` → `{ transcribir: bool, voz: bool, nombreVoz: string|null }`. Si falla o da 404, la web asume `{ transcribir:false, voz:false }`.
- `POST /api/voz/transcribir` con el audio grabado en el cuerpo (`Content-Type` del `MediaRecorder`, máx. 60 s y 5 MB) → `{ texto }`. Se transcribe en esta PC; el audio no se guarda.
- `POST /api/voz/decir { texto }` → audio (`audio/mpeg` o `audio/wav`). Se genera en esta PC. Si falla, la web usa la voz del navegador.

## Reglas
- Audio y texto se procesan solo en esta PC: nada a servicios de voz externos.
- No se toca `data/`, `.env` ni `.secrets`. Nada de commit, push ni git destructivo. No se reinicia la app.
