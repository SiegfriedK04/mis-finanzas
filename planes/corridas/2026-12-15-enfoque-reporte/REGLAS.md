---
titulo: Corrida 2026-12-15 · modo Enfoque, reporte de la casa y arreglos de música
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Enfoque, reporte y música

Arreglos que pidió Gabriel tras probar en el iPhone la tarde del 15-dic. Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás.

## Agentes
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · servidor | [brief-codex-servidor.md](brief-codex-servidor.md) | `server/**` y `tests/**` |
| Claude · web | [brief-claude-web.md](brief-claude-web.md) | Solo `web/**` |

## Reglas
- No se toca `data/`, `.env` ni `.secrets`. Nada de commit, push ni git destructivo. No se reinicia la app ni se usa el puerto 4300.
- El reporte de la casa sale del motor propio, en esta PC: sus datos nunca van a Groq, OpenRouter ni otro modelo externo.
- Nada de consultas periódicas nuevas a los equipos ni a la red: el reporte usa lo que ya se mide y consulta los equipos solo cuando alguien lo pide.
- Todo en español. Al terminar: [bitacora.md](bitacora.md) y borrar la fila del tablero.

## Contratos
No hay rutas nuevas entre los dos lados. La web usa lo que ya existe:
- `POST /api/spotify/queue { uris }` para «Escuchar después».
- El reporte llega como respuesta normal del asistente (`answer` en Markdown con secciones `**Título**` y viñetas). Puede traer `choices` con atajos («Ver la red», «Ver equipos»).

### Preparar revisión (agregado el 15-dic, a pedido de Gabriel)
- `POST /api/assistant/revision` (solo administrador) → `{ archivo: 'revisiones/asistente-AAAA-MM-DD-HHMM.md', total }`. Lo implementa Claude en el servidor cuando Codex cierre.
- Escribe, fuera de `data/`, las consultas de los últimos 14 días con 👎 (y lo que esperaba), las que el motor no entendió y las que respondió otro modelo: fecha, perfil, pregunta, ruta y un resumen corto de la respuesta con los montos tapados. `revisiones/` va en `.gitignore`.
- En la web: botón «Preparar revisión» en el grupo Administración de los ajustes del asistente.
