---
titulo: Bitácora · corrida 2026-12-15 revisión 08:55
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora · revisión 08:55

- 2026-12-15 · Claude · El micrófono ya no escucha con la app en segundo plano (`web/lib/grabar.js`). Se lanza Codex · revisión.

- 2026-12-15 · Codex · revisión · Estados con caché fechada y actualización en segundo plano. Con fuente falsa de 3200 ms se pasó de 3209 a 2510 ms. Las órdenes y escenas esperan datos frescos. El reporte prioriza alertas y Siri recibe un mensaje breve y la respuesta completa. El reporte de red solo para el administrador usa la primera y última detección guardadas. No hay registro exacto de reconexiones. Pasaron 632 pruebas, 84/84 cotidianas y 9/9 abiertas, wiki sin errores ni avisos. Sin reinicio ni servicios reales. Falta probar con el iPhone y los equipos físicos.
- 2026-12-15 · Claude · Revisión: 632/632 pruebas, evaluador 84/84 + 9/9, build y wiki:lint. Ruta del dictado revisada (guarda directo solo los gastos). Guía del atajo «Casita» en `docs/atajos-iphone.md` (sección 3b). Corrida cerrada.
- 2026-12-15 · Claude · Arreglado en web: las fotos del lanzador de la TV no se podían guardar (IndexedDB no copia el estado Proxy de Svelte) y además se intentaba guardarlas al abrir la TV. Se lanza Codex · TV desde Siri.
- 2026-12-15 · Codex · TV desde Siri · El duplicado ThinQ producía «¿Cuál?». El aviso genérico correspondía a órdenes sin control disponible distintas de power_on, por ejemplo encender un aire sin controles. No pude atribuir el aviso literal a la TV. Unifiqué nombres con la única TV local, aclaré el aviso sin dirección de red y añadí instrucciones de voz para elegir o confirmar. Probé 40 combinaciones de chat y dictado con fuentes falsas y la lectura fresca tras el límite de 2,5 s. Corregí una incompatibilidad de redacción detectada en la primera corrida. Pasaron 634/634, evaluador 89/89 y 9/9, wiki sin errores ni avisos. Sin reinicio ni equipos reales. Pendiente validar en casa.
- 2026-12-15 · Claude · Revisión de TV desde Siri: 634/634 pruebas, evaluador 89/89 + 9/9, build y wiki:lint. No se reprodujo el aviso literal; se priorizó la TV local, Wake-on-LAN y mensajes para Siri sin botones. Falta probar con la TV física.
