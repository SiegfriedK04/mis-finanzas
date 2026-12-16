# Brief · Codex · servidor

Lee primero `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-enfoque-reporte/REGLAS.md`. Trabaja en español. Reserva en `docs/agentes/TABLERO.md` con la fila «Codex · servidor» (`server/**`, `tests/**`). Un agente de Claude trabaja en `web/**` al mismo tiempo: no toques `web/`.

## Contexto
Gabriel probó la app en el iPhone después de las corridas de la mañana (`planes/corridas/2026-12-15-musica-asistente/` y `…-motor-fases-2-3/`). Netflix, HDMI y ThinQ ya funcionan. Falló esto:
1. Pidió «el reporte» a Casita y solo le dio finanzas.
2. Pidió una canción y sonó otra completamente distinta; luego pidió pausarla y no pudo.
3. `casita-hub.log` se llena de `ThinQ · errorCode 1222 errorMessage Not connected device` (un equipo LG apagado o sin red) y repite `Ollama · modelo no instalado, se ignora qwen3:4b`.

## A · Reporte de la casa (motor propio, `server/asistente/`)
- [ ] «dame el reporte», «reporte de la casa», «cómo está todo», «resumen general», «qué pasó hoy» → reporte completo. «reporte de finanzas» o «resumen de gastos» siguen dando solo finanzas. Busca qué intención atrapó hoy «el reporte» (probablemente `resumenes.mjs`) y sepáralas.
- [ ] Secciones, cada una en 1–3 líneas y solo si hay datos (si una fuente falla, se dice en una línea y el resto sigue):
  - **Finanzas:** lo del mes en corto (gastado, presupuesto, lo que vence hoy o pronto).
  - **Equipos:** cuáles están encendidos ahora (aire con modo y temperatura, tele con app o entrada, Echo con lo que suena) y los desconectados de ThinQ.
  - **Servidor:** tiempo encendido de la app y de la PC, reinicios del día, CPU, memoria, disco y batería (`server/sistema.mjs`, `server/monitors.mjs`).
  - **Red:** última velocidad medida, latencia, caídas o cortes recientes (`server/red-monitor.mjs`: `snapshot`, `events`, `historial`).
  - **Seguridad y equipos raros:** equipos nuevos o desconocidos detectados en la red (`server/red-equipos.mjs`), estado de AdGuard y si se detuvo o limitó por exceso de peticiones (`server/protection.mjs`, `server/network.mjs`, `server/household.mjs`), avisos de vigilancia pendientes.
  - **Pendientes:** recordatorios y tareas de hoy.
- [ ] Usa lo que ya se midió (historiales y eventos guardados). La única consulta en vivo permitida es el estado de los equipos, porque alguien lo pidió. Inyecta las fuentes nuevas en el motor como las demás (`fuentes`), sin acoplarlo a `api.mjs`.
- [ ] Todo local: el reporte nunca pasa por modelos externos. Agrega `choices` con atajos útiles cuando aplique.

## B · Música desde el chat (`server/asistente/musica.mjs`, `server/ollama-assistant.mjs`, `server/spotify.mjs`, `server/alexa.mjs`)
- [ ] **Controles en el motor**, antes de cualquier modelo, con variantes naturales: «pausa», «pausala», «pon pausa», «para la música», «detén la canción», «pausa la Echo», «continúa», «sigue», «reanuda», «dale play», «siguiente», «salta esta», «pasa la canción», «la anterior», «sube/baja el volumen», «volumen al 30», «repite esta canción», «pon aleatorio». Hoy solo existe una expresión rígida en `ollama-assistant.mjs:123`.
- [ ] Si suena en la Echo y Spotify rechaza la orden (pasa con algunos aparatos Connect), usa Alexa como respaldo (`alexa-remote2`: comando de pausa o `textCommand`). Si nada funciona, el mensaje dice el motivo real (sin aparato activo, Spotify rechazó, Echo sin conexión), no uno genérico.
- [ ] **Canción equivocada:** mejora cómo se elige la pista. Puntaje por título exacto, título que contiene las palabras pedidas, artista y popularidad. Si ninguna coincide bien con lo pedido, ofrece 2–3 opciones como `choices` («Golden · HUNTR/X», …) en vez de poner otra. Revisa también `pedidoMusical()`: que «en la Echo», «por favor», «la canción», «de [artista]» no se cuelen en el título.
- [ ] **Escuchar después:** «pon Golden después», «agrega Golden a la cola», «después de esta pon Soda Pop» → a la cola sin cortar la que suena.
- [ ] Pruebas con frases reales: «pon Golden», «pon Golden de HUNTR/X en la Echo», «reproduce Your Idol de Saja Boys», «quiero escuchar Soda Pop», «pon la canción Takedown por favor», «pausala», «sigue», «pasa la canción».

## C · Ruido en el log
- [ ] ThinQ: el mismo código para el mismo equipo se anota una vez por hora, no en cada consulta. Un equipo con 1222 sale en el overview como «desconectado de LG ThinQ» sin afectar a los demás.
- [ ] Ollama: «modelo no instalado, se ignora X» se anota una vez por proceso.

## D · Consultas de Gabriel
Gabriel hizo más consultas que fallaron; Claude te las pasará por `planes/corridas/2026-12-15-enfoque-reporte/consultas.md` si llegan durante la corrida. Si existe ese archivo, revísalo antes de cerrar.

## Verificación
- Pruebas nuevas: `tests/asistente-reporte.test.mjs` (secciones, fuente caída, que no salga nada a proveedores externos) y `tests/asistente-musica-control.test.mjs` (controles, respaldo con Alexa, elección de pista, escuchar después) con fuentes falsas.
- `npm test` completo y `node scripts/evaluar-asistente.mjs` en 60/60 + 8/8, con frases nuevas de reporte y controles.
- `npm run wiki:lint`. Marca las casillas en `items-codex-servidor.md`, anota en `bitacora.md` y borra tu fila del tablero.
