# Ronda 5c: implementación (Claude con subagentes en paralelo)

Gabriel aprobó la ronda 5c del lienzo el 2026-12-13. Esta tarea pasa ese diseño a la app.

## Referencias
- **HTML exacto:** `.logs/diseno/html/R5*.dc.html`. Ahí están los valores de colores, tamaños y espacios.
- **Capturas de la última versión (5c):** `.logs/diseno/r5c-capturas-locales/*.png`. **Mira las capturas antes de escribir código.**
- **Prefijos de los archivos:**
  - `R5-Tel-*` es el iPhone (390 px) y `R5-PC-*` es la computadora (1440 px).
  - Los `R5b-*` son las correcciones.
  - Si hay versión C (`R5b-PC-*-C`), manda sobre las A y B.
- **Agenda › Semana:** se implementa solo la variante **A**. La B no fue elegida.

## Lo que NO se copia del lienzo
- **Menú lateral de la computadora y menú desplegable del teléfono:** se quedan como están hoy en la app, con su tamaño, tipografía y espacio entre opciones. En los tableros salieron mal.
- **Datos de ejemplo** (Luna, montos y canciones): en la app van los datos reales.
- La barra de favoritos de abajo es solo para el teléfono (menos de 820 px).

## Decisiones de Gabriel
- **Asistente:** se llama **«Casita»** en el menú, la barra, el título y el chat flotante.
- **Navegación del teléfono:**
  - Sale «Más» de la barra de abajo. La barra queda con accesos favoritos y «Casita» al centro.
  - El menú completo se abre con un botón **arriba a la izquierda**.
- **Inicio:** queda como el aprobado en R2 (ya está en la app). «Sonando ahora» muestra la carátula de la canción de Spotify, no la imagen del aparato.
- **Botones en pareja:**
  - Miden lo mismo entre sí y van en un grupo compacto con el ancho del más largo, alineado a la derecha o al centro.
  - **Nunca se estiran de borde a borde.** En el teléfono, si no caben lado a lado, se apilan con el mismo ancho y centrados.
  - El énfasis va solo por color.
- **Otras reglas:**
  - Las cosas no cambian de lugar entre estados (el buscador de Música).
  - Los contenedores vecinos son simétricos.
  - Las listas tienen aire entre categorías.
- Todo lo demás sigue `docs/agentes/rediseno-2026-12.md`. Usa solo las variables de `web/styles.css`, iconos Lucide, solo español y sin emoji. **No se pierde ninguna función.**

## Reglas mientras varios agentes trabajan a la vez
- **Edita solo los archivos de tu reserva.** Si necesitas cambiar otro, no lo toques: anótalo en tu informe final con el cambio exacto que harías.
- **No hagas:** `npm run build`, `npm run capturas`, reiniciar la app, commits ni operaciones git. Tampoco leas `.env`, `.secrets` ni `data/`.
- **Para comprobar que compila:** `npx vite build --outDir C:/Users/gabri/.claude/jobs/27f71af5/tmp/build-<tu-nombre> --emptyOutDir`, desde la raíz del repo.
- **Para probar:** `node --test tests/<archivo>.test.mjs`, solo con las pruebas que tocan tu parte.
- **Para ver tu trabajo:** puedes renderizar los `.dc.html` en Chrome sin interfaz y comparar. Al final, Claude integra todo: build, `npm test` completo, capturas a 390 y 1440 px y comparación con `.logs/diseno/comparar.py`.
- **Informe final:** archivos cambiados, qué quedó igual al diseño, qué no se pudo, y los cambios que necesitas en archivos ajenos. Menos de 350 palabras.
