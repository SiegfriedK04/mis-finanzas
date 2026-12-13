# Tarea para Codex · Órdenes al asistente para música, TV y Alexa

Trabajas en `C:\Projects\Casita Hub` (Node 24). Responde a Gabriel en español.

Gabriel y Stephany le escriben o dictan al asistente de la app. Hoy el asistente local (`server/ollama-assistant.mjs`) ya entiende órdenes de dispositivos, como encender la TV. Falta que entienda órdenes de música, series y películas, y de Alexa.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md` y `server/ollama-assistant.mjs` completo, para ver cómo reconoce hoy las órdenes de dispositivos y cómo pide confirmación.
2. Tu reserva ya está anotada: **solo** puedes editar `server/ollama-assistant.mjs`, `server/index.mjs` (solo para pasarle `spotify`, `alexa` y `media` a `createOllamaAssistant`) y crear `tests/asistente-entretenimiento.test.mjs`. Otra corrida de Codex trabaja en el Inicio (`web/**`), y Claude en `scripts/entretenimiento/**`. No toques nada más.
3. **No leas `.env`, `.secrets` ni `data/`.** No hagas commit, push, `git reset`, `git checkout --` ni `git stash`. No reinicies la app.

## Órdenes que debe entender

Con reglas fijas, igual que las de dispositivos y sin depender del modelo, en español y con variantes naturales (con o sin acentos, "pon" o "ponme"):

| Ejemplo | Acción |
|---|---|
| "pausa la música", "sigue la música", "siguiente canción", "la anterior" | `spotify.pause/play/next/previous(perfil)` |
| "pon mi lista de la mañana en la TV", "pon <lista> en la Alexa" | Busca la lista con `spotify.search`. Usa el aparato pedido de `spotify.devices`. Si es la TV y no aparece en Spotify, abre Spotify en la TV como lo hace `POST /api/spotify/tv` en `server/api.mjs` (reutiliza esa lógica; si no se puede sin tocar `api.mjs`, responde cómo hacerlo desde Entretenimiento) |
| "sube / baja el volumen de la Alexa", "volumen de Alexa a 30" | `alexa.volume`. Sube o baja de 10 en 10 a partir de `alexa.nowPlaying` |
| "Alexa di <texto>", "anuncia en la Alexa que <texto>" | `alexa.say(serial, texto, anuncio)` |
| "¿qué está sonando?" | Responde con Spotify o con Alexa |
| "pide la película Dune", "agrega la serie The Bear" | Busca con `media` (Radarr o Sonarr). Si hay varias coincidencias, pregunta cuál, mostrando año y título. Si es el administrador, pide confirmación antes de agregar. Si es otro perfil, crea el pedido pendiente igual que `POST /api/media/movies` en `api.mjs` |

Reglas:
- **Confirmación:** todo lo que agrega o descarga pide confirmación, con el mismo mecanismo que hoy usan las acciones de dispositivos. Pausar, poner música y hablar por Alexa se hacen directo.
- **Respuestas** cortas y en español: "Listo, suena 'Mañanas' en la TV".
- **Si un servicio no está configurado o falla,** di qué falta en una frase, sin detalles técnicos.
- **Cada perfil usa su propia cuenta de Spotify** (el `id` del perfil).
- **Nada de esto sale a proveedores externos:** son reglas locales.

## Pruebas: `tests/asistente-entretenimiento.test.mjs`

Con `spotify`, `alexa` y `media` falsos:
- Cada orden de la tabla, con al menos 2 formas de decirla.
- Pedir una película como administrador pide confirmación; como otro perfil, crea el pedido.
- Varias coincidencias hacen una pregunta.
- Un servicio sin configurar da un mensaje claro.
- Frases parecidas que no son órdenes, como "me gusta la música de la mañana", no hacen nada.

## Al terminar

1. `npm test`: todo pasa.
2. En `docs/agentes/TABLERO.md`: borra **solo tu** fila de "Reservas" y **agrega al final** de "Bitácora" qué hiciste y las órdenes que reconoce. Vuelve a leer el tablero justo antes de editarlo.
