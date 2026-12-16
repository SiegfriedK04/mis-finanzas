# Rediseño de diciembre 2026: reglas comunes

Gabriel aprobó el diseño completo. Hay referencias de dos tipos:
- Capturas en `.logs/diseno/*.png`. R2 = iPhone a 390 px, R3 = computadora a 1440 px, R4 = Streaming, TV y aire en ambos tamaños.
- HTML con los valores exactos (colores, tamaños, espacios) en `.logs/diseno/html/*.dc.html`.

**Mira las capturas antes de escribir código.** Las imágenes con «/_blob/…» en el HTML son las de `web/assets/devices/`.

## Reglas
1. **No se pierde ninguna función.** Todo lo que hace la app hoy sigue existiendo: solo cambia de lugar o de forma. Si algo no aparece en el diseño, se queda en su sitio actual.
2. Oscuro primero y claro como alternativa. Usa **solo las variables de `web/styles.css`** (`--bg`, `--surface*`, `--ink*`, `--line*`, `--accent*`, `--brand-grad`, `--brand-title`, `--good`, `--warn`, `--crit`, `--radius`). Nada de colores hexadecimales nuevos, salvo los de marca de las apps de la TV, que ya existen.
3. **Una sola paleta y un solo tema por perfil**, que se cambian únicamente en Ajustes › Apariencia (`web/lib/appearance.svelte.js` y `preferences`). Ninguna otra pantalla tiene selector de paleta.
4. Títulos de página con el degradado `--brand-title`. Botones principales con `--brand-grad` y texto `--brand-ink`.
5. Iconos `@lucide/svelte`, los mismos que ya usa la app.
6. Una idea por tarjeta y espacio entre bloques. Botones y filas de al menos 44 px en el teléfono.
   - **Botones en pareja, mismo tamaño** (Gabriel, 2026-12-13):
     - Dos botones juntos miden lo mismo entre sí, pero **no se estiran de borde a borde** del contenedor, porque así se ven sin pulir.
     - Van en un grupo compacto con el ancho del más largo (`inline-grid`, `grid-auto-columns:1fr`), alineado a la derecha o al centro.
     - En el teléfono, si no caben, se apilan con el mismo ancho y centrados.
     - La acción principal se distingue solo por el color (`--brand-grad`).
   - **Listas con aire:** las divisiones entre categorías (por ejemplo, Secciones y pestañas) llevan espacio suficiente para que no se vean apiñadas.
   - **Las cosas no cambian de lugar entre estados:** por ejemplo, el buscador de Música queda en el mismo sitio suene algo o no.
   - **Contenedores vecinos simétricos:** tarjetas que van lado a lado tienen la misma altura y se alinean arriba y abajo.
7. Interfaz y textos **solo en español**. Sin emoji.
8. Revisa a 390 px y a 1440 px. El corte global entre teléfono y computadora es **820 px**. Usa `minmax(min(100%, X), 1fr)`, nunca anchos fijos que se desborden.
9. Imágenes de equipos:
   - `air-conditioner.png`, `webos-tv.png`, `webos-tv-ua8000.png` y `echo-dot.png`, en `web/assets/devices/`.
   - **No las quites:** van en las tarjetas y en los detalles de Hogar.
10. Sin commits.
    - No leas `.env`, `.secrets` ni `data/`.
    - No toques archivos de otra tarea (mira el tablero).
    - Las tareas van en cadena, una a la vez: puedes correr `npm run build`. Al terminar, la app debe quedar compilada y funcionando.
    - Corre `npm test`.
11. Para ver la app con datos inventados: `npm run capturas -- --escritorio`. Usa una copia temporal, no los datos reales. Compara contra las capturas de `.logs/diseno`.
12. Al terminar:
    - Deja una entrada en la Bitácora de `docs/agentes/TABLERO.md` y quita tu reserva.
    - Haz un resumen corto: archivos cambiados, qué quedó igual que el diseño y qué no se pudo.
