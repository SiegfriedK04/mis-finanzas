---
titulo: Corrida 2026-12-15 · Tiempo de la voz
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Tiempo de la voz

Gabriel le habló al orbe para poner una canción en la Echo de Stephany. La app mostró «Se agotó el tiempo para procesar la voz.» (504 de `server/voz.mjs`). El registro no dice en qué paso falló, porque esos errores no se anotan. Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás.

| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · voz | [brief](brief-codex-voz.md) | `server/**`, `tests/**` |
| Claude | Web: precalentar al grabar y «Reintentar» | `web/**` |

## Contrato
- `POST /api/voz/preparar` responde 204 enseguida, sin cuerpo.
  - Con sesión iniciada, prepara Whisper en segundo plano solo si no está activo y la GPU no está ocupada; en cualquier otro caso no hace nada.
  - Límite de 10 por minuto por perfil; si lo pasa, también responde 204.
- La web lo llama al empezar a grabar, sin esperar la respuesta.

## Medido en la PC (15-dic, 11:00)
- `whisper-cli` en GPU con una frase de unos 6 s tarda 2,0 s, en frío y en caliente.
- En CPU (`-ng -t 6`), la misma frase tarda 23,1 s.
- Hoy, si la GPU falla a los 7 s, el respaldo por CPU no alcanza dentro del límite de 30 s.
