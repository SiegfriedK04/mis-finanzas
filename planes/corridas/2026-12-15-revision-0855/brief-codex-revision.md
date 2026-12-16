# Brief · Codex · revisión 08:55

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-revision-0855/REGLAS.md`. Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español. No leas `revisiones/` (lo importante está copiado aquí).

## Lo que marcó Gabriel
1. «¿Qué equipos están encendidos en la casa?» tardó mucho en responder: «Esta respuesta duró bastante en responderse inicialmente».
2. «Dame un reporte sobre la casa»: «La estructura de la información como reporte se puede mejorar y al momento de leerte el reporte, debería ser algo más natural, acaba de leer literalmente todo».
3. Quiere hablar con Casita **desde fuera de la app** (como un widget). Se hará con un Atajo de iPhone que usa la ruta que ya existe, `/api/ingest/dictado`.
4. Sigue sin resolver: «Hazme un reporte de cómo están los dispositivos en Internet, y cuándo fue la última vez que un dispositivo se conectó a la Red de la casa».

## Casillas
- [ ] **Rapidez de los estados** (`server/asistente/hogar.mjs`): `equipo_estado`, «qué está encendido» y las escenas piden `equipos(true)`. Eso consulta la nube de ThinQ (un perfil por equipo) y la TV local, y puede tardar varios segundos.
  - Para **responder estados**, usa una carrera con un tope de ~2.5 s. Si no llega a tiempo, usa la última lista conocida (caché, aunque tenga más de 15 s) y dilo: «Según lo último que vi hace X min…».
  - Refresca en segundo plano para la próxima vez, sin consultas periódicas, solo cuando se pregunta.
  - Para **actuar** (encender o apagar) se sigue pidiendo la lista fresca.
  - Mide antes y después con fuentes falsas lentas.
- [ ] **Reporte más natural** (`server/asistente/reporte.mjs`). Ya trae `resumenVoz` (dos frases), que es lo que se lee en voz alta y lo que se ve bajo el orbe. Falta:
  - **«Para revisar» primero:** antes de las secciones, una lista corta con lo que requiere atención. Por ejemplo: «Jarvis está desconectado de LG ThinQ», un pago que vence hoy, equipos desconocidos en la red, AdGuard detenido, poco disco. Si no hay nada: «Todo en orden».
  - **Secciones con frases cortas en español natural**, no etiquetas sueltas. Por ejemplo, «Este mes van $500.00 gastados» en vez de «Gastado este mes $500.00 · Presupuesto $0»; «Vence hoy YouTube Premium; luego Amazon Prime (18-dic) y Disney+ (19-dic)». Títulos con `## `.
  - **El `resumenVoz`** menciona lo de «Para revisar» si hay algo («Hay 2 cosas para revisar: …»). Si no, el gasto del mes.
- [ ] **Reporte de la red** («cómo están los dispositivos en Internet y cuándo fue la última vez que un dispositivo se conectó»): una intención local con los equipos presentes y ausentes, la última vez que se vio cada uno (`red-equipos`) y el último en conectarse. **Solo administrador.** Sin consultas a la red, solo con lo que ya se tiene guardado.
- [ ] **Atajo «Hablar con Casita»** (`server/api.mjs`, `/api/ingest/dictado`): la respuesta para Siri debe ser corta. `message` usa `resumenVoz` si existe; si no, la respuesta sin Markdown (títulos, viñetas o `**`) y recortada a ~2 frases. Agrega también `answer` completo. Una pregunta que no es un gasto («¿cómo está el clima?», «pon Golden en la Echo») debe funcionar igual que en la app. Si hoy esa ruta fuerza `directExpenses`, que eso solo aplique cuando la frase es un gasto.
- [ ] **Pruebas:**
  - estado rápido con una fuente lenta (responde con caché y aclara la antigüedad);
  - el reporte con «Para revisar» y el `resumenVoz` con alertas;
  - el reporte de la red con la última conexión;
  - dictado con una pregunta que no es gasto, con `message` corto.

  Agrega las frases al evaluador.

## Verificación
`npm test`, `node scripts/evaluar-asistente.mjs` (79/79 + 9/9 o más) y `npm run wiki:lint`. Marca `items-codex-revision.md`, anota en `bitacora.md` y borra tu reserva. No reinicies la app.
