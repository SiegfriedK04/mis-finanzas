# Tarea para Codex · Pantallas de uso de IA y de keys

Trabajas en `C:\Projects\Casita Hub` (Svelte 5 con runes, Vite, iconos `@lucide/svelte`). Responde en español.

## Antes de empezar

1. Lee `docs/agentes/TABLERO.md`. Tu reserva: **solo puedes crear `web/pages/UsoIA.svelte` y `web/components/AjustesIA.svelte`**, y agregar tu entrada en la Bitácora. No edites `web/App.svelte`, `web/pages/Ajustes.svelte`, `web/lib/*` ni nada en `server/`: Claude registrará tus componentes.
2. No hagas commit ni operaciones destructivas de git. No leas `.env`, `.secrets` ni `data/`.
3. Antes de escribir, imita el estilo de las páginas existentes: `web/pages/Redes.svelte`, `web/pages/Asistente.svelte` y `web/components/Head.svelte`. Usa sus clases (`panel`, `btn`, `muted`, `small`, `eyebrow`, `tile`), las variables CSS de `web/styles.css` y las funciones `api`, `post`, `toast` y `session` de `web/lib/api.svelte.js`. Estética Apple con transparencias moderadas, controles compactos, sin desplazamiento horizontal, legible a **440 px** de ancho y con temas claro y oscuro.
4. Todos los textos van en español.

## 1. `web/pages/UsoIA.svelte` · Uso de IA

Sirve para reportes y demostraciones: cuántas llamadas hubo por módulo, tarea y proveedor, y cuáles salieron de la casa.

- `GET /api/ai/usage?days=N` (opcional `&all=0` para ver solo el propio perfil) devuelve:
  `{ since, days, totals: { calls, private, external, failed }, rows: [{ module, task, provider, route, label, calls, private, external, failed, avg_ms }] }`.
  `route` es `local`, `cli` o `fast`; `label` es su nombre visible: "Privado · local", "Privado · suscripción" o "Rápido · sin datos de la app".
- `GET /api/ai/routes` devuelve `{ local: { ready, name }, cli: string|null, fast: string|null }`, es decir, qué proveedor está activo en cada ruta.
- Arriba: selector de período (7, 30 o 90 días) y, si `session.admin`, un interruptor "Toda la casa / Solo yo" que agrega `all=0`.
- Indicadores: total de llamadas, privadas, externas y fallidas. Las externas se destacan con el color de acento y una nota: "Las llamadas externas nunca incluyen datos de la casa".
- Tarjeta de rutas activas: las tres rutas, su proveedor y su estado (activo, o "sin configurar" si es `null`).
- Tabla por módulo y tarea: módulo, tarea, proveedor, etiqueta de ruta como insignia (verde con candado para las privadas, acento con globo para `fast`), llamadas, fallidas y tiempo promedio en segundos con un decimal. A 440 px, la tabla se convierte en tarjetas apiladas.
- Botón "Copiar reporte": copia al portapapeles un texto plano con período, totales y filas, para pegarlo en un informe.
- Estado vacío amable si no hay llamadas.
- Nombres visibles de los módulos: `asistente`→Asistente, `resumen`→Resumen, `ingresos`→Ingresos, `gastos`→Gastos, `presupuesto`→Presupuesto, `compras`→Compras, `agenda`→Agenda, `proyectos`→Proyectos. De las tareas: `chat`→Chat, `daily`→Resumen diario, `weekly`→Resumen semanal, `analyze`→Analizar con IA. Si llega un valor desconocido, se muestra tal cual.

## 2. `web/components/AjustesIA.svelte` · Keys de modelos rápidos

Componente para insertar en Ajustes. Solo se muestra si `session.admin`; si no, no muestra nada.

- `GET /api/ai/keys` devuelve `{ cerebras: { configured, source }, groq: {...}, openrouter: {...} }`. `source` es `'secrets'`, `'app'` o `null`. **Nunca** trae la key.
- `POST /api/ai/keys` con `{ id, key }` guarda la key cifrada en la app y devuelve el estado.
- Para borrar: `api('/api/ai/keys', { method: 'DELETE', body: { id } })`, que también devuelve el estado.
- Una fila por proveedor (Cerebras, Groq, OpenRouter) con su estado: "Configurada en .secrets", "Configurada en la app" o "Sin configurar". Agrega un enlace para crear la key: https://cloud.cerebras.ai, https://console.groq.com/keys, https://openrouter.ai/keys (con `target="_blank" rel="noreferrer"`).
- Para guardar: `<input type="password" autocomplete="off">`. Al guardar, vacía el campo y nunca guardes la key en variables de estado más allá de lo necesario, ni en `localStorage` ni en la consola.
- Botón "Quitar" solo si `source === 'app'`. Si viene de `.secrets`, explica que se cambia con `npm run secreto` en PowerShell.
- Nota fija: "Estos modelos solo reciben preguntas generales. La app bloquea montos, nombres, agenda, tareas, equipos y red antes de enviarlas." Bajo Cerebras: "Prueba de 30 días, sin plan gratuito permanente".

## Comprobación

1. `npm run build` debe compilar sin errores ni advertencias nuevas de Svelte o de accesibilidad.
2. `npm test` debe pasar completo (hoy son 79).
3. Agrega tu entrada en la Bitácora de `docs/agentes/TABLERO.md` (qué hiciste, qué probaste y qué falta) y borra tu fila de Reservas.
