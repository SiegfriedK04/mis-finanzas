# Tarea para Codex · Pantalla para importar y cuadrar el estado de cuenta

Trabajas en `C:\Projects\Casita Hub`. Responde y escribe todo en español. Firma en el tablero como `Codex · importar pantalla`.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md` (la Bitácora tiene el contrato de `server/bank-import.mjs`, que hiciste tú). Reserva: **solo puedes editar `server/api.mjs` (solo para agregar las rutas nuevas, junto a las de gastos), `web/pages/Gastos.svelte`, y crear `web/components/ImportarEstado.svelte` y `tests/bank-import-api.test.mjs`**. Otra instancia de Codex trabaja en `server/ai-gastos.mjs`: no lo toques.
2. Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas ni muestres `.env`, `.secrets` ni nada de `data/`. **No reinicies la app** ni la ejecutes contra la base real; pruebas en memoria (mira cómo arranca la app `boot()` en `tests/api.test.mjs`).
3. Interfaz solo en español, mismo estilo que el resto (paneles, `btn`, `chip`, iconos Lucide), cómoda en iPhone a 440 px y en escritorio, temas claro y oscuro. Stephany valora sobre todo que sea rápido y claro.

## Qué construir

- **API** (sesión normal):
  - `POST /api/bank/preview` con `{ name, text }` (CSV como texto) o `{ name, pdf: base64 }` (usa el lector de PDF que ya usa la app para recibos: busca `pdfText`/`unpdf` en `server/`). Límite de tamaño razonable (mira `readJson(req, max)`). Devuelve `{ movements, matched, missing, refunds, ignored, warnings }`, cuadrando contra los gastos del rango de fechas del archivo (± 3 días). No guarda nada.
  - `POST /api/bank/import` con los movimientos que el usuario dejó marcados: crea **borradores** con `importMissing` (persona: la del perfil, `home.describe(actor).personId`). Devuelve `{ created, skipped }`. Importar dos veces no duplica.
- **Pantalla**: en Gastos, un botón "Importar estado de cuenta" que abre `ImportarEstado.svelte`:
  1. Elegir archivo (`.csv`, `.txt`, `.pdf`; si es Excel, mensaje: "Guárdalo como CSV").
  2. Resumen arriba: cuántos movimientos, cuántos ya estaban registrados, cuántos faltan, total que falta.
  3. Lista de los que faltan, todos marcados por defecto, con fecha, comercio, monto, categoría propuesta y casilla para quitar alguno. Devoluciones y advertencias aparte, plegadas.
  4. Botón "Agregar N a Por revisar" → crea borradores y lleva a la pestaña de recibos por revisar.
  - Estados vacíos y errores claros ("No reconocí movimientos en este archivo"). Nunca muestres el contenido crudo del archivo.

## Pruebas: `tests/bank-import-api.test.mjs`

Con los fixtures inventados de `tests/fixtures/banco/`: la vista previa no guarda nada; cuadra con gastos ya existentes; importar crea borradores con la persona del perfil; importar dos veces no duplica; archivo vacío o ilegible da error 400 en español; sin sesión da 401.

## Al terminar

1. `npm test` completo en verde y `npm run build` sin advertencias.
2. Entrada en la Bitácora (qué hiciste, qué probaste, qué falta) y borra tu fila de Reservas.
