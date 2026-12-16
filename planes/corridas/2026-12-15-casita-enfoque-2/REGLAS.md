---
titulo: Corrida 2026-12-15 · Casita con orbe, ajustes y arreglos del historial
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Casita con orbe (2)

Plan aprobado por Gabriel el 15-dic tras revisar `revisiones/asistente-2026-12-15-0642.md`. Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás.

## Agentes
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · arreglos | [brief-codex-arreglos.md](brief-codex-arreglos.md) | `server/**`, `tests/**`, `scripts/evaluar-asistente.mjs` |
| Codex · fases (después de arreglos) | [brief-codex-fases.md](brief-codex-fases.md) | `server/**`, `tests/**`, `scripts/**` |
| Claude · web | [brief-claude-web.md](brief-claude-web.md) | Solo `web/**` |

## Reglas
- No se toca `data/`, `.env` ni `.secrets`. Nada de commit, push ni git destructivo. No se reinicia la app ni se usa el puerto 4300.
- Ninguna orden de la casa (música, tele, aire, Echo) va a Qwen, Groq ni Claude. Los datos de la casa solo viajan a modelos locales y solo cuando la pregunta los necesita.
- El clima solo manda coordenadas a Open-Meteo.
- Todo en español. Al terminar: [bitacora.md](bitacora.md) y borrar la fila del tablero.

## Contrato nuevo
La respuesta del asistente (`POST /api/assistant/ask` y el historial) puede traer:
```js
controles?: [{ tipo: 'pausa'|'seguir'|'siguiente'|'anterior'|'subir'|'bajar'|'entrada'|'app', label: string, text: string }]
```
Son botones rápidos que, al tocarlos, envían `text` como pregunta nueva. Van aparte de `choices` (opciones o confirmaciones). Se guardan en el historial como el resto de la respuesta.
