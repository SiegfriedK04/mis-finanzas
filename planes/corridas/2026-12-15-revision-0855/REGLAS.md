---
titulo: Corrida 2026-12-15 · Revisión de las 08:55
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Revisión de las 08:55

Arreglos de lo que Gabriel marcó con 👎 en `revisiones/asistente-2026-12-15-0855.md`, después del reinicio de las 07:45. Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás.

| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · revisión | [brief-codex-revision.md](brief-codex-revision.md) | `server/**`, `tests/**`, `scripts/evaluar-asistente.mjs` |

Ya hecho por Claude (en `web/`):
- la grabación se descarta al pasar la app a segundo plano;
- el texto corto bajo el orbe y la pastilla «Respuesta completa»;
- el `resumenVoz` del reporte;
- Haiku 5.5 y GPT-6 Luna en las búsquedas.

## Reglas
No se toca `data/`, `.env` ni `.secrets`. Nada de commit, push ni git destructivo. No se reinicia la app ni se usa el puerto 4300. Todo en español. Al terminar: [bitacora.md](bitacora.md) y borrar la fila del tablero.
