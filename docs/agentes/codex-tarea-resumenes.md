# Tarea para Codex · Resúmenes diario y semanal y "Analizar con IA"

Trabajas en `C:\Projects\Casita Hub`. Responde en español.

## Antes de empezar

1. Lee `docs/agentes/TABLERO.md`. Tu reserva: **solo puedes crear o editar `server/ai-insights.mjs` y `tests/ai-insights.test.mjs`**, y agregar tu entrada en la Bitácora al final. Claude está editando `server/ai-router.mjs`, `server/ai-providers.mjs`, `server/api.mjs`, `server/index.mjs` y `web/**`.
2. No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No leas ni muestres `.env`, `.secrets` ni nada de `data/`.
3. Las pruebas usan `openStore(':memory:')` y funciones falsas: nada de red, Ollama ni CLIs reales.

## Qué construir: `server/ai-insights.mjs`

```js
export function createInsights({ store, generate, now = Date.now })
// → { contextFor(profile, module, { month, date }), daily(profile, { date, force, signal }),
//     weekly(profile, { date, force, signal }), analyze(profile, module, { month, force, signal }), modules() }
```

- `generate` lo inyecta Claude (vendrá del enrutador). Contrato:
  `generate({ profile, task: 'daily'|'weekly'|'analyze', module, instructions, context, signal }) → { answer, evidence: [], recommendations: [], caveat, model, route, provider }`.
  Tú no llamas a modelos directamente.
- **Contexto por módulo** (`contextFor`): objetos compactos y calculados, listos para un modelo. Reutiliza lo que ya existe: `store.*`, `createMcpTools(store)` de `server/mcp-tools.mjs` y `compactContext(store, month)` de `server/ollama-assistant.mjs`. Módulos: `resumen`, `ingresos`, `gastos`, `presupuesto`, `compras`, `agenda`, `proyectos`. `modules()` devuelve esa lista con su nombre visible en español.
- **Privacidad**: todo cálculo de un perfil se hace dentro de `store.asProfile(profile, () => …)`, para que las tareas y eventos "Solo para mí" de la otra persona nunca entren. Nada de credenciales, tokens, contraseñas, IPs ni datos de red o dispositivos en el contexto.
- **Diario**: el día en hora de Panamá (`America/Panama`). Incluye gastos de hoy y de ayer, pagos que vencen hoy y en los próximos 7 días, eventos y tareas de hoy, y el disponible diario.
- **Semanal**: de lunes a domingo, la semana que contiene `date`. Incluye gasto de la semana contra la anterior, categorías principales, pagos hechos y próximos, tareas completadas y pendientes, y eventos de la próxima semana.
- **Instrucciones** (`instructions`) en español: breve, sin inventar cifras, usar solo el contexto; la respuesta en máximo 5 frases, más hasta 4 datos de evidencia y 3 recomendaciones.
- **Caché**: crea la tabla `ai_insight(id, profile, kind, period, module, created, payload)` con índice único `(profile, kind, period, module)`. `daily`, `weekly` y `analyze` devuelven lo guardado si existe, salvo `force: true`. El período del diario es la fecha; el del semanal, la fecha del lunes; el de analizar, el mes. Guarda solo el resultado de `generate`, nunca el contexto.
- Si `generate` falla, no guardes nada y deja pasar el error. Respeta `signal`.

## Pruebas: `tests/ai-insights.test.mjs`

Como mínimo:

1. El contexto diario y el semanal tienen las cifras correctas con datos de ejemplo, y la semana va de lunes a domingo.
2. Una tarea o evento privado de `member` no aparece en el contexto de `owner`, y sí en el de `member`.
3. La caché evita una segunda llamada a `generate`, y `force` la repite.
4. Cada perfil tiene su propia caché.
5. Si `generate` falla, no se guarda nada.
6. El contexto no contiene claves como `password`, `token` ni `secret`.

## Al terminar

1. Corre `npm test`: deben pasar todas, que hoy son 71 más las tuyas.
2. Agrega una entrada en la Bitácora de `docs/agentes/TABLERO.md` (qué hiciste, qué probaste, qué falta) y borra tu fila de Reservas.
3. No conectes nada en `api.mjs`, `index.mjs` ni `web/`: lo hará Claude.
