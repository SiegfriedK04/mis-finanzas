# Brief · Claude · web

Lee primero `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-motor-fases-2-3/REGLAS.md`, que tienen los contratos de la API. Codex hace el servidor al mismo tiempo: programa contra el contrato y, si la ruta falla, muestra un error amable. Solo `web/**`. Svelte 5 con runes, todo en español. Reserva en `docs/agentes/TABLERO.md` como «Claude · web 2». No lances subagentes. Respeta el diseño azul futurista que ya tiene el asistente (`.azul-profundo`, el orbe y las burbujas de vidrio).

## Casillas
- [x] **👍/👎** en cada respuesta del asistente (`web/components/ChatMensaje.svelte`), discretos, con la opinión guardada (`feedback` del historial) y `POST /api/assistant/feedback`. Con 👎 se abre un campo «¿Qué esperabas?» (opcional, 300 caracteres) y «Enviar». Gracias breve.
- [x] **¿Quisiste decir…?:** si la respuesta trae `quisiste: true`, sus `choices` se ven como chips; al elegir, además de `ask(text)`, se envía `POST /api/assistant/eleccion { frase: <la pregunta original>, intent }`.
- [x] **Panel «Aprendizaje»** en `web/pages/Asistente.svelte`, panel lateral, solo para el administrador. Reemplaza o amplía el bloque «no entendido».
  - Cifras: % que responde el motor y reparto por proveedor (barra apilada sencilla con `--serie-*` de `styles.css`).
  - Listas: lo no entendido (con quitar), los 👎 con lo que esperaban, lo deshecho y lo que contestó otro proveedor.
  - Fuente: `GET /api/assistant/aprendizaje?dias=30`, con selector de 7, 30 o 90 días.
- [x] **Tarjeta de guía** en `ChatMensaje.svelte` cuando llega `guia`: título, barra de progreso (`paso/total`), resumen de lo ya respondido (chips con campo y valor), la pregunta y sus opciones, y «Cancelar plan» (manda «cancela el plan»).
- [x] **Tarjeta de plan** cuando llega `plan`:
  - Costos por partes con total y montos en USD (usa `money` de `web/lib/fmt.js`).
  - Itinerario plegable por día.
  - Clima del mes (mín., máx. y lluvia).
  - Ahorro mensual sugerido.
  - Pendientes.
  - Botones de crear, que vienen en `choices`/`action`, con el mecanismo actual de confirmar.
  - Si el conocimiento está vencido, el aviso del servidor se ve.
- [x] Revisa que todo se vea bien en el teléfono (390 px) y en la PC.

## Verificación
- `npm run build` y `npm test`. No reinicies la app ni uses el puerto 4300.
- Anota en `planes/corridas/2026-12-15-motor-fases-2-3/bitacora.md` y borra tu fila del tablero.
