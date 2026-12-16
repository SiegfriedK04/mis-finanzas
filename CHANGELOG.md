# Historial de cambios

## [Sin publicar]

### Seguridad

- Cada teléfono o PC que entra por Tailscale se aprueba una vez con un código: la identidad de Tailscale sola ya no da acceso (un programa de la PC podía fingirla).
- La API rechaza nombres de host desconocidos, peticiones de otras páginas web y `Origin: null`; la página lleva CSP.
- Codex, Claude y Ollama se ejecutan sin las variables secretas de la app; el filtro de la ruta rápida oculta nombres y apodos (las cifras y la moneda se mantienen).
- Las respuestas que usan la suscripción (Claude/Codex) dicen «Nube · Claude/Codex».
- Login con espera creciente; webOS no vuelve a una conexión sin cifrar; el texto completo de correos no leídos se borra al confirmar o a los 60 días.

### Corregido

- Agenda se quedaba en «Cargando…» por un nombre que chocaba con `$state` en Recordatorios del hogar.

### Agregado

- Motor propio del asistente (`server/asistente/`): responde al instante lo cotidiano sin modelo, maneja equipos, música, gastos, agenda, recordatorios y alarmas desde el chat (con confirmación o «Deshacer»), arma planes guiados de viaje y aprende frases por perfil. Ollama queda apagado por defecto y solo como respaldo (#41).
- Voz local con Whisper para dictar y Dalia para leer; si Dalia falla, se usa la voz del aparato (#41).
- Llegadas a casa detectadas escuchando la red de forma pasiva, sin pings, y nombres propios para los equipos de la red (#41).
- Sección Estado del servidor: recursos de la laptop, conexión, velocidad, eventos y botón «Reiniciar Casita» (#41).
- Dos perfiles (Gabriel y Stephany) por Tailscale, con eventos, tareas e historial del asistente privados filtrados en SQLite, y vistas que cada perfil puede ocultar (#30).
- Asistente enrutado: IA local con Ollama, modo Profundo con Codex y modelos rápidos (Groq, OpenRouter, Cerebras) sin datos de la casa; respuestas con viñetas y fuentes web para precios y viajes (#31).
- Actualización en vivo: un cambio hecho desde Siri, otro teléfono o la PC aparece en todas las pantallas abiertas.
- Atajos de iPhone para Siri y Wallet, con una llave por equipo.
- Sección Entretenimiento con Sonarr, Radarr, Prowlarr, Bazarr, qBittorrent y Jellyfin, instalador `npm run entretenimiento` y pedidos con aprobación (#32).
- Spotify por perfil: canciones y listas en una sola búsqueda, pantalla de canción con letra sincronizada y aparatos compartidos entre cuentas (#32, #34).
- Alexa con la cuenta de Amazon: ficha de la Echo Dot con música, volumen, mensajes, no molestar, alarmas y rutinas (#34).
- Puerta de seguridad de descargas con Defender, cuarentena, carpeta sin ejecución y qBittorrent con usuario limitado (#33).
- Sección Administrador con servicios, cuentas vinculadas, respaldos, seguridad y espacio en disco.
- Avisos Web Push por perfil y por tema, apagados por defecto, y vigilancia cada 5 minutos de disco, servicios, pagos, agenda y cuota de Codex (#35).
- Recordatorios del hogar en la Agenda y resumen de la mañana en la Echo, personalizables por perfil (#36).
- Respaldos diarios verificados con copia cifrada en otra carpeta y `npm run restaurar` (#37).
- Botones Confirmar y Cancelar en las órdenes del asistente (#38).
- Diagrama de arquitectura final nuevo (el anterior queda como original), modelo de datos y specs actualizados (#39).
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

- Las exclusiones de descargas rechazaban películas con palabras como «One» o «Run» en el título.
- Inicio de sesión con qBittorrent 5 (cookie y respuesta nuevas) y clave de Jellyfin 12.4.
- Modelo gratuito retirado de OpenRouter.
- Al activar los avisos por primera vez se perdía la suscripción del teléfono.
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
