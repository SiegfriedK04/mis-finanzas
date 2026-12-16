---
titulo: Motor del asistente · acciones, planes guiados y aprendizaje
estado: activo
actualizado: 2026-12-15
responsable: Claude
---

# Motor del asistente · acciones, planes guiados y aprendizaje

Continúa [Motor propio del asistente](asistente-motor-propio.md). Plan aprobado por Gabriel el 14-dic en modo plan.

**Objetivo:** que el motor propio (`server/asistente/`) maneje Casita conversando, arme planes guiados (empezando por un viaje a Nueva York) y aprenda con el uso hasta poder retirar qwen3.5:9b.

**Alcance:** todo lo de la casa y lo que sale de ella con naturalidad (por ejemplo, el clima del destino de un viaje). Lo totalmente ajeno («me duele el esternocleidomastoideo») se declina con amabilidad. **Fuera por ahora:** borrar equipos, cambiar la red y reiniciar Casita desde el chat.

## Cómo se comporta
- **Lo seguro se hace directo** y se informa con «Deshacer»: equipos, música, crear un evento o un recordatorio. El mensaje usa el resultado real; si algo falla, lo dice.
- **Lo que borra o cambia algo guardado se confirma** con un botón (y «Cancelar»): corregir o quitar gastos, mover o quitar eventos.
- **Si falta un dato o hay varias opciones, salen botones** («¿Dónde pongo Crushed?» → [Echo Dot] [TV de la sala] [iPhone]).
- **Órdenes compuestas:** «enciende a Ultron y ponlo en modo frío» son dos órdenes; «lo/la» es el último equipo nombrado.

## Fase 1 · Controlar Casita desde el chat
- [x] Catálogo de acciones `server/asistente/acciones.mjs`; `/api/assistant/actions/confirm` le pregunta primero y conserva los tipos antiguos. Auditoría sin contenido en `ai_accion`.
- [x] **1a Equipos** (`hogar.mjs`): nombres propios («Ultron»), órdenes compuestas, modo y ventilador del aire («en 2», «medio»), encender la TV si Casita conoce su dirección, volumen, «apaga todo», ejecución directa con «Deshacer» al estado anterior.
- [x] **1b Música** (`musica.mjs`): «reproduce Crushed de Freya Skye» busca la canción y ofrece los aparatos como botones (Spotify y Echo vía Alexa); con el aparato en la frase suena directo. Pausa, siguiente y «¿qué suena?» siguen en `ollama-assistant.mjs`.
- [x] **1c Gastos** (`gastos.mjs`): corregir el monto y quitar, con antes y después y confirmación. Agregar sigue en el dictado.
- [x] **1d Agenda** (`agenda.mjs`): crear eventos con fechas y horas relativas (directo, con «Deshacer»); mover y quitar con confirmación.
- [x] **1e Recordatorios y alarmas** (`agenda.mjs`, tabla `ai_recordatorio`): a una hora o «en 20 minutos», con aviso al teléfono (categoría «Recordatorios y alarmas del chat», encendida por defecto); las alarmas también las anuncia la Echo. «Cuando lleguemos a casa» se envía con el Atajo «Llegué a casa» (`/api/ingest/llegada`, guía en `docs/atajos-iphone.md`). Ver y quitar recordatorios.
- [x] 1e llegada sin Atajos (`server/llegadas.mjs`): cada perfil elige su teléfono en Ajustes › Avisos; Casita solo escucha la red (DHCP y mDNS, en segundos); no hace pings ni consultas a los equipos (pedido de Gabriel: nada de tráfico constante). Cuenta como llegada si llevaba 20 min sin verse. El Atajo queda opcional.
- [ ] Comprobar en casa que la laptop oye al iPhone al conectarse (el 14-dic oyó mDNS de la TV y otro equipo; DHCP no se pudo ver sin un teléfono entrando).
- [x] **1f Navegar:** «abre la agenda» da un botón que lleva a la sección.
- [x] Crear tareas de proyectos desde el chat.
- [x] TV: abrir una app («pon Netflix en la tele») y cambiar de entrada («cambia a HDMI 2 en Estivi»), con apodos de equipos (corrida 2026-12-15).
- [x] Cola de canciones, DJ de Spotify en la Echo y estado de los equipos desde el chat (corrida 2026-12-15).

## Fase 2 · Aprendizaje base
- [x] «¿Quisiste decir…?» con confianza media: 2–3 botones en vez de mandar a Qwen; la elección queda como ejemplo.
- [x] Tabla `ai_ejemplo` (elecciones, acciones hechas y no deshechas, datos de conversaciones guiadas).
- [x] «Deshacer» inmediato como señal de malentendido.
- [x] 👍/👎 en el chat (`POST /api/assistant/feedback`); con 👎, «¿qué esperabas?».
- [x] Panel en Asistente: % que responde el motor, lo no entendido, los 👎 y lo deshecho.
- [x] ~~Temas ajenos se declinan~~ — decisión de Gabriel (14-dic): se quedan con Qwen, son poco cotidianos.

## Fase 3 · Conversaciones guiadas y viaje a Nueva York
- [x] `server/asistente/conversacion.mjs`: plantillas con datos, estado por perfil (30 min), retomar, cambiar y cancelar; acepta texto libre y «no sé».
- [x] Plantilla `viaje` (`server/asistente/planes/viaje.mjs`): destino, mes, días, personas, presupuesto, intereses, ritmo y hospedaje → costos por partes, itinerario, clima, plan de ahorro con las finanzas reales, pendientes; botones para crear la meta, el proyecto con tareas, las fechas y los recordatorios.
- [x] Clima con Open-Meteo (`clima.mjs`): solo viajan coordenadas.
- [x] `conocimiento/destinos/nueva-york.json` con fecha y fuente; vigencia 90 días. Ya investigado: metro $3 con tope OMNY de $35; visa B1/B2 $185 (posible tarifa extra de $250 sin confirmar).

## Fase 4 · Más plantillas
- [x] `compra_grande`, `evento`, `presupuesto_mes`, `proyecto_casa`.

## Fase 5 · Investigación en vivo con Claude o Codex
- [x] Pregunta genérica sin datos de la casa, respuesta en JSON con esquema fijo, validada antes de guardarse.

- [x] Ficha de viaje o compra, permiso para buscar, planes por perfil, revisión y seguimiento semanal opcional de precios. [Pruebas y alcance de la corrida](corridas/2026-12-15-investigar/bitacora.md).

## Fase 6 · Reporte semanal y clasificador
- [x] `scripts/reporte-asistente.mjs`, pruebas de regresión con frases reales anonimizadas.
- [ ] Clasificador TF-IDF + regresión logística con ~300 ejemplos; las reglas siguen primero.
- [ ] Retirar Qwen cuando el motor responda >95 % durante 2–3 semanas, tras una semana de prueba con Qwen apagado.

## Verificación
- `tests/asistente-acciones.test.mjs`: órdenes compuestas, ventilador y modo, TV, «apaga todo», fallos parciales, deshacer; música con y sin aparato; eventos, recordatorios, alarmas y llegada; gastos; navegación.
- `scripts/evaluar-asistente.mjs` sigue en 60/60 cotidianas y 8/8 abiertas al respaldo.
- Prueba real en casa: «Enciende a Ultron y ponlo en modo frío», «Reproduce Crushed de Freya Skye», «Recuérdame conectar la otra Alexa cuando lleguemos».
