# Rediseño 5 · Fidelidad 1:1 con el diseño aprobado

Lee `docs/agentes/rediseno-2026-12.md`. Gabriel nota «ligeras diferencias» con lo que aprobó. El objetivo es que la app quede **igual al diseño**, no parecida.

## Herramientas
1. `npm run build` y luego `npm run capturas -- --escritorio`.
2. `python .logs/diseno/comparar.py capturas/<carpeta nueva>`. Genera `.logs/diseno/comparacion/*.png`, con el diseño a la izquierda y la app a la derecha.
3. Abre cada comparación, corrige y repite hasta que no queden diferencias visibles. Para los valores exactos usa los HTML de `.logs/diseno/html/`.

## Diferencias ya detectadas (corrígelas todas)
1. **Pestañas antiguas encima del título.** «General | Equipo AI | Uso de IA», «Calendario y tareas | Proyectos y metas» y «Dispositivos | Red y privacidad» aparecen en una barra arriba del título. En el diseño **el título va primero**.
   - **Ajustes:** quita esa barra. Equipo AI y Uso de IA se abren desde el grupo «Solo Gabriel › Modelos y Equipo AI», que debe incluir también Uso de IA.
   - **Agenda:** «Proyectos y metas» pasa a un control segmentado pequeño a la derecha del título en computadora, y debajo del título en teléfono. El diseño de Hogar muestra cómo: «Dispositivos | Red y privacidad» a la derecha del título.
   - **Hogar:** igual que en el diseño `R4-PC-TV`, con el segmento a la derecha del título.
2. **Encabezado del teléfono en las subpáginas.** En las páginas que no son Inicio, la app pone una barra «Casita Hub · Sección» con menú y avatar. En el diseño, el título de la página va arriba con sus acciones (buscar, +) y no hay esa barra. El encabezado de logo, fecha, Personalizar y avatar es **solo de Inicio**.
3. **Indicadores de la lista de Ajustes:**
   - «Personalizado» en Inicio y barra inferior, si el perfil cambió algo.
   - «N por aprobar» en Equipos y permisos cuando haya solicitudes; en computadora es un número.
   - El resumen gris de Conexiones.
4. **Datos de prueba incompletos.** En las capturas no hay equipos, música ni biblioteca, así que Casa ahora, Sonando ahora, Hogar, la canción, Películas y Series no se pueden comparar. Amplía **solo** `tools/capturas.mjs` y sus simulaciones de prueba con datos inventados:
   - 2 TV webOS, 2 aires ThinQ y la Echo Dot.
   - Una canción sonando en Spotify, con letra.
   - Jellyfin con «Seguir viendo», 6 películas y 3 series.
   - Una solicitud de equipo pendiente.

   No toques la lógica real del servidor para esto. Después compara esas pantallas contra `R2-Inicio-*`, `R4-*`, `R2-Cancion` y `R3-*`, y corrige lo que difiera:
   - Las tarjetas 2×2 de Casa ahora, con icono, estado y botón de encendido.
   - La tarjeta de Sonando ahora, con carátula, progreso y controles.
   - Por pagar con los botones redondos de visto.
   - El detalle de la TV y del aire.
5. Revisa también lo que no esté en esta lista, con la misma regla: tamaños de letra, espacios, radios, orden de los bloques y textos de las etiquetas.

## Reglas
- No se pierde ninguna función.
- Sin commits y sin tocar datos reales.
- `npm test` en verde.
- Al terminar:
  - Deja en `.logs/diseno/comparacion/` las comparaciones finales.
  - Escribe una entrada en el tablero.
  - Haz un resumen con lo que corregiste y lo que no pudo quedar igual, explicando por qué.

## Si retomas esta tarea
La ejecución anterior se cortó por falta de cuota. Según la revisión de Claude:
- **Ya quedó bien:** Inicio, con Casa ahora 2×2 y Sonando ahora; detalle de la TV; Películas; los datos de prueba; los indicadores de Ajustes.
- **Falta:**
  - Los puntos 1 y 2: la barra de pestañas encima del título en Ajustes, Agenda y Hogar, y la barra «Casita Hub · Sección» en las subpáginas del teléfono (Ajustes y Entretenimiento la siguen mostrando).
  - Los títulos de los pósteres en «En tu biblioteca».
  - La revisión de computadora (`R3-*`, `R4-PC-*`).

Continúa sobre lo que ya existe y vuelve a generar todas las comparaciones al final.
