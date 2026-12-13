# Reglamento de agentes · Casita Hub

Reglas únicas para Claude Code, Codex y cualquier otro agente que trabaje en este repositorio. Si algo de aquí choca con otro documento, manda este.

## Qué es Casita Hub

App privada de Gabriel y Stephany en Panamá para manejar juntos la casa: finanzas compartidas en dólares, agenda, compras, proyectos, dispositivos y red. Corre en la PC de Gabriel, con Windows, y se abre desde esa PC y desde dos iPhone 17 Pro Max.

- **Gabriel** administra y desarrolla. **Stephany** prefiere la vista rápida.
- La interfaz y todos los mensajes van **solo en español**.
- Stack: Svelte 5 (runes) + Vite en `web/`; Node ≥ 22 sin frameworks en `server/`; SQLite (`node:sqlite`) en `data/finanzas.db`.
- Un solo servidor en `127.0.0.1:4300`. Se publica por **Tailscale Serve** (HTTPS privado), solo para los dos perfiles autorizados. No se abren puertos ni otros túneles.

## Orden de lectura al empezar

1. Este archivo.
2. `memoria/MEMORIA.md`: hechos y decisiones. Abre solo las notas relacionadas con tu tarea.
3. `planes/README.md`: el catálogo de planes. Abre el plan de tu tarea.
4. `docs/agentes/TABLERO.md`: quién tiene reservado cada archivo.
5. En una corrida multiagente, lee **solo** tu `brief-<agente>.md` y tu `items-<agente>.md` dentro de `planes/corridas/<corrida>/`.

## Agentes y cuentas

| Agente | Cuenta | Uso recomendado |
| --- | --- | --- |
| Claude Code | Claude Pro de Gabriel | Coordinar, diseñar, revisar e integrar |
| Codex | ChatGPT Plus de Gabriel | Tareas de código bien delimitadas, con sus pruebas |
| Ollama `qwen3:4b` | Local | Asistente de la app con datos privados |
| Groq / OpenRouter / Cerebras | Keys gratuitas en `.secrets` o en la app | En Auto: solo preguntas generales. En Rápido elegido a mano: la pregunta tal como se escribe, sin nombres, números largos, correos, enlaces ni IP. **Nunca datos guardados en la app** ni claves. Si la pregunta necesita precios o datos actuales, Groq la busca en la web (`groq/compound`) con la misma limpieza |

- Claude lanza a Codex con la CLI que trae la app de Codex: `codex exec -m <modelo> -c 'approval_policy="never"' -s workspace-write -C <repo>`. La ruta sale de `Get-AppxPackage OpenAI.Codex`. El modelo se pasa explícito porque el de la configuración puede estar desactualizado.
- Las dos suscripciones tienen una ventana de 5 h y un límite semanal. El tab **Equipo AI** muestra cuánto queda. Reparte el trabajo para no agotar una sola cuenta.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas, con base en memoria: no toca datos reales |
| `npm run build` | Compila `web/` en `dist/`. Obligatorio si cambiaste algo en `web/` |
| `npm run check` | Diagnóstico de la instalación. Empieza por aquí si algo no arranca |
| `npm run secreto` | Gabriel agrega o cambia un secreto en `.secrets` (entrada oculta) |
| `npm run wiki:lint` | Revisa `memoria/` y `planes/`: notas huérfanas o viejas, enlaces rotos, secretos |
| `iniciar.cmd` | Abre la app minimizada si no está corriendo |

## Nunca

- Mostrar, copiar, leer o subir `.env`, `.secrets`, `data/`, credenciales de Codex o Claude, cookies, tokens o contraseñas. Para verificar, usa solo "existe sí/no" o "configurado sí/no".
- Borrar, mover o sobrescribir `data/finanzas.db`. Antes de cualquier cambio de esquema o de datos, la app debe estar cerrada y hay que copiar `finanzas.db`, `-wal` y `-shm` a `data/finanzas-respaldo-AAAAMMDD-HHMMSS-motivo.db*`.
- Hacer `git reset`, `git checkout --`, `git stash`, `push --force`, ni un commit o push sin que Gabriel lo pida.
- Enviar datos de la casa (montos, nombres, agenda, tareas, equipos, red) a los modelos rápidos externos.
- Dar herramientas, internet o acceso a archivos al extractor de recibos (`server/codex.mjs`): los recibos los escribe gente de afuera.
- Abrir instancias, terminales o pestañas duplicadas de la app.
- Mezclar la privacidad: lo marcado "Solo para mí" y el historial del asistente son de cada perfil.

## Cómo se comparte el árbol

- **Reservas:** antes de editar, anota tus archivos en `docs/agentes/TABLERO.md`. Si corren varias instancias del mismo agente, cada una firma su fila con su tarea (`Codex · lint`, `Codex · equipo`) y al terminar **borra solo la suya**. No toques lo reservado por otro agente. Una reserva sin señal por 2 h queda libre: el otro agente puede tomarla, anotándolo en la Bitácora.
- **Al terminar:** borra tu reserva y escribe en la Bitácora qué hiciste, qué probaste y qué falta. Si solo esperas una respuesta de Gabriel, también libera la reserva: el tab Equipo AI muestra "Trabajando" mientras haya una reserva vigente y el agente tenga una sesión abierta.
- **Corridas multiagente:** copia `planes/equipo/PLANTILLA-CORRIDA.md`.
- **Contratos:** cuando dos agentes trabajan sobre la misma interfaz, el contrato se escribe primero en el tablero o en el brief, y cada uno lo respeta.

## Antes de dar algo por terminado

1. Pruebas específicas y luego `npm test`.
2. `npm run build`, si cambiaste algo en `web/`.
3. Si cambiaste `server/` o `web/`, reinicia la app: cierra la ventana "Mis Finanzas" (solo la que abrió tu sesión, por su ID de proceso) y ábrela con `start "Mis Finanzas" /min cmd /k npm start`. Confirma que haya un solo proceso escuchando en 4300.
4. Actualiza el plan (marca las casillas), la Bitácora y, si aprendiste algo duradero, una nota en `memoria/`.
5. `npm run wiki:lint` sin errores.
6. Di con precisión qué comprobaste y qué quedó pendiente.

## Memoria y planes

- **Memoria** (`memoria/`): una nota por hecho, con frontmatter (`name`, `description`, `type`: usuario, decision, proyecto o referencia, y `actualizado`). Agrega una línea en `memoria/MEMORIA.md` y enlaza las notas relacionadas con `[[slug]]`. Actualiza la nota existente en lugar de duplicarla, y nunca guardes secretos ni datos financieros reales.
- **Planes** (`planes/`): un archivo por proyecto o función, con frontmatter (`titulo`, `estado`: activo, pausado o hecho, `actualizado` y `responsable`) y casillas que se marcan al terminar. Cada plan tiene su línea en `planes/README.md`.
