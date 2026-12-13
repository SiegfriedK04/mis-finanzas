# Tarea para Codex · Motor del tab "Equipo AI" (`server/ai-team.mjs`)

Trabajas en `C:\Projects\Casita Hub`. Responde en español.

## Antes de empezar

1. Lee `docs/agentes/TABLERO.md`. Tu reserva: **solo puedes crear `server/ai-team.mjs` y `tests/ai-team.test.mjs`**, y agregar tu entrada en la Bitácora. Claude conectará la API y la pantalla.
2. No hagas commit ni operaciones destructivas de git. No leas `.env`, `.secrets` ni `data/`.
3. **Nunca leas ni abras `~/.codex/auth.json`, `~/.claude/.credentials.json` ni otro archivo de credenciales.** Solo los archivos que se indican abajo.

## Qué construir

```js
export function createAiTeam({ store, root, home = os.homedir(), now = Date.now, fs = fsPromises, listProcesses, readers = {} })
// → { snapshot({ refresh = false } = {}), resets({ limit = 50 } = {}) }
```

`snapshot()` devuelve `{ checkedAt, agents: [Agent] }`, donde cada `Agent` es:

```js
{ id, name, kind: 'agente' | 'asistente', plan,          // p. ej. 'Codex', 'ChatGPT Plus'
  status: 'trabajando' | 'disponible' | 'reserva-vencida' | 'limite' | 'sin-datos' | 'apagado',
  windows: [{ id: '5h' | 'semana', label, usedPercent, resetsAt, windowMinutes }],   // vacío si no hay datos
  usageSource, usageObservedAt,                         // de dónde y cuándo salió el dato de uso
  reservation: { files: [], task, since, lastSignal, stale } | null,
  running: boolean }
```

### Agentes

1. `claude` · "Claude Code" · plan "Claude Pro". Su uso viene de `readers.claude()` (Claude la implementará). Debe devolver `{ windows, observedAt } | null`. Si no se pasa, el estado es `sin-datos`.
2. `codex` · "Codex" · plan "ChatGPT Plus". Su uso sale de las sesiones locales de Codex, como se explica abajo.
3. `ollama` · "Ollama (qwen3)" · plan "Local, sin límite" · `kind: 'asistente'`. `readers.ollama()` devuelve `{ ok }`: si es `true`, está disponible; si no, `apagado`.
4. `rapidos` · "Modelos rápidos" · `kind: 'asistente'`. `readers.fast()` devuelve los proveedores configurados (`{ groq: { configured }, ... }`). Su `plan` es la lista de los configurados, o "Sin keys". Sin keys, su estado es `sin-datos`.

### Uso de Codex (sin credenciales)

- Busca el `.jsonl` más reciente por fecha de modificación en `~/.codex/sessions/AAAA/MM/DD/`, revisando los últimos 8 días.
- Lee solo los **últimos 256 KB** del archivo y busca, de atrás hacia adelante, el último objeto `rate_limits`. Su forma real es:
  `{"primary":{"used_percent":40.0,"window_minutes":300,"resets_at":1797109950},"secondary":{"used_percent":38.0,"window_minutes":10080,"resets_at":1797654576}}`.
  `resets_at` está en segundos Unix. `primary` es la ventana de 5 h y `secondary` la semanal.
- `usageObservedAt` es la marca de tiempo de esa línea, o la fecha de modificación del archivo.
- No guardes ni devuelvas nada más de ese archivo: tiene conversaciones privadas.
- Si la ventana ya pasó (`resetsAt` < ahora), muestra `usedPercent: 0` y marca `stale: true` en esa ventana: el uso real se renovó y todavía no hay un dato nuevo.

### Reinicios registrados

- Tabla `ai_quota_snapshot(id, agent, window, used_percent, resets_at, observed)`: inserta una fila solo cuando cambia el uso o `resets_at` respecto de la última de ese agente y ventana.
- Tabla `ai_quota_reset(id, agent, window, reset_at, used_before, detected)`: registra un reinicio cuando `resets_at` avanza a una ventana nueva y la anterior ya pasó. `used_before` es el último uso visto de la ventana anterior.
- `resets()` devuelve los últimos reinicios, del más reciente al más antiguo, con un texto: "Codex · ventana de 5 h reiniciada (había usado 40 %)".

### Reservas y actividad

- Lee `docs/agentes/TABLERO.md` (dentro de `root`) y parsea la tabla bajo `## Reservas`: `| Agente | Archivos | Tarea | Desde | Última señal |`. Los archivos van entre comillas invertidas. Las fechas tienen la forma `AAAA-MM-DD HH:MM`, en hora de Panamá.
- Une las filas con el agente por nombre (`Claude` → `claude`, `Codex` → `codex`). Si un agente tiene varias filas, junta sus archivos y usa la última señal más reciente.
- `stale` es `true` si la última señal tiene más de 2 h.
- `listProcesses()` se inyecta y devuelve `[{ name, commandLine }]`. Claude implementará la versión real con `Get-CimInstance`.
  - Codex está `running` si hay un proceso cuyo nombre empieza por `codex` y cuyo `commandLine` contiene ` exec ` y la ruta del proyecto.
  - Claude está `running` si hay un `claude` o `node` cuyo `commandLine` contiene `claude`.
- Cachea `listProcesses` 20 s. `snapshot({ refresh: true })` ignora la caché y vuelve a leer todo.

### Prioridad del estado

`limite`, si alguna ventana (no vencida) está al 100 %; si no, `trabajando`, si está `running` con una reserva vigente; si no, `reserva-vencida`, si tiene una reserva con `stale`; si no, `disponible`, si hay datos o el agente responde; si no, `sin-datos` o `apagado`.

## Pruebas: `tests/ai-team.test.mjs`

Usa un `home` y un `root` temporales con un `.jsonl` falso de Codex, un `TABLERO.md` falso y `listProcesses` y `readers` simulados. Como mínimo:

1. Lee el último `rate_limits` aunque haya líneas posteriores sin él, y nunca abre `auth.json`: espía `fs` y asegúrate de que no se lea ningún archivo fuera de `sessions/`, salvo el tablero.
2. Detecta un reinicio cuando avanza `resets_at` y lo registra una sola vez.
3. Una reserva vencida y una vigente dan el estado correcto. `running` sin reserva da `disponible`, con `running: true`.
4. La ventana vencida se muestra al 0 % con `stale`.
5. Sin sesiones de Codex, el estado es `sin-datos` y no hay errores.
6. Calcula la prioridad del estado, incluido `limite`.

## Al terminar

1. Corre `npm test`: deben pasar todas.
2. Agrega tu entrada en la Bitácora de `docs/agentes/TABLERO.md` y borra tu fila de Reservas. Si otra instancia de Codex editó el tablero a la vez, vuelve a leerlo antes de escribir para no pisar sus cambios.
