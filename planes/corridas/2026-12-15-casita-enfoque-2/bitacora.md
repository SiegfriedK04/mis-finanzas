---
titulo: Bitácora · corrida 2026-12-15 Casita con orbe (2)
estado: hecho
actualizado: 2026-12-15
responsable: Claude
---

# Bitácora · Casita con orbe (2)

- 2026-12-15 07:20 · Claude · Corrida creada con el plan aprobado. Se lanzan Codex · arreglos y Claude · web; Codex · fases va después, por la memoria de la PC.
- 2026-12-15 · Claude · web · Hecho en `web/**`: Casita queda solo en Enfoque (se quitó la vista de texto y el interruptor); recuadro azul a pantalla completa en el teléfono con ☰, bocina y ⚙ dentro (App.svelte esconde `mobile-bar` y `menu-flotante` en esa pestaña; ☰ avisa con el evento `casita:menu`); candado para la nota `caveat`; el orbe es el micrófono (toque, mantener, teclado si no hay transcripción); mini reproductor con `MiniReproductor.svelte`; botones de `controles`; deslizar arriba abre Historial y las hojas (Historial, Ver completa, Ajustes, chat flotante) cierran con X, deslizar abajo y Escape (`Hoja.svelte`, `lib/arrastre.js`); ajustes reordenados en `AjustesCasita.svelte` con Personalización por interruptores; el comentario de 👎 se guarda al salir del campo. `npm run build` pasa. `npm test`: solo falla «Ollama assistant receives calculated context…» (server, de Codex). Falta probar en el iPhone real: gesto de deslizar, teclado sobre el recuadro fijo y a 390 px (solo se razonó el layout, no se vio en pantalla).

- 2026-12-15 · Codex · arreglos · Órdenes locales, contexto según la pregunta e ingresos separados. Música con erratas, cola, elección y volumen de Echo. Controles en historial, HDMI, aire, red, reporte, clima y charla. Pasaron 615 pruebas, evaluación 77/77 y 9/9, wiki:lint sin avisos. Corregida la regresión del supermercado. Fuentes simuladas, sin reiniciar. Falta probar en el teléfono y con equipos reales. El pronóstico usa Ciudad de Panamá si falta coordenadasCasa.
- 2026-12-15 07:45 · Claude · Revisión de arreglos y web: 615/615 pruebas, evaluador 77/77 + 9/9, build y wiki:lint. Revisado: las órdenes de la casa no entendidas no salen a ningún modelo (`ordenCasa` en el enrutador), `<datos>` solo cuando hace falta (`necesitaContexto`), ingresos previstos y recibidos separados, y regla contra afirmar acciones. Se lanza Codex · fases.
- 2026-12-15 · Codex · fases · Cuatro guías con ahorro y confirmación, tareas de proyecto con «deshacer tarea» y reporte semanal del administrador. El aviso del lunes desde las 8 a. m. de Panamá contiene cifras y el detalle queda en la consola local. Corregida la confusión entre la tarea y el botón de crear meta. Pasaron 622 pruebas, evaluación 77/77 y 9/9, wiki sin errores ni avisos. Solo datos de prueba y notificador simulado. Sin reinicio. Falta validar el aviso en el teléfono.
- 2026-12-15 08:10 · Claude · Revisión de Codex · fases: 622/622 pruebas, evaluador 77/77 + 9/9, build y wiki:lint. El aviso semanal (lunes de 8 a 12) solo lleva cifras, sin el texto de las preguntas. Corrida cerrada; falta reiniciar y revisar en el iPhone a 390 px.
