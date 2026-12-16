# Rediseño 3/4 · Ajustes, Apariencia y Equipos y permisos

Antes de empezar lee `docs/agentes/rediseno-2026-12.md`. Respeta la estructura general que dejó la tarea 1.

Referencias: `R2-Ajustes-oscuro`, `R2-Ajustes-claro`, `R2-Equipos-oscuro`, `R2-Equipos-claro`, y los `R3-` con los mismos nombres.

Archivos tuyos:
- `web/pages/Ajustes.svelte`, `web/components/Perfiles.svelte`, `web/components/AjustesAvisos.svelte`.
- `web/components/AjustesIA.svelte`, `web/components/AtajosIphone.svelte`, `web/components/PanelSeguridad.svelte`.
- Componentes nuevos en `web/components/ajustes/`.

## Qué hacer
- Ajustes hoy es una página de unos 7.300 px. Divídela en **partes**: una lista de grupos con iconos de colores, más un buscador.
  - En teléfono, cada grupo abre su propia pantalla, con botón para volver.
  - En computadora son dos paneles: la lista a la izquierda y el grupo abierto a la derecha.
  - El grupo abierto se refleja en la URL o en el hash, para poder volver a él.
- **Apariencia:** las 4 paletas, cada una con vista previa del título en degradado, más el color propio, y el tema Oscuro, Claro o Automático. Es el **único lugar** donde se cambian.
- **Perfil y hogar › Equipos y sesiones:**
  - La solicitud pendiente con el campo del código y el botón Aprobar.
  - Los equipos aprobados, con su botón para revocar.
  - Lo que puede hacer Stephany.
- Las opciones técnicas (IA, servicios, seguridad, red) se muestran **solo al admin**.
- **Ninguna opción se pierde**: cada ajuste que existe hoy queda en algún grupo. Haz la lista de los que movías y compruébala al final.

## Si retomas esta tarea
Una ejecución anterior se cortó por falta de memoria. Dejó a medias `web/pages/Ajustes.svelte`, `web/components/Perfiles.svelte` y los componentes de `web/components/ajustes/`, sin compilar.
- **Continúa sobre lo que ya existe; no empieces de cero.**
- Antes de terminar, comprueba con `git diff` que no se perdió ninguna opción de Ajustes.
