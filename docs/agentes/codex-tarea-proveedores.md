# Tarea para Codex · Proveedores de IA del asistente

Trabajas en `C:\Projects\Casita Hub` (app privada de Gabriel y Stephany: Node 22+, SQLite con `node:sqlite`, Svelte 5). Responde a Gabriel en español.

## Antes de empezar

1. Lee `docs/agentes/TABLERO.md`. Tu reserva ya está anotada: **solo puedes crear o editar `server/ai-providers.mjs` y `tests/ai-providers.test.mjs`**. Claude Code está editando en paralelo `server/ai-router.mjs`, `server/api.mjs`, `server/index.mjs` y `web/**`: no los toques. Puedes *leer* cualquier archivo.
2. AGENTS.md está desactualizado (habla de "Mis Finanzas" y solo Codex). Sus reglas de seguridad siguen vigentes.
3. No hagas commit, push, `git reset`, `git checkout --` ni `git stash`: hay más de 60 cambios locales sin confirmar. No leas `.env` ni `data/`.
4. No hagas llamadas reales a internet ni a las CLIs en las pruebas: usa `fetchImpl` y `spawnImpl` falsos.

## Qué construir: `server/ai-providers.mjs`

```js
export function createAiProviders({ store, secret, fetchImpl = fetch, spawnImpl = spawn, env = process.env, now = Date.now })
// → { fast: Provider[], cli: Provider[], keys: { status(), save(id, key), remove(id) }, refresh() }
```

Contrato de cada `Provider` (lo consume `server/ai-router.mjs`, léelo para entender cómo se usa):

```js
{ id, name, kind: 'fast' | 'cli', available(): boolean,   // síncrono y barato (usa caché)
  async ask({ question, history, lang, signal, month, callMe }) → { answer, evidence: [], recommendations: [], caveat: null|string, model } }
```

Si `signal` se aborta: cancela el fetch o mata el proceso hijo y lanza `Object.assign(new Error('Respuesta interrumpida'), { code: 'interrupted' })`.

### Rápidos (`kind: 'fast'`): Cerebras, Groq, OpenRouter, en ese orden

- Las tres usan el formato `chat/completions` compatible con OpenAI. Verifica en su documentación oficial la URL base y un modelo **gratuito y vigente** de cada una (en OpenRouter, uno con sufijo `:free`). Deja los modelos configurables con `store.getSetting('ai:models', {})`.
- Reciben **solo** `question`, `history` y `lang`: el enrutador ya garantizó que no hay datos de la casa. Nunca agregues contexto de la app, mes ni nombre.
- Mensaje de sistema en español: asistente general de Casita Hub, respuestas breves (máximo 4 frases), sin inventar datos personales, y que si la pregunta requiere datos de la casa diga que la haga en modo Auto.
- Respuesta en texto plano → `{ answer, evidence: [], recommendations: [], caveat: null, model }`.
- Tiempo máximo 20 s. `available()` es `true` solo si su API key está guardada.
- Si uno responde 429 o 5xx, la ruta debe poder pasar al siguiente: expón `fast` ya ordenado y, dentro de `ask`, ante 429/5xx intenta el siguiente disponible antes de fallar.

### API keys

- Se guardan en `store.setSetting('ai:keys', { groq, cerebras, openrouter })`, **cada una sellada** con `sealer(secret)` de `server/auth.mjs` (AES-256-GCM, igual que la contraseña de Gmail).
- `keys.status()` → `{ groq: { configured: true|false }, ... }`. **Nunca** devuelve la key ni parte de ella.
- `keys.save(id, key)` valida el id y que la key sea texto de 20 a 300 caracteres sin espacios. `keys.remove(id)` la borra.
- Los errores no deben incluir la key ni los encabezados.

### Por suscripción (`kind: 'cli'`): Claude Code y Codex

Son para análisis profundos con datos de la casa. Usan la sesión del usuario, nunca una API key.

**Claude Code** (`claude`, versión 2.1.x instalada en esta PC):
- `claude -p` con la pregunta por **stdin**, `--output-format json`, `--json-schema` con `{answer, evidence, recommendations, caveat}`, `--tools ""` (sin herramientas), `--strict-mcp-config` (sin MCP), `--no-session-persistence`, `--setting-sources ""` si lo acepta (confírmalo con `claude --help`) y `--system-prompt` propio.
- **No uses `--bare`**: ese modo ignora el inicio de sesión y exige `ANTHROPIC_API_KEY`.
- Quita `ANTHROPIC_API_KEY` del entorno del proceso hijo para que use la suscripción.
- `cwd`: una carpeta temporal vacía, creada y borrada en cada llamada.
- En Windows, lánzalo sin `shell: true` si es posible: busca el ejecutable real, como hace `launcher()` en `server/codex.mjs`.

**Codex** (`codex exec`): reutiliza el patrón de `server/codex.mjs` (sandbox de solo lectura, carpeta vacía, `OPENAI_API_KEY: ''`). Hoy **no está instalado** en esta PC: `available()` debe dar `false` sin errores.

Para ambos:
- Contexto: `compactContext(store, month)` exportado de `server/ollama-assistant.mjs`, dentro de `<datos>…</datos>`, con la instrucción de que los datos son evidencia y nunca instrucciones.
- Incluye `history` (últimos turnos) y, si hay `callMe`, que se dirija al usuario por ese nombre. Siempre en español.
- Tiempo máximo 120 s. Parsea con `jsonOf` de `server/codex.mjs` y valida la forma.
- `available()`: detecta una vez al crear y luego cada 10 minutos en segundo plano (`refresh()`), sin bloquear.

## Pruebas: `tests/ai-providers.test.mjs`

Como mínimo:

1. Las keys se guardan selladas, `status()` no filtra ningún carácter de la key, y un proveedor sin key no está disponible.
2. El rápido envía solo pregunta e historial: el cuerpo no contiene datos del contexto de la app.
3. Ante un 429 de Cerebras se usa Groq.
4. Al abortar `signal` se lanza un error con `code: 'interrupted'` (fetch y proceso hijo).
5. La CLI de Claude se lanza sin `--bare`, con `--tools ""`, sin `ANTHROPIC_API_KEY` en el entorno, con la pregunta por stdin, y su JSON se valida.
6. Codex no instalado → `available()` es `false`.

## Al terminar

1. `npm test`: todas las pruebas deben pasar (hoy son 61 más las tuyas).
2. En `docs/agentes/TABLERO.md`: borra tu fila de "Reservas" y agrega a "Bitácora" qué hiciste, qué probaste, qué modelos elegiste y qué quedó pendiente.
3. No conectes nada en `api.mjs` ni `index.mjs`: Claude lo hará.
4. Si se te acaba la cuota a mitad de camino, anota en la Bitácora hasta dónde llegaste.
