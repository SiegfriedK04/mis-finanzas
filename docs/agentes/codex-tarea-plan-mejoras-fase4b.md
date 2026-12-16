# Tarea para Codex · Plan de mejoras, fase 4b: decisiones tomadas

Trabajas en `C:\Projects\Casita Hub`. Responde en español. Lee primero `docs/agentes/REGLAS.md` y `docs/agentes/TABLERO.md`. El plan está en `docs/agentes/plan-mejoras-2026-12.md`.

Gabriel delegó estas decisiones en Claude (14-dic). Ya están tomadas: impleméntalas tal cual. Sigue el mismo método que en las fases 2 y 4:
- comprueba primero si el problema sigue existiendo;
- escribe la prueba antes del arreglo;
- corre `npm test`;
- anota una línea en la Bitácora: `2026-12-14 · Codex · Fase 4b · <ID> · …`.

1. **BUG-5** · Ningún pago fijo es de «cuando llegue».
   - En `markRecurringPaid`, aplica la ventana de 7 días de adelanto a **todos** los pagos, no solo a los automáticos. Un recibo de antes de esa ventana solo se asocia al gasto y no mueve `next_due`.
   - Un recibo atrasado avanza desde `r.next_due` (repite hasta quedar después de `e.date`) y conserva el día ancla. Nunca debe cambiar el día de vencimiento.
   - Pruebas: un recibo de un mes antes no mueve `next_due`; uno 5 días tarde avanza un ciclo y conserva el día.
2. **SEC-3** · Recibos de correo.
   - `autoConfirmExact` sigue activo por defecto, pero un recibo solo cuenta como «exacto» si `Authentication-Results` trae `dkim=pass` o `dmarc=pass` con el dominio del remitente esperado. Si no, queda como **borrador**.
   - Las facturas XML de la DGI solo son exactas con esa misma verificación del correo.
   - Un pago fijo solo avanza con un recibo verificado. Si no está verificado, se asocia al gasto sin mover `next_due`.
   - Pruebas: un remitente falsificado queda en borrador y no mueve `next_due`; uno verificado se confirma.
   - Si la cabecera no llega por la vía actual (IMAP), anótalo en la Bitácora y aplica la regla igual: sin verificar, borrador.
3. **SEC-4** · Privacidad con modelos en la nube.
   - Los elementos con `private_for` (agenda, tareas y lo que sea «Solo para mí») **nunca** van en el contexto que se manda a la ruta `cli` ni a ningún proveedor que no sea local.
   - El resto del comportamiento de la ruta `cli` se queda igual.
   - Prueba: un evento privado no aparece en el prompt de `cli`.
4. **BUG-10** · Fechas de los CSV de bancos.
   - Detecta el orden por archivo: si alguna primera parte pasa de 12, es día/mes; si alguna segunda parte pasa de 12, es mes/día.
   - Si no se puede saber, usa día/mes (Panamá) y devuelve un aviso que la vista previa pueda mostrar.
   - Pruebas: un archivo en formato de EE. UU. se lee como mes/día; uno ambiguo trae el aviso.
5. **BUG-11** · Signos de los movimientos.
   - Clasifica como ingreso o transferencia «deposito», «transferencia recibida» y «planilla».
   - Aplica la regla del signo solo cuando coincide con las palabras clave; si no coincide, deja un aviso.
   - Usa la prueba con los movimientos que da el plan.
6. **SEC-8** · En la salida de `mcp-tools.mjs`, marca los campos que vienen del correo (comercio, resumen, nota) como contenido no confiable. Si es más simple, omite el texto libre.
7. **SEC-11** (solo la parte segura) · `sealer()` debe negarse a guardar secretos en texto plano cuando falta `APP_SECRET`: tiene que lanzar un error claro.
   - **No** cambies los respaldos locales.
   - **No** cambies la forma de arrancar.
   - En `scripts/setup-env.mjs`, cambia el consejo de guardar una copia de `.env` junto a los respaldos: recomienda guardarlo en un gestor de contraseñas.

## Reserva
- `server/**`, salvo `household.mjs`.
- `tests/**`.
- `scripts/setup-env.mjs`.

Claude edita `README.md` y `web/**`. **No los toques.** Si para mostrar el aviso de BUG-10 hace falta tocar la pantalla, anota en la Bitácora qué campo devuelve el servidor y Claude lo muestra.

## Reglas
- No hagas commit, push, `git reset`, `git checkout --` ni `git stash`.
- No leas `.env`, `.secrets` ni `data/`.
- No reinicies la app.
- Las migraciones deben ser seguras con datos reales.
- Al terminar, corre `npm test` y `npm run wiki:lint`, y borra tu fila de Reservas.
