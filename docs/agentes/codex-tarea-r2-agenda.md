# Rediseño 2/4 · Agenda

Antes de empezar lee `docs/agentes/rediseno-2026-12.md`. Para entonces la tarea 1 ya cambió la estructura general: respétala.

Referencias: `R2-Agenda-semana`, `R2-Agenda-mes`, `R3-Agenda-semana` y `R3-Agenda-mes`.

Archivos tuyos: `web/pages/Agenda.svelte`, `web/components/RecordatoriosHogar.svelte` y componentes nuevos en `web/components/agenda/`.

## Qué hacer
- Selector de vista **Semana | Mes | Lista**, que se recuerda por perfil.
- Filtros por tipo, con un color para cada uno: Eventos, Tareas, Pagos y Hogar.
- **Semana:**
  - En teléfono, una tira de 7 días y la lista del día.
  - En computadora, 7 columnas.
- **Mes completo:** cuadrícula de 6×7 con todos los días.
  - En teléfono, un punto de color por tipo. Al tocar un día, su lista aparece debajo.
  - En computadora, cada evento se ve como una píldora con su título, y el día elegido sale en un panel a la derecha junto con los recordatorios del hogar.
  - Nada de barras de 3 px: todo lo que se pueda tocar mide al menos 44 px en el teléfono.
- **Lista:** la vista cronológica que existe hoy.
- Se conserva todo lo que ya hace Agenda: crear, editar, completar, recordatorios del hogar, tareas, pagos y sincronizaciones.
