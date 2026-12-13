# Tarea para Codex · Endurecer la IA (filtro, entorno de las CLIs y etiqueta de nube)

Trabajas en `C:\Projects\Casita Hub`. Responde a Gabriel en español. Lee primero `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`.

## Reserva (solo estos archivos)
`server/ai-router.mjs`, `server/ai-providers.mjs`, `server/codex.mjs`, `server/ollama-assistant.mjs` (**solo** la función `startLocalOllama`/el `spawn` de `ollama serve`), `web/components/ChatMensaje.svelte`, `web/components/AsistenteFlotante.svelte` (solo el texto de `HINTS`), `web/pages/UsoIA.svelte` (solo etiquetas), `tests/ai-router.test.mjs`, `tests/ai-providers.test.mjs` y un nuevo `tests/codex-entorno.test.mjs`.

Claude edita en paralelo `server/household.mjs`, `server/api.mjs`, `web/App.svelte` y los componentes de seguridad. Otra tarea de Codex edita `server/auth.mjs`, `server/webos-control.mjs`, `server/receipts.mjs` y `server/db.mjs`. No los toques.

Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas `.env`, `.secrets` ni `data/`. Las pruebas sin red y sin CLIs reales.

## 1. Bug en `redactForFast` (`server/ai-router.mjs`, cerca de la línea 68)
El escape de nombres quedó así: `name.replace(/[.*+?^${}()|[\]\\]/g, '\\function wantsDeep(text) {')`. Debe ser `'\\$&'`. Con un nombre que lleve punto o paréntesis (por ejemplo `callMe` = «Gabo.») hoy lanza `SyntaxError` y rompe la ruta rápida.
- Corrígelo y agrega pruebas con nombres que lleven `.`, `(` o `+`.

## 2. Nombres y apodos en la ruta rápida
Hoy se ocultan los nombres que recibe `redactForFast(text, names)`. Asegúrate de que la lista incluya, para **ambos perfiles** (owner y member):
- El nombre del perfil (`preferences.name`, o «Gabriel» / «Stephany» por defecto).
- El `callMe`.
- Los nombres de las personas de la casa (`store.people()`).
- Una lista opcional de apodos o terceros en el ajuste `ai:privateNames` (arreglo de textos, máximo 30, de 2 a 32 caracteres cada uno).
- Los apodos de 2 letras («Gab», «St») no se ocultan si son menores de 3 caracteres: deja el mínimo en 3.
- Expón ese ajuste en la API solo si ya hay un lugar natural en `ai-router`/`ai-providers`. Si hace falta tocar `api.mjs`, **no lo hagas**: deja anotado en la bitácora qué ruta y qué forma necesitas y Claude la agrega.

**No toques montos ni monedas.** Gabriel decidió que las cifras y la moneda salen tal cual (por ejemplo «¿cuántos dólares necesitamos para un viaje a EE. UU.?») y que la respuesta debe mantener la misma moneda. No agregues conversiones ni ocultes cantidades. Tampoco cambies los modelos: OpenRouter `:free` y `groq/compound` se quedan.

## 3. Las CLIs no heredan secretos
- `server/codex.mjs` `run()`: hoy pasa `env: { ...process.env, ... }`. Así Codex recibe APP_SECRET, contraseñas y keys. Usa la misma lista blanca que `sessionEnv` en `server/ai-providers.mjs:102`: expórtala desde ahí o duplícala con una prueba que las mantenga iguales.
- `server/codex.mjs` `launcher()`: elimina `shell: true`. Si `codex.js` no está en `%APPDATA%\npm`, busca el ejecutable como ya lo hace `ai-providers.mjs` (la función que resuelve la ruta nativa) y llámalo con `shell:false`. Si no lo encuentra, falla con el mensaje actual.
- `server/ollama-assistant.mjs` `startLocalOllama`: `spawn('ollama', ['serve'], …)` hereda el entorno. Pásale `sessionEnv` más `OLLAMA_HOST=127.0.0.1` (sin las demás variables).
- Pruebas en `tests/codex-entorno.test.mjs` con un `spawn` falso: ninguna variable que contenga `SECRET`, `PASSWORD`, `TOKEN` o `API_KEY` llega al hijo, y `shell` es `false`.

## 4. Etiqueta «sale a la nube»
Gabriel decidió dejar el enrutamiento igual pero avisarlo con claridad.
- `ROUTES.cli` en `server/ai-router.mjs`: cambia «Privado · suscripción» por **«Nube · Claude/Codex»** (en inglés «Cloud · Claude/Codex»).
- En `ChatMensaje.svelte`, la ruta `cli` usa un icono de nube (`Cloud` de `@lucide/svelte`) y el estilo de aviso (`--warn`), no el de «privado». El `title` dice: «Esta respuesta usó tu suscripción: la pregunta y los datos de la app salieron a Anthropic u OpenAI».
- `AsistenteFlotante.svelte` `HINTS.deep`: «Análisis con tu suscripción: los datos salen a Anthropic u OpenAI».
- Resúmenes (`server/ai-insights.mjs` **no está reservado**: solo lee). Si la respuesta del resumen ya trae `route`, la etiqueta sale sola. Si no, anota en la bitácora qué falta.
- `UsoIA.svelte`: donde diga «privado» para llamadas `cli`, que diga «Nube (suscripción)». No cambies el esquema de `ai_call`.

## Al terminar
1. `npm test` y `npm run build`, los dos sin errores ni advertencias nuevas.
2. Borra tu fila de Reservas en `TABLERO.md` y anota en la Bitácora qué hiciste, qué probaste y qué falta (en español, breve).
3. No reinicies la app: Claude la reinicia al integrar.
