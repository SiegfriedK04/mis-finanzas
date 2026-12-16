# Backlog funcional

| ID | Historia de usuario | Criterio principal | Estado |
| --- | --- | --- | --- |
| HU-01 | Como usuario quiero ver el resumen mensual para conocer cuánto he gastado y cuánto presupuesto queda. | Totales y tendencia coinciden con gastos confirmados. | Implementada |
| HU-02 | Como usuario quiero registrar y buscar gastos para mantener mi historial actualizado. | Crear, editar, filtrar, eliminar y exportar. | Implementada |
| HU-03 | Como usuario quiero recibir borradores desde Gmail para no transcribir cada comprobante. | Gmail solo lectura, sin duplicados y con revisión humana. | Implementada |
| HU-04 | Como usuario quiero fotografiar un recibo para convertirlo en un borrador editable. | JPG, PNG y WebP producen un borrador. | Implementada |
| HU-05 | Como usuario quiero definir presupuestos por categoría y mes para controlar límites. | Admite límite general y excepción mensual. | Implementada |
| HU-06 | Como usuario quiero convertir artículos comprados en un gasto para evitar doble registro. | `Pagué esto` crea un gasto transaccional. | Implementada |
| HU-07 | Como usuario quiero controlar facturas y suscripciones para conocer próximos vencimientos. | Registrar pago mueve la próxima fecha. | Implementada |
| HU-08 | Como director quiero consultas MCP de solo lectura para aplicar IA sin exponer escrituras. | Cinco herramientas accesibles por `stdio`. | Implementada |
| HU-09 | Como usuario quiero gestionar proyectos y metas financieras para planificar objetivos del hogar. | Meta, fecha, aportes, progreso y gasto real vinculado. | Implementada |
| HU-10 | Como usuario quiero organizar tareas con fechas límite y avisos internos para cumplir cada proyecto. | Estado, prioridad, costo estimado y anticipación del aviso. | Implementada |
| HU-11 | Como usuario quiero consultar una agenda financiera para anticipar tareas, metas y pagos. | Calendario mensual y resúmenes de hoy, próximos 7 días y vencidos. | Implementada |
| HU-12 | Como usuario quiero personalizar el tema y la paleta para adaptar la presentación visual. | Tema claro/oscuro, paletas, colores hexadecimales y persistencia local. | Implementada |
| HU-13 | Como usuario quiero reutilizar mis compras frecuentes para preparar la próxima visita sin escribir cada artículo otra vez. | Duplicar listas, conservar artículos recurrentes y editar cada nueva copia. | Implementada |
| UX-14 | Como usuario quiero controles visuales coherentes para reconocer rápidamente cada acción. | Iconos Lucide, tema y salida discretos, sin símbolos improvisados. | Implementada |
| HU-15 | Como usuario quiero consultar mis finanzas con un asistente local para comprender los datos sin compartirlos con la nube. | Ollama local, contexto calculado, salida estructurada y acceso de solo lectura. | Implementada |
| HU-16 | Como usuario quiero controlar los equipos del hogar desde la aplicación para centralizar acciones cotidianas. | Home Assistant, puente Alexa, token cifrado y confirmación previa. | Implementada |
| HU-17 | Como usuario quiero gestionar eventos desde el calendario para organizar compromisos sin cambiar de sección. | Crear eventos por día y editar eventos, tareas, metas o pagos desde la agenda. | Implementada |
| UX-18 | Como usuario quiero categorías visualmente coherentes para reconocerlas sin depender de emojis. | Iconos Lucide automáticos y color configurable. | Implementada |
| HU-19 | Como familia queremos registrar varias fuentes de ingreso para conocer cuánto esperamos y cuánto recibimos realmente. | Fuentes con persona, monto, frecuencia y registro de entradas puntuales. | Implementada |
| HU-20 | Como usuario quiero alternar entre vistas personales y familiares para entender cada aporte sin perder el consolidado del hogar. | Gabriel y Stephany filtran ingresos/gastos; Familia consolida todo. | Implementada |
| HU-21 | Como usuario quiero distinguir saldo real, proyectado y disponible ajustado para no confundir gasto registrado con dinero comprometido. | Los cálculos se muestran separados y se obtienen en el servidor. | Implementada |
| HU-22 | Como integrante quiero definir mis propios límites por categoría sin alterar el presupuesto familiar. | Presupuesto general o mensual por persona. | Implementada |
| HU-23 | Como usuario quiero que los pagos fijos pendientes afecten la proyección para no gastar dinero ya comprometido. | Frecuencias completas, persona, pausa y cálculo sin duplicar el presupuesto. | Implementada |
| HU-24 | Como familia queremos reservar una cantidad mensual para cada meta y verla descontada del disponible. | Reserva sugerida o manual, aportes reales y responsable. | Implementada |
| HU-27 | Como integrante de la casa quiero hablarle a Casita y que entienda al instante lo cotidiano, para manejar gastos, agenda, equipos y música sin esperar a un modelo ([#41](https://github.com/SiegfriedK04/mis-finanzas/issues/41)). | Motor propio sin modelo, acciones con confirmación o «Deshacer», voz local, aprendizaje por perfil y cero acciones inventadas en el evaluador. | Implementada |

Los issues de GitHub registran el trabajo de corrección, documentación e integración realizado desde la auditoría final. No se inventan issues retrospectivos para aparentar actividad anterior.
