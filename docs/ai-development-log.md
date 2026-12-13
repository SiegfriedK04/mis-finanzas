# AI Development Log

## 2026-12-10 — Correcciones de operación diaria

- Eliminar un depósito programado crea una excepción persistente, actualiza el ingreso previsto y evita que el registro reaparezca.
- Ingresos muestra fuentes antiguas o asignadas a Familia para permitir su desactivación explícita.
- El asistente reconoce la orden de registrar los pagos de hoy sin depender de Ollama y solicita confirmación antes de modificar movimientos.
- La Agenda incorporó colores distintos por tipo y una alerta roja para elementos importantes o vencidos.
- Se ajustaron espaciados y nombres para diferenciar claramente dinero por recibir de compromisos por pagar.
- La verificación final aprobó 32 pruebas y la compilación de producción.

## 2026-12-10 — Flujo financiero unificado

- Los salarios habituales se configuran una vez por integrante con monto por depósito y primera fecha; el calendario calcula las siguientes fechas cada 14 días.
- Al llegar una fecha programada, el depósito se registra una sola vez y permanece en el historial de ingresos.
- Gastos permite revisar movimientos semanales, mensuales o anuales y distingue pagos fijos realizados de gastos adicionales.
- Los pagos pendientes se muestran como compromisos sin contarlos como gastos reales antes de ser pagados.
- Presupuesto reúne ingresos, compromisos, planificación variable, movimientos reales y metas en un cálculo mensual común.
- La eliminación de categorías utiliza un diálogo interno y conserva el historial asociado.
- La verificación final aprobó 31 pruebas y la compilación de producción.

## 2026-12-10 — Personas, ingresos y balance familiar

- Se extendió SQLite mediante migraciones aditivas; ningún gasto, presupuesto o proyecto anterior fue reemplazado.
- Los registros existentes se asignan a Familia y la vista consolidada incluye también los movimientos personales.
- Se agregaron fuentes de ingreso, entradas recibidas, perfiles del hogar y filtros por persona.
- El resumen ahora calcula por separado ingreso esperado, ingreso recibido, gasto real, presupuesto, saldo real, saldo proyectado y disponible ajustado.
- Se incorporaron pruebas de dominio y API para comprobar los cálculos y la persistencia.

## 2026-12-10 — Presupuesto personal y compromisos

- Se conservaron los presupuestos familiares existentes y se añadió una tabla independiente para límites personales.
- Los pagos fijos incorporaron responsable, frecuencias ampliadas, pausa y reanudación.
- La proyección mensual ahora reserva pagos pendientes sin duplicar montos ya cubiertos por el presupuesto.
- Las metas permiten definir una reserva mensual; los aportes reales se descuentan del saldo actual.
- El contexto de Ollama recibió los nuevos indicadores calculados por la aplicación.

Registro verificable del uso de agentes durante el proyecto. No incluye prompts privados, credenciales ni datos financieros.

