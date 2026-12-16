# Brief · Codex · TV desde Siri

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-15-revision-0855/REGLAS.md`. Solo `server/**`, `tests/**` y `scripts/evaluar-asistente.mjs`. Tu reserva ya está en `docs/agentes/TABLERO.md`. Español.

## Lo que pasó
Gabriel usó el nuevo atajo de Siri «Casita» (`POST /api/ingest/dictado`, módulo `atajos`) para encender la televisión. Casita contestó, en sus palabras, que «no podía hacer ese control por esta conexión». Parece el aviso `«<equipo> no ofrece ese control con la conexión actual»` de `server/asistente/hogar.mjs` (~línea 219, cuando `disponible(d, o)` es falso).

**Equipos de la casa:**
- **Ultron**: aire, por ThinQ.
- **Jarvis**: aparece como «desconectado de LG ThinQ»; puede ser otro aire u otra TV registrada en ThinQ.
- **LG webOS TV UA8000PSB**: TV local por webOS, en `server/thinq.mjs` (`localEntities`, `tvView` y `wake_available` si se conoce la MAC).

La TV estaba apagada.

## Casillas
- [ ] **Reproduce con pruebas** usando fuentes falsas. Frases: «enciende la tele», «enciende la televisión», «prende la tv», «enciende la televisión, por favor» y «Casita, enciende la tele».
  - Por la ruta del dictado y por el chat normal.
  - Con la TV local apagada, con MAC y sin MAC.
  - Con y sin una TV duplicada de ThinQ (`DEVICE_TV` sin controles) además de la local.
  - También con una lista vieja de la caché nueva (tope de 2.5 s).

  Encuentra cuál camino da ese aviso.
- [ ] **Corrige:**
  - Si hay una TV de ThinQ sin controles y una TV webOS local, son la misma pantalla: para las órdenes usa la que tiene el control (la local), o fusiónalas.
  - «Encender» una TV apagada usa `power_on` (Wake-on-LAN) cuando `wake_available`.
  - Para actuar, la lista debe ser fresca, o al menos no la caché vieja sin las acciones.
  - Si de verdad no se puede, el aviso debe decir por qué y qué hacer, no «con la conexión actual».
- [ ] **Siri no puede mostrar botones:** si la orden pide confirmación o elegir entre equipos, la respuesta del dictado (`mensajeSiri`) lo dice en una frase («Tengo dos televisores: … Di "enciende la de la sala"»).
- [ ] Agrega las frases al evaluador.

## Verificación
`npm test`, `node scripts/evaluar-asistente.mjs` y `npm run wiki:lint`. Anota en la `bitacora.md` de la corrida y borra tu reserva. No reinicies la app.
