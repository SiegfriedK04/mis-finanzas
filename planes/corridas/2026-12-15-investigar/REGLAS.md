---
titulo: Corrida 2026-12-15 · Fase 5, Casita investiga con Claude o Codex
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Corrida 2026-12-15 · Casita investiga en internet

Plan aprobado por Gabriel el 15-dic. Antes de empezar, lee `docs/agentes/REGLAS.md`, que manda sobre todo lo demás.

**La idea:**
- **Casita** conversa y junta lo que falta. Arma una **ficha** genérica y se la muestra a Gabriel. Con su permiso («Buscar»), Claude Code o Codex investigan en internet y devuelven JSON con fuentes. Con eso, Casita arma el plan en la PC y lo cruza con las finanzas locales.
- **Más tarde**, «Revisar con internet» compara el plan guardado con cómo está todo ese día.

## Agentes
| Agente | Encargo | Puede tocar |
| --- | --- | --- |
| Codex · investigar | [brief-codex-investigar.md](brief-codex-investigar.md) | `server/**`, `tests/**`, `scripts/evaluar-asistente.mjs` |
| Claude · web | [brief-claude-web.md](brief-claude-web.md) | Solo `web/**` |

## Privacidad (obligatorio)
- **La ficha se arma con campos fijos**, nunca copiando el texto del usuario:
  - **viaje:** destino, ciudad, fechas, viajeros, presupuesto del plan, estilo, intereses de una lista, zona y origen «Ciudad de Panamá»;
  - **compra:** artículo, características, presupuesto y marca;
  - **recomendación:** tema y datos técnicos sin nombres.
- **`revisarPrivacidad(ficha)` rechaza** nombres de perfiles y apodos, correos, teléfonos, IP, MAC y cualquier monto que no sea el presupuesto del plan. Ingresos, gastos, saldos y ahorros **nunca** salen.
- **Nada se busca sin que se toque «Buscar»**, salvo el seguimiento de precio que el usuario active.
- **Límite:** 15 búsquedas al día entre los dos perfiles.
- **La CLI recibe solo la ficha:** sin `<datos>`, historial ni nombre.

## Contrato (servidor ↔ web)
La respuesta del asistente (`POST /api/assistant/ask` y el historial) puede traer:
```js
ficha?: { id, tipo:'viaje'|'compra'|'recomendacion', lineas:[string], estado:'borrador'|'buscando'|'lista'|'error' }
// + choices [{label:'Buscar', text:'buscar ficha <id>', primary:true}, {label:'Cambiar', text:'cambiar ficha <id>'}]
investigacion?: { id, estado:'buscando'|'lista'|'error', desde: ISO }
resumenVoz?: string            // 2–3 frases; es lo que se lee en voz alta (si falta, se usa answer)
plan?: { ...lo actual (titulo, fechas, costos, itinerario, clima, ahorro, pendientes, aviso),
  id?: string,                 // plan guardado
  investigado?: 'AAAA-MM-DD',
  secciones?: [{ clave, titulo, items:[{ nombre, detalle?, precio?, precioTexto?, zona?, horario?, enlace?, elegido?, elegir?:{ text } }] }],
  fuentes?: [{ dato, url, consultado }] }
```
Las claves de `secciones` son: `hospedaje`, `vuelos`, `comida`, `lugares`, `transporte`, `requisitos`, `avisos`, `modelos` y `tiendas`.

**Rutas nuevas:**
- `GET /api/assistant/investigacion/:id` → `{ estado, mensaje? }`. La web la consulta cada 5 s **solo mientras** el estado sea `buscando`. Es la propia app, no un equipo de la red.
- Al terminar, el servidor agrega el mensaje con el plan al historial y manda un aviso push al perfil.
- `GET /api/assistant/planes` → `[{ id, titulo, tipo, investigado, actualizado }]`.
- `GET /api/assistant/planes/:id` → `{ plan }`.
- `POST /api/assistant/planes/:id/revisar` → `{ investigacion }`. Envía solo la parte genérica del plan.

## Reglas
- No se toca `data/`, `.env` ni `.secrets`. Nada de commit, push ni git destructivo. No se reinicia la app ni se usa el puerto 4300.
- Las pruebas usan una CLI falsa: **nunca** llamar a Claude ni a Codex de verdad desde las pruebas.
- Todo en español. Al terminar: [bitacora.md](bitacora.md) y borrar la fila del tablero.
