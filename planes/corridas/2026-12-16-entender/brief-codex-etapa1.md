# Brief · Codex · etapa 1 · revisión 21:05, Probar Casita y música aprendida

Lee `docs/agentes/REGLAS.md`, `planes/corridas/2026-12-16-entender/REGLAS.md` (con el contrato) y la sección «Arreglos concretos» de `PLAN.md`. Solo `server/**`, `tests/**`, `scripts/**` y `.gitignore`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Todo en español.

**Fuente:** `revisiones/asistente-2026-12-15-2105.md`, sección «Marcadas con 👎», entradas de 20:49 a 21:03. Son fallos reales con el código actual. Gabriel reinició a las 20:43.

**Primero las pruebas:**
- Crea `tests/revision-2105.mjs` con esas frases, en el formato de `tests/revision-1833.mjs`, y súmalo a `scripts/evaluar-asistente.mjs`.
- Agrega las frases a `planes/corridas/2026-12-15-demo/verificar-revision.mjs`. Pon el ventilador simulado como el real (`NATURE, LOW, LOW_MID, MID, MID_HIGH, HIGH`) y haz que el Spotify simulado devuelva *covers* antes que el original.
- Cero acciones inventadas.

## Casillas
- [x] **1 · Ventilador 1–5 y automático, como en LG ThinQ.**
  - Se nombra «nivel 1…5» y «automático»: 1 = LOW … 5 = HIGH, según `RANGO` de `hogar.mjs`, y AUTO o NATURE = automático.
  - Funcionan «Pon el ventilador de Ultrón A4», «a cuatro», «nivel 4», «en el 4», «velocidad baja», «máxima» y «automático».
  - «Ponlo en velocidad bajo», justo después de hablar de Ultron, usa el último equipo (`recientes` en `motor.mjs`).
  - **Los equipos ganan a la música.** Si la frase nombra un equipo, un apodo o un atributo de equipo (ventilador, velocidad, temperatura, modo, volumen, HDMI, entrada), nunca va a `musica_poner` ni a la elección de canción pendiente. «Pon Ultron en velocidad baja» cambia el ventilador.
  - La respuesta dice «Listo: Ultron con el ventilador en nivel 4».
- [x] **2 · Echo.**
  - **Voz.** En `server/voz.mjs`, justo antes de sintetizar, «Echo» se pronuncia «Eco». Solo cambia el audio, no el texto.
  - **«Echo Dot» a secas** se resuelve a la Echo del perfil, o a la única si hay una. Así funcionan «Baja el volumen de Echo Dot» y «Echo Dot de Stephany».
  - **Volumen.** Si Spotify no responde o no ve la Echo, se usa Alexa (`alexa.volume`). Ningún «Spotify no tiene una Echo activa» con la Echo sonando.
  - **«Alexa no está conectada».** Busca por qué la vio desconectada esa noche (el estado en `alexa.mjs` y cómo llega `fuentes.alexa` al motor) y corrígelo. Anota la causa en la bitácora.
- [x] **3 · Música original antes que los *covers*** (búsqueda en `server/asistente/musica.mjs`).
  - Bajan de puntaje: cover, karaoke, tribute, instrumental, versión/version, «in the style of», «originally performed», lullaby, piano, 8-bit y «made famous».
  - Suben: popularidad, coincidencia de artista, y álbum o banda sonora que coincida («KPop Demon Hunters» → HUNTR/X, «Golden»).
  - «Reproduce Golden de K-Pop» y «Golden de K-Pop Demon Hunters» ponen el original.
- [x] **4 · Música aprendida por perfil.**
  - Cuando alguien elige una opción a mano, la pista queda en el catálogo del perfil (`catalogo` en `entidades.mjs`) con `elegida:true`, artista y `uri`, y con peso alto. Ejemplo: Stephany eligió «Wicked Wonderland» de Kylie Cantrall.
  - La búsqueda usa primero ese catálogo: «pon Wicked Wonderland» va directo a esa versión.
  - El reconocimiento de artistas también: «Frey Sky» → Freya Skye y «Kylie» → Kylie Cantrall, con `aproximar`.
  - `promptVoz` (Whisper) incluye los apodos de los equipos y los artistas más escuchados o elegidos del perfil.
