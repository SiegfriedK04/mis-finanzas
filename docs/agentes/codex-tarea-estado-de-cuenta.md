# Tarea para Codex · Importar y cuadrar el estado de cuenta de Banco General

Trabajas en `C:\Projects\Casita Hub`. Responde y escribe todo en español. Firma en el tablero como `Codex · estado de cuenta`.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md`, `docs/agentes/TABLERO.md` y `memoria/importacion-bancaria.md`. Reserva en la tabla: **solo puedes crear `server/bank-import.mjs` y `tests/bank-import.test.mjs`** (y fixtures inventados dentro de `tests/fixtures/banco/`). Otras instancias trabajan en paralelo en otros archivos: no toques nada más.
2. Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas ni muestres `.env`, `.secrets` ni nada de `data/`. Los datos de prueba son **inventados**; nada real.
3. Sin dependencias nuevas. Para PDF ya existe `unpdf` en el proyecto (mira cómo se usa en `server/`), pero tu módulo recibe el **texto ya extraído**: las funciones son puras y se prueban sin archivos reales.

## Contexto

Las compras con tarjeta física, en línea o las que la automatización del iPhone no capture tienen que aparecer igual. Una vez al mes, Gabriel descarga el estado de cuenta o los movimientos de la Banca en Línea de Banco General (CSV, o PDF; si es Excel lo guardará como CSV) y lo sube. La app debe cuadrarlo con lo ya registrado y proponer como **borradores** solo lo que falte. No conocemos el formato exacto: hazlo tolerante y detecta columnas por su encabezado.

## Qué construir: `server/bank-import.mjs`

```js
export function parseCsv(text)            // → { movements, warnings }
export function parsePdfText(text)        // → { movements, warnings }
export function parseStatement({ name, text }) // elige por extensión o contenido
export function reconcile({ movements, expenses, days = 3 }) // → { matched: [{ movement, expense }], missing: [movement], extra: [expense] }
export function importMissing(store, { movements, personId = null, file = '' }) // → { created, skipped }
```

- **Movimiento**: `{ date: 'YYYY-MM-DD', description, amount (positivo), kind: 'charge'|'payment'|'refund'|'fee'|'interest', card: últimos 4 o null, reference: string|null }`.
- **CSV**: separador `,` `;` o tabulador; comillas; BOM; filas de título antes del encabezado; encabezados en español o inglés con o sin acentos (Fecha, Fecha de transacción, Fecha de proceso/posteo, Descripción, Concepto, Comercio, Referencia, Débito, Crédito, Monto, Cargo, Abono, Tarjeta, Date, Description, Amount, Debit, Credit). Una columna Monto con signo, o Débito/Crédito separadas. Fechas `dd/mm/aaaa`, `dd-mm-aa`, `aaaa-mm-dd`, `dd/MMM/aaaa` y `dd MMM aa` con meses en español o inglés (`ene`, `ENE`, `jan`…). Montos `B/.1,234.50`, `$5.80`, `(5.80)`, `-5.80`, `5.80-`, `1.234,50`.
- **Clasificación**: pagos a la tarjeta ("PAGO", "SU PAGO", "ABONO", "PAYMENT") → `payment`; devoluciones/reversos ("DEVOLUCION", "REVERSO", "CREDITO") → `refund`; cargos del banco ("COMISION", "CARGO POR", "ITBMS", "MEMBRESIA", "SEGURO") → `fee`; "INTERES" → `interest`; el resto → `charge`. Limpia descripciones típicas (códigos de autorización, ciudades `PANAMA PA`, asteriscos, espacios repetidos) y deja el comercio legible (`"UBER *TRIP"` → `"Uber Trip"`).
- **PDF**: texto de un estado de cuenta (líneas con fecha de transacción, fecha de proceso, descripción y monto, a veces con `CR` al final para créditos). Ignora encabezados, totales, saldos y avisos legales. Devuelve `warnings` con las líneas que parecían movimientos pero no se pudieron leer.
- **`reconcile`**: empareja cada cargo con un gasto ya registrado (confirmado o borrador) por monto exacto (±0.01) y fecha dentro de `days`; si hay varios candidatos, el de comercio más parecido (normaliza acentos y mayúsculas; primera palabra o similitud simple) y la fecha más cercana. Cada gasto se usa una sola vez. `payment`/`interest` no se emparejan ni se importan; `refund` va aparte en `missing` con su `kind`.
- **`importMissing`**: crea **borradores** (`status: 'draft'`, `source: 'bank'`) con `source_key` estable (hash de fecha + monto + descripción + referencia) para que subir el mismo archivo dos veces no duplique; categoría con `pickCategory` de `server/ai-gastos.mjs` (léelo, no lo edites) o la última usada para ese comercio; `data: { file, reference, card, kind }`; `method: 'Tarjeta ····1234'` si hay tarjeta. Comisiones → categoría "Bancos y comisiones". Devoluciones no se importan como gasto: solo se reportan.

## Pruebas: `tests/bank-import.test.mjs`

Fixtures inventados (al menos 3 CSV de formatos distintos y 1 texto de PDF) en `tests/fixtures/banco/`. Como mínimo: cada formato de fecha y monto; Débito/Crédito y Monto con signo; filas de título y BOM; clasificación de pagos, devoluciones, comisiones e intereses; PDF con `CR` y líneas basura; cuadre con varios candidatos y sin reutilizar gastos; importar dos veces no duplica; los borradores salen en "recibos por revisar" (`status: 'draft'`).

## Al terminar

1. `npm test` completo en verde.
2. Entrada en la Bitácora con el contrato exacto, qué probaste y qué falta, y borra tu fila de Reservas. **No conectes** nada en `api.mjs`, `index.mjs` ni `web/`: lo hará Claude.
