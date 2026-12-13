# Rediseño 1/4 · Estructura general, Inicio y Personalizar

Antes de empezar lee `docs/agentes/rediseno-2026-12.md`.

Referencias:
- `R2-Inicio-oscuro`, `R2-Inicio-claro`, `R2-Personalizar` y `R2-Resumen`.
- `R3-Inicio-oscuro`, `R3-Inicio-claro`, `R3-Personalizar` y `R3-Resumen`.

Archivos tuyos:
- `web/App.svelte`, `web/styles.css`, `web/lib/secciones.js`.
- `web/pages/Resumen.svelte`, `web/components/InicioEntretenimiento.svelte`, `web/components/AsistenteFlotante.svelte`.
- Componentes nuevos en `web/components/inicio/`.
- Rutas de preferencias solo si hacen falta, en `server/` y avisando en el tablero.

## Estructura general (todas las páginas)
- **Teléfono (menos de 820 px):** barra inferior de 5 posiciones.
  - Al centro, el Asistente como botón elevado con `--brand-grad`. Abre el asistente que hoy abre el botón flotante. **Quita el botón flotante** que tapa el contenido.
  - Las otras 4 posiciones son secciones que el perfil elige (por defecto Inicio, Finanzas, Agenda y Más). «Más» lleva a todas las secciones.
- **Computadora:** menú lateral de 248 px con el logo, las secciones con sus iconos y, abajo, Ajustes, Administrador (solo admin) y el perfil.
  - Arriba, una barra de búsqueda «Anota un gasto, pregunta o busca…» con el atajo Ctrl K. Usa la misma lógica del campo rápido que existe hoy.
  - Las secciones visibles del menú se eligen en Personalizar.
- Los permisos de sección por perfil siguen funcionando igual (`secciones.js`).

## Inicio
- Saludo con título en degradado y el campo rápido.
- Bloques en cuadrícula. En computadora son 4 columnas y cada bloque tiene un ancho de 1/4, 1/2, 3/4 o completo; en teléfono, 1 columna.
- Bloques actuales que se conservan:
  - Lo próximo, Hoy, Por atender, Semana, Lista de compras, Meta, Red/AdGuard y Equipo AI (solo admin).
  - **Casa ahora:** tarjetas con la imagen real de cada equipo y su estado. Al tocar una, va a su detalle en Hogar.
  - **Sonando ahora:** carátula, controles y aparato. Al tocarlo abre la pantalla de la canción que ya existe.
  - **Por pagar.**
- Botón **Personalizar**: hoja inferior en teléfono y panel lateral en computadora. Contiene:
  - Bloques con interruptor y asa para arrastrar y ordenar. En teléfono, también con flechas.
  - En computadora, el ancho de cada bloque.
  - «Espacio entre bloques», Cómodo o Compacto.
  - Las secciones de la barra inferior (teléfono) o del menú lateral (computadora).
  - Paleta y tema **solo se muestran**, con un enlace a Ajustes › Apariencia.
- Todo se guarda **por perfil**, reutilizando `prefs.order`/`prefs.hidden` y el guardado de preferencias que ya existe. Los perfiles con preferencias antiguas deben seguir funcionando.