- [x] **5 · Cola.**
  - «Luego de esa/esta canción, reproduce una (canción) de Justin Bieber» manda a la cola la canción más popular del artista, sin pedir elegir.
  - «Reproduce luego la canción Crushed de Frey Sky» también va a la cola.
  - Si hay que elegir, las `choices` vienen en la respuesta (la web las mostrará en el orbe).
- [x] **6 · Confirmación sin falsos «falló».**
  - En la confirmación de `musica.mjs`, la consulta de `nowPlaying` pasa de 1,5 a 5 s, con revisiones hasta unos 40 s.
  - Cuando una orden de poner música vence el plazo de `ordenar`/`limitar` («Alexa no respondió en 15 segundos»), se responde «Se lo pedí a la Echo; a veces tarda unos segundos. Te aviso cuando suene.» y queda vigilando.
  - Al final, solo «Ya suena…» o «Todavía no la oigo en la Echo; ¿la revisas?». Nunca «No pude confirmar» mientras siga en duda.
- [x] **7 · DJ.** «Reproduce el DJ en Spotify», «pon el DJ», «DJ Fabi» y «DJ de Spotify» piden el DJ a la Echo con `alexa.textCommand`, como `/api/alexa/dj` (ver `tests/alexa-dj.test.mjs`). Nunca buscan una canción.
- [x] **8 · Repetir.** «*repeat*», «repite», «repítelo» y «¿qué dijiste?» → la última respuesta de ese perfil, en local.
- [x] **9 · El respaldo con contexto.** Hoy `respaldo` en `ai-router.mjs` recibe `history: []`, por eso Claude o Codex responden «No tengo el texto anterior».
  - Pásale los últimos 6 turnos del perfil, incluidos los locales.
  - Deja fuera los turnos de finanzas (intenciones de gastos, pagos, ingresos, presupuesto, metas), datos de la red y montos.
  - Los proveedores `fast` siguen sin recibir nada de la app.
- [x] **10 · Probar Casita** (`POST /api/asistente/probar`, contrato punto 1). Solo administrador.
  - **`comprobar`** solo lee: estado de Alexa y sus Echo; aparatos de Spotify y «ahora suena»; equipos de LG con opciones reales; TV webOS; Whisper y Dalia listos.
  - Además escribe `tests/fixtures/casa-real.json` (agrégalo a `.gitignore`) con:
    - equipos: tipo, nombre, apodos, controles y opciones;
    - las Echo;
    - lo que Spotify devuelve (título, artista, álbum y popularidad) para: Golden de KPop Demon Hunters, Crushed de Freya Skye, Closet de Kylie Cantrall, Wicked Wonderland de Kylie Cantrall, Perfect de Ed Sheeran y una de Justin Bieber.

    Sin tokens, montos, IP ni MAC.
  - **`equipos`** hace lo mismo y además manda órdenes reversibles, dejando todo como estaba aunque algo falle (`finally`):
    - Ultron: ventilador a nivel 4 y de vuelta, solo si está encendido;
    - TV: volumen +1 y −1, solo si está encendida;
    - Echo: volumen −1 y +1;
    - Spotify: pausa y reanudar, solo si suena algo.

    Anota en la foto si cada orden se aceptó y cuánto tardó.
  - **Uso:** se corre solo a pedido, nunca en segundo plano. Respeta la pausa de LG ante 1314.
  - **Pruebas** con fuentes simuladas, incluido que siempre se restaure el valor.
- [x] **11 · Aprendidas** (contrato punto 2).
  - `GET` y `DELETE /api/asistente/aprendidas`, sobre `ai_ejemplo` (`aprendizaje.mjs`) y la música elegida, solo del perfil.
  - `propuestas.mjs` deja de crear propuestas nuevas, y las pendientes se marcan como descartadas por código al arrancar.
  - La ruta de propuestas devuelve una lista vacía.

## Verificación
Corre:
- `npm test`;
- `node scripts/evaluar-asistente.mjs` (cotidianas y corpus sin bajar, 0 inventadas);
- `node planes/corridas/2026-12-15-demo/verificar-revision.mjs`;
- `npm run wiki:lint`.

Pega la salida del verificador para las frases de 21:05 en `planes/corridas/2026-12-16-entender/bitacora.md`, bajo «Codex · etapa 1», y borra tu fila del tablero.

No reinicies la app, no uses el puerto 4300 ni mandes órdenes reales: las pruebas reales las hará Gabriel con el botón.
