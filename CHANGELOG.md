# Historial de cambios

## [Sin publicar]

### Agregado

- Inicio automático de Ollama, consultas locales de vencimientos, dictado por voz y acciones confirmables para registrar gastos, completar tareas, pagar compromisos y controlar dispositivos compatibles.
- Presupuesto rediseñado como balance mensual familiar, con distribución visual y filtros por persona, mes, categoría y tipo de movimiento; se retiró la edición de límites por categoría de la experiencia principal.

- Conexión directa con la API oficial de LG ThinQ, detección de equipos, lectura de estados y controles validados por el perfil de cada modelo.
- Descubrimiento local de televisores LG webOS sin duplicados, ficha independiente por equipo, control de volumen y apagado, lanzador de aplicaciones y envío de enlaces.
- Acción local confirmable para registrar todos los pagos fijos con vencimiento hoy, disponible incluso cuando Ollama está apagado.
- Ingresos habituales bisemanales configurables una sola vez, con depósitos automáticos cada 14 días y fechas visibles en la agenda.
- Consulta de gastos por semana, mes o año, separando pagos fijos realizados, compromisos pendientes y gastos adicionales.
- Presupuesto mensual integrado con ingresos, pagos fijos, planificación variable, gastos reales y reservas de metas.
- Perfiles del hogar con vistas separadas para Gabriel, Stephany y Familia.
- Fuentes de ingreso recurrentes con frecuencia semanal, quincenal, mensual, trimestral, semestral o anual.
- Registro de ingresos recibidos e ingresos puntuales por persona.
- Balance mensual con ingresos esperados/recibidos, saldo real, saldo proyectado y disponible ajustado.
- Presupuestos generales y mensuales independientes por integrante del hogar.
- Pagos recurrentes asignables, frecuencias ampliadas, pausa/reanudación e impacto automático en la proyección.
- Reserva mensual configurable para metas y deducción de los aportes en el saldo real.
- Servidor MCP local de solo lectura para resumen, recibos pendientes y pagos próximos.
- Especificaciones de outcome, arquitectura, reglas de negocio, API y criterios de aceptación.
- Modelo de datos y diagrama de arquitectura final.
- Roles de agentes y AI Development Log.
- Plantillas de issues y pull requests.
- Integración continua en GitHub Actions para pruebas y build en Windows.
- Matriz de cumplimiento enlazada con la evidencia del repositorio.
- Proyectos financieros con metas, aportes, progreso, prioridad y fecha límite.
- Tareas con estado, costo estimado y recordatorios internos de 0, 1, 3 o 7 días.
- Agenda mensual que reúne tareas, metas y pagos fijos.
- Vinculación opcional de gastos con proyectos y consultas MCP de planificación.
- Tema claro predeterminado, modo oscuro y paletas personalizables desde Ajustes.
- Listas de compra reutilizables y recurrentes, con enlaces y notas por artículo.
- Formularios propios para crear, editar, copiar y eliminar listas sin diálogos nativos del navegador.
- Iconografía unificada con Lucide y controles discretos para tema y cierre de sesión.
- Asistente financiero local con Ollama, contexto calculado y respuestas estructuradas de solo lectura.
- Sección Hogar y dispositivos integrada con Home Assistant y el puente oficial Alexa Devices.
- Confirmación obligatoria para acciones físicas y cifrado del token de Home Assistant.

### Corregido

- Los depósitos bisemanales eliminados se excluyen del total previsto y no vuelven a crearse automáticamente.
- Fuentes habituales anteriores quedan visibles y pueden desactivarse desde Ingresos.
- Colores semánticos en Agenda: ingresos verdes, pagos pendientes amarillos, eventos azules y elementos importantes o vencidos rojos.
- Separación visual entre títulos y detalles en Ingresos, Gastos y Presupuesto.
- Etiquetas ambiguas de “próximos pagos” reemplazadas por “pagos fijos pendientes” o “por realizar”.
- Eliminación de categorías mediante un diálogo propio de la aplicación en lugar de la confirmación nativa del navegador.
- Pagos fijos visibles inmediatamente como dinero comprometido en Gastos y Presupuesto.
- Ejecución de pruebas en Windows y versiones actuales de Node.js.
- Advertencias de reactividad en el formulario de gastos.
- Eliminación de listas y otros registros rechazada incorrectamente por la protección de origen.
- Emojis de categorías sustituidos por iconos Lucide consistentes.

### Mejorado

- Agenda interactiva con selección por día, eventos personales y edición de tareas, metas y pagos.
- Conexión de Home Assistant limitada a la red local o una red privada de Tailscale, sin puertos públicos.

## [1.0.0] - 2026-12-01

- Primera versión funcional con gastos, presupuestos, listas, pagos recurrentes, Gmail, extracción estructurada con Codex, autenticación local y SQLite.
