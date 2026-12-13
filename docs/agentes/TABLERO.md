# Tablero de agentes · Casita Hub

Claude Code y Codex trabajan en la misma carpeta (`C:\Projects\Casita Hub`). Este archivo dice quién tiene qué.

## Reglas

1. Antes de editar un archivo, revisa la tabla "Reservas". Si está reservado por otro agente, no lo toques.
2. Reserva antes de empezar: agrega una fila con tu nombre, los archivos y la hora (Panamá, `AAAA-MM-DD HH:MM`).
3. Una reserva sin actualizar por **2 horas** se considera abandonada: el otro agente puede tomarla, anotándolo en "Bitácora".
4. Al terminar, borra tu fila de "Reservas" y anota en "Bitácora" qué hiciste, qué probaste y qué falta.
5. Nadie hace commit, push, PR, `git reset`, `git checkout --` ni `git stash`. Hay más de 60 cambios locales sin confirmar que deben conservarse.
6. Nunca leer ni mostrar `.env` ni el contenido de `data/`. Las pruebas usan base en memoria (`npm test`).
7. Interfaz y mensajes solo en español.

## Reservas

| Agente | Archivos | Tarea | Desde | Última señal |
| --- | --- | --- | --- | --- |
| Claude | `server/ai-router.mjs`, `server/ollama-assistant.mjs`, `server/api.mjs`, `server/index.mjs`, `server/household.mjs`, `web/**` | Asistente: chat flotante y conexión de proveedores | 2026-12-12 12:30 | 2026-12-12 12:30 |
| Codex | `server/ai-providers.mjs`, `tests/ai-providers.test.mjs` | Proveedores de IA (Groq, Cerebras, OpenRouter, Claude CLI, Codex CLI) | 2026-12-12 12:30 | 2026-12-12 12:30 |

## Contratos compartidos

**Proveedor de IA** (lo consume `server/ai-router.mjs`):

```js
{ name: 'Groq', kind: 'fast' | 'cli', available(): boolean,
  async ask({ question, history, lang, signal, month?, callMe? }) → { answer, evidence: [], recommendations: [], caveat: null|string, model } }
```

- `history`: `[{ role: 'user'|'assistant', content }]`.
- Los proveedores `fast` reciben solo `question`, `history`, `lang` y `signal`: el enrutador ya filtró los datos privados.
- `signal` aborta la llamada; al abortar se lanza un `Error` con `code: 'interrupted'`.

## Bitácora

- 2026-12-12 · Claude · Bloque 1 del asistente: enrutador con privacidad por ruta, memoria por perfil, registro de llamadas (`ai_call`), nombre preferido. 61 pruebas pasan. Respaldo `data/finanzas-respaldo-20261212-115332-asistente.db`.
