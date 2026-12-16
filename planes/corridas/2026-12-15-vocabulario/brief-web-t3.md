# Brief · Claude · web tanda 3 (aprobar frases y cobertura)

Lee `docs/agentes/REGLAS.md` y la sección «Tanda 3» de `planes/corridas/2026-12-15-vocabulario/REGLAS.md`. Solo `web/**`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español, Svelte 5 con runes y el estilo de los archivos vecinos.

## Casillas
- [ ] **«Frases por aprobar»**, dentro del bloque Aprendizaje de `web/components/asistente/AjustesCasita.svelte`, solo para el administrador. Tiene:
  - el contador de pendientes en el título;
  - la lista de `GET /api/asistente/propuestas?estado=pendiente`;
  - por cada frase: el texto, la intención propuesta en palabras («Poner música», «Encender o apagar un equipo»…, según el mapa `intenciones` de la respuesta) y el origen en palabras: «Se fue a otro modelo», «Elegiste en ¿Quisiste decir?», «Marcaste 👎» o «Propuesta de Codex»;
  - los botones **Aprobar** (✓) y **Rechazar** (✕), con al menos 44 px, que mandan `POST /api/asistente/propuestas/:id`;
  - un selector para **cambiar la intención** antes de aprobar, con las opciones de `intenciones`;
  - al aprobar o rechazar, la fila sale de la lista y aparece un aviso corto;
  - si no hay pendientes: «No hay frases por revisar.»;
  - si la ruta da 404 o 403, la sección no aparece.
- [ ] **«Cobertura del vocabulario»**, un panel pequeño en `web/pages/Servidor.svelte` (Estado), solo para el administrador, con datos de `GET /api/asistente/cobertura`:
  - «Casita entiende el X % de las frases de prueba»;
  - una barra por intención, plegable;
  - los conteos de la semana: «Reglas N · Clasificador N · Otro modelo N»;
  - sin sondeo, solo al abrir y con un botón de recargar. Si la ruta da 404, no aparece.
- [ ] **Accesibilidad:** botones de al menos 44 px y etiquetas en cada selector.

## Verificación
Corre `npm run build` y `npm test`. Marca `items-web-t3.md`, anota en la bitácora y borra solo tu reserva. No reinicies la app, no uses el puerto 4300 ni toques `server/`. No lances subagentes.
