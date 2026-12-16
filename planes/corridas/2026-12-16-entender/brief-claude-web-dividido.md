# Brief · Claude · web · Casita en pantalla ancha (opción A, «Dividido»)

Lee `docs/agentes/REGLAS.md` y `planes/corridas/2026-12-16-entender/REGLAS.md`. Tu reserva ya está en `docs/agentes/TABLERO.md`.

**Archivos que puedes tocar:**
- `web/pages/Asistente.svelte`;
- `web/components/ChatMensaje.svelte`;
- `web/components/asistente/**`, salvo el dibujo de `Orbe.svelte`;
- `web/styles.css`, solo si hace falta.

Codex trabaja en `server/**`. Svelte 5 con runes. Todo en español.

**Pedido de Gabriel:** en la computadora, la pantalla de Casita (Enfoque, el orbe) hoy es un recuadro casi cuadrado centrado, de unos 650 px de ancho. Un plan de viaje se corta: la tarjeta del plan tiene barra de desplazamiento y los botones quedan a medias. Eligió la **opción A, «Dividido»**, de 4 propuestas. Dice que le gusta porque «permite que se disfrute más el diseño del modelo».

El diseño de referencia está en `C:\Users\gabri\AppData\Local\Temp\claude\s\134703071668\scratchpad\casita-diseno\project\Main.dc.html`. Es HTML estático: léelo, pero no lo copies tal cual.

## Qué hacer
- [x] **1 · Pantalla ancha (desde unos 1100 px de ancho de ventana).** El recuadro azul (`.chat.azul-profundo`) ocupa todo el ancho y el alto disponibles del área de contenido. Por dentro va en dos columnas:
  - **Izquierda (~45 %), el escenario:** el orbe grande y centrado (hasta unos 420 px), el estado debajo («Toca para hablar», «Escuchando…»), los atajos de equipos (las fichas HDMI 1 y HDMI 3 que ya existen) y los botones redondos de chat, pantalla completa y teclado. Una línea fina separa las columnas.
  - **Derecha (~55 %), la conversación:**
    - arriba a la derecha, los botones de voz y ajustes;
    - lo que dijo la persona, en burbuja alineada a la derecha;
    - la respuesta de Casita en texto grande (unos 24 px);
    - debajo, sin altura fija ni barra interna, las tarjetas de la respuesta: plan de viaje, opciones de canciones, acciones;
    - los botones de acción en una cuadrícula de 2 columnas.
    - Si el contenido es más alto que la pantalla, **solo esta columna se desplaza**; el orbe se queda quieto.
  - **El plan de viaje** («Voy a buscar en internet · viaje»): sus datos (viajeros, presupuesto, estilo, intereses, zona) en una cuadrícula de 3 columnas con etiqueta pequeña y valor. «Investigar» va en una línea de texto con comas y espacios normales, no «hospedaje,comida,lugares».
- [x] **2 · El aspecto no cambia.**
  - El fondo `.azul-profundo`, los colores, el halo y el dibujo del orbe quedan exactamente igual. También el modo claro, que se ajustó hoy en `web/styles.css` (`:root[data-mode="light"] .azul-profundo`).
  - En el teléfono y en ventanas angostas, todo queda como hoy, en una sola columna.
  - El orbe sigue siendo el botón para hablar, con el mismo `aria-label` y el mismo teclado.
  - No toques las opciones de canciones en el orbe ni la hoja del chat; solo acomódalas en la columna derecha.
- [x] **3 · Revisa los estados:**
  - en reposo, sin respuesta: la columna derecha muestra un saludo o sugerencias, no un vacío raro;
  - escuchando y pensando;
  - una respuesta corta;
  - una respuesta con opciones de canciones;
  - el plan de viaje largo;
  - con la hoja del chat abierta.

## Verificación
Corre `npm run build` sin avisos nuevos y `npm run wiki:lint`. Mide en el código que con 1440×900 y con 1280×720 no haya barras internas en la tarjeta del plan. No reinicies la app ni uses el puerto 4300. Anota en `bitacora.md` de la corrida, bajo «Claude · web dividido», y borra tu fila del tablero. No lances subagentes.
