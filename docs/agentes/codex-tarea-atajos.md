# Tarea para Codex · Entrada de gastos desde Atajos del iPhone (Wallet y Siri)

Trabajas en `C:\Projects\Casita Hub`. Responde y escribe todo en español. Firma en el tablero como `Codex · atajos`.

## Antes de empezar

1. Lee `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`. Reserva en la tabla: **solo puedes crear o editar `server/ingest.mjs`, `tests/ingest.test.mjs` y `docs/atajos-iphone.md`**. Otras dos instancias de Codex y Claude trabajan en paralelo en otros archivos: no toques nada más.
2. Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas ni muestres `.env`, `.secrets` ni nada de `data/`.
3. Pruebas con `openStore(':memory:')` de `server/db.mjs`; nada de red.

## Contexto

Banco General ya no manda correos por cada compra y en iPhone ninguna app puede leer las notificaciones de otra. La automatización "Transacción"/"Wallet" de Atajos (iOS 17+) sí se ejecuta al pagar con Apple Pay y entrega **Monto, Comercio, Tarjeta y Nombre** como texto. Queremos que ese atajo envíe el pago a Casita Hub por HTTPS (Tailscale) y quede registrado solo. Stephany paga casi todo con el teléfono: lo más importante es que no tenga que tocar nada.

## Qué construir: `server/ingest.mjs`

```js
export function createIngest({ store, personFor = profile => null, now = Date.now })
// → { devices(profile|null), createDevice({ profile, name }), revokeDevice({ id, profile, admin }), verify(token),
//     wallet({ device, amount, merchant, card, name, date }), parseAmount(text) }
```

- **Llaves por dispositivo**: tabla `ingest_device(id, profile, name, token_hash, created, last_used, revoked)`. `createDevice` genera una llave aleatoria (32 bytes, base64url, con prefijo `casita_`) y la devuelve **una sola vez**; se guarda solo su SHA-256. `verify(token)` compara en tiempo constante y devuelve `{ id, profile, name }` o `null` (también si está revocada). `devices(profile)` lista sin hash. Un perfil revoca solo las suyas; `admin` puede revocar cualquiera.
- **Límite**: como máximo 30 pagos por dispositivo por hora; luego lanza un `Error` con `code: 'rate_limited'`.
- **`parseAmount`**: textos que entrega Atajos según idioma y región: `"$5.80"`, `"B/.5.80"`, `"5,80 US$"`, `"USD 5.80"`, `"1,234.50"`, `"1.234,50"`, `"-5.80"` (devuelve positivo). Devuelve número con 2 decimales o `null`.
- **`wallet(...)`**: crea un gasto **confirmado** con `store.addExpense`, `source: 'wallet'`, `vendor` = comercio limpio (si viene vacío, el `name` o "Pago con Apple Pay"), `method` = `"Apple Pay · <tarjeta>"` (máx. 40 caracteres), `person_id` = `personFor(device.profile)` o la persona de tipo `household`, `note: 'Registrado por Wallet'`, fecha = `date` válida o hoy en hora de Panamá (`America/Panama`).
  - **Categoría**: primero la última categoría confirmada usada para ese mismo comercio (`lower(trim(vendor))`); si no hay, `pickCategory` de `server/ai-gastos.mjs` (léelo, **no lo edites**).
  - **Sin duplicados**: `source_key` = hash de dispositivo + monto + comercio + fecha + minuto. Un reintento en el mismo minuto devuelve `{ duplicate: true }` sin crear otro. Además, si ya existe un gasto confirmado igual (usa `store.possibleDuplicate`), créalo igualmente pero devuelve `similar: { id, date, vendor }`.
  - Devuelve `{ id, duplicate, similar, message }` donde `message` es una frase corta para que Atajos la muestre: `"Guardado: Super 99 · $12.40"`.
  - Montos inválidos o mayores a 10 000 → `Error` claro en español.
- Todo lo que escriba en la base se hace dentro de `store.asProfile(device.profile, …)` para que `created_by` quede bien.

## Guía: `docs/atajos-iphone.md`

Paso a paso para Gabriel y Stephany, en español sencillo y sin secretos:
1. Crear la llave del dispositivo en Ajustes (Claude hará la pantalla; describe que se copia una sola vez).
2. Automatización **Wallet/Transacción**: elegir tarjetas, "Ejecutar inmediatamente", acción "Obtener contenido de URL" → `POST https://<tu-equipo>.<tu-tailnet>.ts.net/api/ingest/wallet` con JSON `{ amount, merchant, card, name }` (variables de la Entrada del atajo) y encabezado `Authorization: Bearer <llave>`; luego "Mostrar notificación" con el `message` de la respuesta.
3. Atajo de Siri **"Anota un gasto"**: "Dictar texto" → `POST .../api/ingest/dictado` con `{ text }` → "Decir" el `answer` de la respuesta.
4. Requisitos (Tailscale activo en el iPhone) y qué hacer si falla. Menciona que la automatización a veces no se ejecuta y que el cuadre mensual con el estado de cuenta cubre lo que se escape.

## Pruebas: `tests/ingest.test.mjs`

Como mínimo: llave mostrada una vez y solo hash guardado; llave falsa o revocada no verifica; un perfil no revoca la del otro; `parseAmount` con todos los formatos de arriba; el pago queda confirmado con persona, método, fecha de Panamá y categoría recordada; reintento en el mismo minuto no duplica; límite de 30 por hora; montos inválidos.

## Al terminar

1. `npm test` completo en verde (hoy son 100 más las tuyas).
2. Entrada en la Bitácora (qué hiciste, qué probaste, qué falta) y borra tu fila de Reservas.
3. **No conectes** nada en `api.mjs`, `index.mjs` ni `web/`: lo hará Claude. Deja en la Bitácora el contrato exacto.
