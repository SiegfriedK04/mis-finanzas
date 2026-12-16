# Brief · Codex · tanda 1 (fase 0 y B1–B5)

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-15-vocabulario/REGLAS.md` y las secciones «Fase 0» y «Fase B · alta» de `PLAN.md`. Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Casillas
- [ ] **Fase 0, interruptor.** Ajuste `ollama:activo`, apagado por defecto, y rutas `GET` y `PUT /api/sistema/ollama` según el contrato.
  - Con el interruptor apagado: `index.mjs` no llama a `startLocalOllama`, nada precalienta, `ai-router` nunca usa `assistant.ask`/`conversar` y `ai-gastos.mjs` usa solo sus reglas.
  - Con pruebas.
- [ ] **Fase 0, respaldo alternado.** Las preguntas abiertas y «Analizar con IA» (`ai-router.mjs`, sobre todo las líneas 280–370) se alternan entre Haiku y Luna con el turno guardado.
  - Si uno falla, responde el otro; si fallan los dos, el mensaje honesto. Límite de 25 s por intento.
  - Se respetan `<datos>` y `redactForFast`, y Groq nunca recibe datos reales.
  - Reutiliza `investigar()`/`analyze()` o crea `responderBreve()` en `ai-providers.mjs` con `--model` (Claude) y `-m` (Codex). Por la suscripción, como la fase 5.
  - Con pruebas que usen CLIs falsas.
- [ ] **Fase 0, mudanza.** Las reglas que **no** usan modelo dentro de `ollama-assistant.mjs` (entretenimiento, `titleRequest`, `followUp`, `music`, `speakOrAdjust`, `compactContext`, `hechosGenerales`) pasan a módulos en `server/asistente/` o a un `server/hechos.mjs`, y quien las use importa desde ahí.
  - Se **borra** la regla de `:142-146`, que convierte «pon X en la alexa» en una lista y pone `playlists[0]`. La música siempre pasa por `asistente/musica.mjs`.
  - El código de Ollama queda solo detrás del interruptor; todavía no se borra.
  - Además, `pending` deja de ser común a todos los perfiles (`:428`).
- [ ] **B1, GPU.**
  - `gpuOcupada` descuenta los procesos propios por PID (whisper-server y, si el interruptor está activo, Ollama) con `nvidia-smi --query-compute-apps=pid,used_memory`.
  - Pide 2 muestras de uso alto seguidas.
  - Usa una caché única.
  - Se borra el ajuste viejo `ollama:model` si apunta a un modelo que no está instalado.
- [ ] **B2, modo juego en el router.** try/catch, límite de 25 s y respuesta del motor si falla. Nunca una excepción sin capturar.
- [ ] **B3, música.**
  - Separar el plazo de la orden (unos 15 s, para que el reintento de `spotify.mjs:204-228` alcance a correr) del de lectura (6 s).
  - Confirmar con `nowPlaying` (Spotify o Alexa) antes de decir «Listo: suena».
  - Si no se puede confirmar: «Le pedí a la Echo que ponga «X»; aún no confirma que esté sonando.»
  - `pedidoMusical`: probar todos los cortes en «de» y «por», y quedarse con el que mejor coincide con la búsqueda («Hijos de la Luna»).
- [ ] **B4, acciones inventadas.**
  - `verificarAccion` también reconoce pasado y futuro: «subí», «bajé», «pausé», «anoté», «creé», «envié», «agendé», «te recordaré», «voy a poner», «lo pongo».
  - Wake-on-LAN responde «Mandé la señal para encender la TV…», y solo dice «encendí» si la TV lo confirma.
- [ ] **B5, `soloAcciones`.** Las intenciones de finanzas que el motor entiende con confianza 1 no van al modelo aunque digan «resumen», «plan» o «por qué».
- [ ] **Evaluador.** Agrega «Hijos de la Luna», «pon Golden en la alexa» y una pregunta abierta, que debe ir al respaldo alternado (simulado). Sigue en el 100 % de las cotidianas.

## Verificación
Corre `npm test`, `node scripts/evaluar-asistente.mjs` y `npm run wiki:lint`. Anota en la bitácora de la corrida y borra solo tu reserva. No reinicies la app, no uses el puerto 4300, no llames a Ollama, Claude ni Codex de verdad (solo CLIs falsas) y no mandes órdenes a equipos.
