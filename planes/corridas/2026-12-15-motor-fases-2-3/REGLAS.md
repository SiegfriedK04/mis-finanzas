---
titulo: Corrida 2026-12-15 · motor del asistente, fases 2 y 3 (tanda 2)
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · motor, fases 2 y 3

Tanda 2 del plan aprobado por Gabriel el 15-dic. Antes, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás. Las casillas de origen están en [asistente-acciones-y-planes](../../asistente-acciones-y-planes.md), fases 2 y 3.

## Agentes
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · motor | [brief-codex-motor.md](brief-codex-motor.md) | `server/asistente/**`, `server/ollama-assistant.mjs`, `server/ai-router.mjs`, la sección `/api/assistant/` de `server/api.mjs`, `conocimiento/**` (nuevo) y pruebas nuevas en `tests/` |
| Claude · web | [brief-claude-web.md](brief-claude-web.md) | Solo `web/**` |

## Reglas
- No se toca `data/`, `.env` ni `.secrets`. Nada de commit, push ni git destructivo. No se reinicia la app.
- Tablas nuevas con `CREATE TABLE IF NOT EXISTS`, columnas con `ADD COLUMN` idempotente. Sin migraciones que reescriban datos.
- El clima solo envía coordenadas a Open-Meteo: nunca nombres, montos ni datos de la casa.
- Todo en español. Al terminar: [bitacora.md](bitacora.md) y borrar la fila del tablero.

## Contratos
### Mensajes con id
- `POST /api/assistant/ask` agrega `messageId` (id de la fila guardada en el historial) a la respuesta.
- `GET /api/assistant/history` agrega `id` a cada mensaje del asistente.

### ¿Quisiste decir…? (fase 2)
- Con confianza media (0,45–0,7), la respuesta es `{ answer: '¿Quisiste decir…?', choices: [{ label, text, intent }], quisiste: true }`, con 2–3 opciones y la última «Otra cosa».
- La web manda la elección como hoy (`ask(choice.text)`) y además `POST /api/assistant/eleccion { frase, intent }`, que la guarda como ejemplo. Si el servidor puede guardarlo solo al recibir `text`, la ruta igual debe existir y responder `{ ok: true }`.

### Opinión (fase 2)
- `POST /api/assistant/feedback { messageId, valor: 'bien'|'mal', esperaba?: string (máx. 300) }` → `{ ok: true }`. Cada perfil solo opina sobre sus mensajes; repetirla reemplaza la anterior.
- `GET /api/assistant/history`: cada mensaje del asistente trae `feedback: 'bien'|'mal'|null`.

### Aprendizaje (fase 2, solo el administrador)
- `GET /api/assistant/aprendizaje?dias=30` → `{ total, motor, porcentajeMotor, porProveedor: { motor, local, cli, fast }, noEntendidas: [{ texto, veces, ultima }], malas: [{ pregunta, respuesta, esperaba, fecha }], deshechas: [{ texto, fecha }], respondioOtro: [{ texto, respondio, fecha }], ejemplos: number }`.
- `DELETE /api/assistant/aprendizaje/no-entendida?texto=…` la quita de la lista.

### Conversación guiada (fase 3)
Mientras se arma el plan, la respuesta trae:
```js
guia: { id, plantilla: 'viaje', titulo: 'Viaje a Nueva York', paso: 3, total: 8, pregunta: '¿Cuántos días?',
        opciones: [{ label, text }],   // también aparecen en choices
        resumen: [{ campo: 'Destino', valor: 'Nueva York' }],
        puedeCancelar: true }
```
Al final, la respuesta trae:
```js
plan: { titulo, destino, fechas: { mes, dias },
        costos: { total, moneda: 'USD', partes: [{ nombre, monto, nota? }] },
        itinerario: [{ dia, titulo, actividades: string[] }],
        clima: { mes, minC, maxC, lluviaMm, fuente } | null,
        ahorro: { mensual, meses, metaId?: null, nota },
        pendientes: string[],
        fuente: { conocimiento: 'nueva-york.json', actualizado: 'AAAA-MM-DD' } }
```
Los botones de crear (meta, proyecto con tareas, fechas, recordatorios) van en `choices` o como `action` confirmable, con el patrón de `server/asistente/acciones.mjs`.

## Verificación
- `npm test`, `node scripts/evaluar-asistente.mjs` (60/60 + 8/8), `npm run build` y `npm run wiki:lint`.
