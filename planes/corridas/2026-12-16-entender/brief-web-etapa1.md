# Brief · Claude · web etapa 1

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-16-entender/REGLAS.md`, con el **contrato**. Solo `web/**`. Svelte 5 con runes. Tu reserva ya está en `docs/agentes/TABLERO.md`. Todo en español. Codex trabaja a la vez en `server/**`: no lo toques. Las rutas nuevas aún no existen en el servidor que corre; sigue el contrato al pie de la letra.

**No toques el aspecto del orbe.** Gabriel pidió volver exactamente al diseño anterior y ya está hecho: `.chat.azul-profundo` usa el fondo de `web/styles.css`, y `components/asistente/Orbe.svelte` tiene el halo limitado. No cambies colores, fondos, bordes ni el halo.

## Casillas
- [x] **1 · Opciones en la pantalla del orbe.** Cuando Casita responde «¡Claro! Encontré estas. ¿Cuál pongo?», con `choices`, en Enfoque (la pantalla del orbe, `pages/Asistente.svelte`) no se ve ninguna opción y Gabriel no puede elegir.
  - Muestra los botones de `choices` debajo de la respuesta, con el mismo `choose()` que usa `components/ChatMensaje.svelte`.
  - Botones de 44 px como mínimo, que se pueden tocar sin abrir la hoja.
  - Revisa también que funcione por voz: elegir diciendo «la primera».
- [x] **2 · «Aprendidas» en lugar de «Frases por aprobar».**
  - En `components/asistente/AjustesCasita.svelte`, quita la sección «Frases por aprobar» y quita la burbuja de pendientes en `App.svelte` (cerca de la línea 188, `approvals`), junto con la consulta que la alimenta.
  - Agrega una sección «Aprendidas»: lista de `GET /api/asistente/aprendidas` con la frase, lo que entendió y el origen. Los orígenes se muestran como «Aprendida con IA», «Elegida a mano», «Música elegida» y «👍».
  - Cada una tiene un botón «Olvidar» (`DELETE /api/asistente/aprendidas/:id`).
  - Texto de ayuda: «Casita aprende sola las frases que funcionaron. Si alguna está mal, olvídala.»
  - Si la ruta da 404 (servidor viejo), la sección no aparece.
- [x] **3 · Probar Casita**, en `pages/Servidor.svelte` (Estado › Servidor), solo para el administrador. Una tarjeta con dos botones:
  - **«Comprobar»** → `POST /api/asistente/probar {modo:'comprobar'}`. Debajo: «Revisa Alexa, Spotify, LG, la TV y la voz sin cambiar nada.»
  - **«Probar equipos reales»** → primero un diálogo de confirmación (`components/ConfirmDialog.svelte`): «Casita va a cambiar el ventilador de Ultron, el volumen de la TV y de la Echo, y pausar la música un momento. Todo vuelve a como estaba.». Luego `{modo:'equipos'}`.
  - Mientras corre: «Probando… hasta 1 minuto», con los botones bloqueados.
  - Resultado: una lista de `pasos` con ✓ (`ok:true`), ✗ (`ok:false`) o «—» (`ok:null`), el nombre, los ms y el `detalle`. Si `foto` es true: «Foto de la casa actualizada».

## Verificación
Corre `npm run build` sin avisos nuevos y `npm run wiki:lint`. Anota en `planes/corridas/2026-12-16-entender/bitacora.md`, bajo «Claude · web etapa 1», y borra tu fila del tablero. No reinicies la app ni uses el puerto 4300. No lances subagentes.