| Fecha | Responsable | Fase | Actividad | Resultado / decisión | Verificación |
| --- | --- | --- | --- | --- | --- |
| 2026-12-01 | Gabriel Rodríguez | Desarrollo inicial | Publicación de la primera versión funcional. | Se establecieron Svelte, Node.js, SQLite, autenticación, gastos, presupuestos, listas, pagos y Gmail. | Commit inicial del repositorio. |
| 2026-12-04 | Agente Codex - QA | Auditoría | Comparación del repositorio contra la guía del proyecto final. | Se detectaron faltantes de ramas, issues, PR, arquitectura, modelo de datos, specs, MCP e historial. | Revisión del PDF, código y GitHub. |
| 2026-12-04 | Agente Codex - Desarrollo | Corrección | Ajuste del comando de pruebas para Windows/Node actual y del estado inicial del formulario de gastos. | La compilación dejó de emitir advertencias y `npm test` ejecuta los archivos correctos. | Pruebas y build aprobados. |
| 2026-12-04 | Agente Codex - Arquitectura | Integración | Diseño de MCP local con tres herramientas de solo lectura. | MCP queda aislado del extractor y no expone credenciales ni escrituras. | Prueba automatizada de consultas MCP. |
| 2026-12-04 | Agente Codex - Análisis | Documentación | Creación de outcome, reglas, API, criterios, arquitectura, modelo y roles. | La documentación refleja el código existente y sus límites reales. | Revisión cruzada con API y esquema SQLite. |
| 2026-12-04 | Agente Codex - QA | Automatización | Configuración de GitHub Actions para pruebas y compilación. | Cada PR y actualización de `main` se valida en Windows con Node.js 24. | Workflow de integración continua. |
| 2026-12-04 | Agente Codex - QA | Mantenimiento | Actualización de acciones oficiales al runtime Node.js 24. | Se elimina la advertencia de Node.js 20 obsoleto en CI. | GitHub Actions sin advertencias de runtime. |
| 2026-12-05 | Agente Codex - Desarrollo | Planificación del hogar | Implementación de proyectos, aportes, tareas, gastos vinculados y agenda financiera. | La aplicación cubre metas futuras y recordatorios internos sin incorporar mensajería, correo automático, calendario externo ni colaboración multiusuario. | 21 pruebas y compilación de producción aprobadas. |
| 2026-12-05 | Agente Codex - UX | Personalización visual | Incorporación de tema claro predeterminado, modo oscuro y paletas configurables. | Los colores se modifican desde Ajustes y persisten localmente sin alterar datos financieros. | Compilación, 21 pruebas y revisión visual en ambos temas. |
| 2026-12-05 | Agente Codex - Desarrollo | Compras recurrentes | Incorporación de listas reutilizables, artículos con enlaces/notas y formularios integrados. | Una compra mensual puede copiarse o reiniciarse sin perder su plantilla; los datos anteriores se migran automáticamente. | 22 pruebas, compilación y recorrido visual de creación, edición y reutilización. |
| 2026-12-05 | Agente Codex - UX | Consistencia de interfaz | Sustitución de símbolos manuales por iconos Lucide y simplificación de los controles de tema y salida. | La navegación y las acciones tienen iconografía coherente, etiquetas accesibles y menor peso visual. | Revisión visual en tema claro y comprobación de modales propios. |
| 2026-12-09 | Agente Codex - Desarrollo | Asistente financiero | Integración de Ollama local con indicadores calculados y un esquema de respuesta estricto. | El modelo explica presupuesto, gastos, metas y compromisos sin internet, herramientas ni permisos de escritura. | Prueba automatizada y consulta real con `qwen3:4b`. |
| 2026-12-09 | Agente Codex - Integración | Hogar conectado | Incorporación de Home Assistant como puente para dispositivos y Alexa Devices. | El token queda cifrado, las entidades se filtran y toda acción exige confirmación. | Prueba de integración simulada y revisión visual de configuración. |
| 2026-12-09 | Agente Codex - QA | Validación final | Revisión del asistente y la sección de dispositivos en tema claro. | Se ajustó el contrato para evitar recálculos contradictorios y se centraron los diálogos de conexión. | 24 pruebas y compilación de producción aprobadas. |
| 2026-12-10 | Agente Codex - Integración | Control local LG webOS | Se migró la identidad de televisores a dirección de red estable, se eliminó la duplicación histórica y se añadió una ficha independiente con control remoto y lanzador. | El emparejamiento y las claves webOS permanecen en la PC; no se exponen puertos ni se envían datos a servicios externos. | 34 pruebas y compilación de producción aprobadas. |
| 2026-12-11 | Agente Codex - Diseño funcional | Presupuesto familiar | Se reemplazó la edición de topes por categoría por una lectura mensual de ingresos, gastos realizados, compromisos, metas y disponible. | Se reutilizaron los cálculos y datos existentes; se agregaron filtros por persona, mes, categoría y tipo sin migraciones destructivas. | 34 pruebas y compilación de producción aprobadas. |
| 2026-12-11 | Agente Codex - Integración | Asistente con acciones | Se añadió arranque automático de Ollama, dictado y preparación de gastos, pagos, tareas y controles domésticos. | Las consultas deterministas funcionan sin el modelo y ninguna escritura se ejecuta sin confirmación explícita. | 36 pruebas, compilación y consulta real con `qwen3:4b` aprobadas. |
| 2026-12-09 | Agente Codex - Desarrollo | Agenda y correcciones | Corrección de solicitudes DELETE, sustitución de emojis y ampliación del calendario. | La agenda permite crear eventos y editar los elementos del día; todas las categorías usan Lucide. | 27 pruebas, compilación y recorrido visual. |
| 2026-12-09 | Agente Codex - Seguridad | Acceso doméstico | Restricción de Home Assistant a red local o Tailscale privado. | Se documentó Tailscale Serve y se excluyeron Funnel y el reenvío de puertos. | Pruebas de aceptación y rechazo de direcciones. |

## Decisiones principales

1. Mantener el sistema local para proteger información financiera.
2. Aplicar reglas deterministas antes de utilizar IA.
3. Requerir revisión humana para toda lectura generada por IA.
4. Separar el MCP de consulta del agente extractor para no ampliar privilegios.
5. Utilizar issues, ramas y PR desde esta etapa sin inventar retrospectivamente actividad que no ocurrió.
6. Mantener Ollama como único proveedor del asistente financiero y Home Assistant como límite de confianza para Alexa.

## Trazabilidad en GitHub

- Issues técnicos y académicos: #1, #2, #3, #6 y #8.
- Historias de planificación financiera: #12, #13 y #14.
- Historias de compras reutilizables e iconografía: #19 y #20.
- Historias del asistente local y hogar conectado: #22 y #23.
- PR #4: correcciones de calidad e integración MCP.
- PR #5: documentación, arquitectura, modelo y trazabilidad.
- PR #7: GitHub Actions para pruebas y compilación.
- PR #15: proyectos, tareas, agenda, avisos internos y gastos vinculados.
- Todos los PR fueron revisados mediante diff, pruebas locales y estado de integración antes del merge.
