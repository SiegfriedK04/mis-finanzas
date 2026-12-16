# Brief · Codex · investigar

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-investigar/REGLAS.md`, que traen la privacidad y el contrato. Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español. A la vez, un agente de Claude cambia `web/**` contra el mismo contrato.

## Ejemplo de Gabriel
> «Quiero ir a Colombia en diciembre, del viernes 18 al lunes 21. Ayúdame a armar un plan.»

1. **Preguntas.** Casita saca el país, las fechas (18 al 21 de diciembre de 2026, 3 noches) y el tipo, y pregunta solo lo que falta, con botones:
   - ciudad: Bogotá, Medellín, Cartagena o «Recomiéndame»;
   - viajeros;
   - presupuesto total, o «Recomiéndame»;
   - estilo: económico, medio o cómodo;
   - intereses: comida, cultura, naturaleza, fiesta, compras o descanso;
   - zona, o «Recomiéndame»;
   - qué investigar. Por defecto: hospedaje, comida, lugares, transporte, vuelos, requisitos de entrada, clima y eventos o feriados.
2. **Ficha:** muestra la ficha (`ficha.lineas`) con Buscar y Cambiar.
3. **Búsqueda:**
   - Con Buscar, investiga en segundo plano. Responde enseguida «Estoy investigando, te aviso» con `investigacion`.
   - Al terminar, valida, arma el plan **en local** con las finanzas y lo agrega al historial.
   - Manda un aviso push («Tu plan de Medellín está listo»).
4. **El plan:**
   - `resumenVoz` de 2–3 frases: total, si entra en el presupuesto, la zona recomendada y «te dejé el plan en pantalla».
   - Secciones con 3 hoteles por zona, restaurantes, lugares, transporte, vuelos, requisitos y avisos.
   - El ahorro por quincena hasta la fecha del viaje, con `ahorro()` o `consejos.mjs`.
   - Los botones actuales para crear la meta, el proyecto, las fechas y los recordatorios.
   - Si hay varias zonas, pregunta cuál.
   - `elegir` en cada hotel para recalcular.

## Casillas
- [x] **`server/asistente/investigar.mjs`** (nuevo): `armarFicha(tipo, datos)`, `revisarPrivacidad(ficha, {perfiles, apodos})`, `investigar(ficha)` como trabajo en segundo plano, `validar(tipo, json)` y `resultado(id)`.
  - **Esquemas JSON** por tipo: `viaje`, `compra`, `recomendacion` y `revision_plan`.
  - **Fuentes:** cada dato con `fuente` https y `consultado`.
  - **Validación:**
    - rangos razonables;
    - fuentes `https://`;
    - texto sin HTML;
    - montos numéricos;
    - si es inválido, mensaje claro y nada se guarda.
  - **Límite:** 15 al día, con caché de 48 h por ficha igual.
- [x] **Llamada a la CLI** (`server/ai-providers.mjs`): una nueva `investigar(ficha, schema)` que reusa `run`, `resolveCli` y la carpeta temporal de `analyze()`.
  - **Claude:** `-p --output-format json --json-schema … --allowedTools WebSearch,WebFetch --strict-mcp-config --no-session-persistence --setting-sources '' --disable-slash-commands` y un system prompt de investigador: solo hechos con fuente, en USD, desde Panamá, y «no sé» si no hay fuente.
  - **Codex:** `exec --search` con `--output-schema`, `--sandbox read-only` y `features.shell_tool=false`.
  - **Orden:** Claude primero, Codex de respaldo; 3 min como máximo.
  - **Qué recibe:** **solo la ficha**.
- [x] **Tabla `ai_investigacion`** en `server/db.mjs`: id, perfil, tipo, ficha, resultado, estado, error, creado, terminado y `plan_id`. Tabla `ai_plan` para «Mis planes»: id, perfil, tipo, título, plan JSON, investigado y actualizado. Las investigaciones se borran a los 90 días.
- [x] **Conversación:** viaje genérico a cualquier destino (`planes/viaje.mjs`). Nueva York sigue como respaldo sin internet («sin verificar»). Compra (`planes/casa.mjs` `compra_grande`): ficha con artículo, características, presupuesto y marca; pide tiendas en Panamá (Panafoto, Multimax, Novey, Doit Center, Amazon con courier), con precio, garantía, enlace y opiniones.
  - **Integración:** el paso «investigar» se integra en `server/asistente/conversacion.mjs`.
  - **Frases que entiende:** «léeme el hospedaje», «¿qué hay para comer?», «¿qué hacemos el sábado?» responden solo esa sección (`resumenVoz` corto) del último plan.
- [x] **Rutas del contrato** en `server/api.mjs`, por perfil: la investigación, los planes y `revisar`. Revisar envía solo la parte genérica del plan y devuelve qué cambió; Casita recalcula en local.
- [x] **Seguimiento de precio** (opcional, por pedido: «avísame si baja»): una búsqueda por semana de ese artículo, con aviso solo si baja. Se apaga con «deja de seguir».
- [x] **Pruebas** con una CLI falsa (inyectar `spawnImpl`; nunca llamar a la real):
  - la ficha no lleva nombres, apodos, correos, IP, MAC ni montos de las finanzas, aunque el texto los traiga;
  - el JSON inválido, sin fuentes o fuera de rango se rechaza;
  - un resultado válido arma el plan con ahorro local;
  - el límite diario;
  - revisar solo envía la parte genérica;
  - el flujo completo de Colombia y el de la lavadora.

  Agrega las frases de inicio al evaluador.

## Verificación
`npm test`, `node scripts/evaluar-asistente.mjs` (77/77 + 9/9 o más) y `npm run wiki:lint`. Marca `items-codex-investigar.md`, anota en `bitacora.md` y borra tu reserva. En `planes/asistente-acciones-y-planes.md`, cambia el texto de la fase 5 a «Investigación en vivo con Claude o Codex» y marca lo hecho. No reinicies la app.
