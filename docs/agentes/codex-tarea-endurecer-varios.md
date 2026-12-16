# Tarea para Codex · Endurecer login, webOS y textos de correos guardados

Trabajas en `C:\Projects\Casita Hub`. Responde a Gabriel en español. Lee primero `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`.

## Reserva (solo estos archivos)
`server/auth.mjs`, `server/webos-control.mjs`, `server/receipts.mjs`, `server/db.mjs` (solo lo del campo `data.raw` de los gastos), `tests/auth-login.test.mjs` (nuevo), `tests/webos-control.test.mjs` y `tests/recibos-raw.test.mjs` (nuevo).

Claude edita en paralelo `server/household.mjs`, `server/api.mjs` y `web/**` (salvo lo que reservó la otra tarea de Codex). Otra tarea de Codex edita `server/ai-router.mjs`, `server/ai-providers.mjs`, `server/codex.mjs` y `server/ollama-assistant.mjs`. No los toques.

Sin commit, push, `git reset`, `git checkout --` ni `git stash`. No leas `.env`, `.secrets` ni `data/`. Las pruebas usan base en memoria.

## 1. Login: espera creciente en lugar de bloqueo fijo (`server/auth.mjs` `login`)
Hoy, 5 fallos desde la misma IP bloquean 15 minutos. Como el login solo se acepta en local, todos los programas de la PC comparten el contador 127.0.0.1: cualquier proceso local puede dejar a Gabriel sin entrar mandando 5 contraseñas malas cada 15 minutos.
- Cambia a una **espera exponencial**:
  - Los 3 primeros fallos no esperan.
  - Después la espera es de 2^(n-3) segundos, con un tope de 60 s.
  - Se reinicia con un login correcto o tras 30 min sin fallos.
- Durante la espera responde «Espera N segundos antes de intentar de nuevo».
- Dentro de la ventana de espera, responde el mensaje de espera **antes** del scrypt, para no gastar CPU. Fuera de ella, verifica el hash como hoy (comparación en tiempo constante).
- Pasada la espera (como mucho 60 s), una contraseña correcta entra aunque haya fallos previos.
- Pruebas con un reloj inyectable (`now`) en `tests/auth-login.test.mjs`. No cambies la firma pública de `auth()` salvo agregar opciones con valores por defecto.

## 2. webOS sin caer a `ws://` (`server/webos-control.mjs`, cerca de las líneas 170-173)
Si falla la conexión TLS (`wss://…:3001`), hoy cae a `ws://…:3000` sin cifrar, y la clave de la TV viaja en claro por la red local.
- Solo se permite `ws://` cuando la TV **nunca** ha ofrecido TLS: guarda en el dispositivo si alguna vez conectó por `wss`. Si alguna vez lo hizo, no se cae a `ws://`; se reporta el error «La TV no respondió por conexión segura».
- Pruebas en `tests/webos-control.test.mjs` con sockets falsos.

## 3. Texto completo de correos (`data.raw`)
`server/receipts.mjs:73` guarda el correo completo en `data.raw` cuando un recibo no se pudo leer, para «Leer con Codex» después. Si el borrador se confirma o se edita a mano, el texto se queda para siempre (también en los respaldos).
- Al **confirmar** un gasto o al **guardarlo editado** (busca en `server/db.mjs` dónde cambia `status` a `confirmed` o se actualiza un gasto), elimina `data.raw`.
- Purga: una función `store.purgeReceiptRaw({ olderThanDays = 60 })` que quite `data.raw` de los borradores más viejos que eso. Llámala desde donde ya se hacen limpiezas al abrir la base, si existe ese lugar en `db.mjs`. Si no, expórtala y deja anotado que Claude la conecte al arranque.
- `rereadDraft` ya quita `raw` (línea 81): no lo cambies.
- Pruebas en `tests/recibos-raw.test.mjs` con base en memoria.

## Al terminar
1. `npm test` y `npm run build` sin errores.
2. Borra tu fila de Reservas en `TABLERO.md` y anota en la Bitácora qué hiciste, qué probaste y qué falta (en español, breve).
3. No reinicies la app.
