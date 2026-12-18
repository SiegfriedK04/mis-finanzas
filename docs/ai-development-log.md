# AI Development Log

## 2026-12-13 a 2026-12-16 — Motor propio del asistente con corridas multiagente (#41)

Gabriel probó el asistente en casa, por voz, y dictó lo que esperaba en cada respuesta. Esas revisiones (`tests/frases-reales.mjs`) guiaron el trabajo de estos días.

- **Corridas multiagente:** 12 corridas (sus carpetas se mantienen en el entorno local de trabajo), cada una con `PLAN.md`, sus reglas, un brief y una lista de casillas por agente, y una bitácora común. En la última (`2026-12-16-entender`) trabajaron a la vez Codex por etapas sobre el servidor, Claude sobre la web y Claude sobre música y Estado.
- **Roles:** Claude Code (Opus) diseñó el motor, escribió los briefs, revisó e integró. Codex CLI implementó etapas completas con sus pruebas. Gabriel decidió el alcance y los límites, como no generar tráfico constante en la red ni hacer pruebas con equipos reales fuera de una sesión acordada.
- **IA local y en la nube:** el motor propio (`server/asistente/`) responde lo cotidiano sin modelo. Ollama (qwen3.5:9b) quedó apagado por defecto y solo como respaldo. Lo abierto va a la suscripción (Claude o Codex) solo con totales. La voz es local: Whisper para dictar y Dalia (SAPI) para leer.

Lo construido: motor que entiende intenciones, fechas relativas y seguimientos; acciones desde el chat (equipos, música, gastos, agenda, recordatorios y alarmas) con confirmación o «Deshacer»; planes guiados de viaje con investigación de precios; aprendizaje de frases por perfil; llegadas a casa oyendo la red de forma pasiva; sección Estado del servidor con reinicio desde la app; LG ThinQ y nombres de equipos de la red.

Errores que encontró la revisión:

- La investigación de viajes descartaba todo el plan si una sola fila traía un precio inválido; ahora conserva las filas válidas y marca los rubros pendientes.
- La opción `--search` de Codex iba en una posición que la CLI ignoraba.
- La Agenda se quedaba en «Cargando…» porque un nombre chocaba con `$state` de Svelte.
- Al presionar el orbe y minimizar la app, el micrófono seguía escuchando y transcribió una conversación ajena. Ahora la grabación se descarta en cuanto la app se oculta.

Verificación: 748 pruebas automatizadas, un evaluador propio del asistente (321/321 frases cotidianas, 85/85 frases reales, 217/217 de revisión y cero acciones inventadas), un corpus generado de más de 17 000 frases, la compilación de producción y `npm run wiki:lint` sin errores.

## 2026-12-11 a 2026-12-12 — Casita Hub con un equipo de dos agentes

Desde el 11 de diciembre el desarrollo se hizo con dos agentes coordinados y Gabriel como director:

- **Claude Code (Opus):** arquitectura, integración, seguridad y revisión. Escribió las tareas de Codex (`docs/agentes/codex-tarea-*.md`), revisó cada entrega antes de aceptarla y verificó en vivo contra los servicios reales.
- **Codex CLI (gpt-6.3-astra, esfuerzo medio):** implementación en segundo plano de módulos completos con sus pruebas, en archivos reservados para él.
- **Coordinación:** `docs/agentes/TABLERO.md` (reservas de archivos para no pisarse, bitácora) y `docs/agentes/REGLAS.md` (secretos, idioma, qué no tocar). Claude vigiló la cuota de Codex para tenerle tareas listas cuando le sobraba.

Lo construido: perfiles con privacidad en SQLite, asistente enrutado (local, Codex y modelos rápidos con fuentes web), actualización en vivo entre pantallas, Entretenimiento (Sonarr, Radarr, Prowlarr, Bazarr, qBittorrent, Jellyfin, Spotify), Alexa con cuenta de Amazon, puerta de seguridad de descargas, sección Administrador, respaldos con copia cifrada, avisos Web Push por perfil, vigilancia cada 5 minutos, recordatorios del hogar y resumen de la mañana en la Echo.

Errores que encontró la revisión antes de llegar al usuario:

- Un id de winget incorrecto para Bazarr en el instalador de Codex (`Bazarr.Bazarr` en vez de `Morpheus.Bazarr`).
- La capa `--proteger-descargas` de Codex rechazaba películas reales: el patrón `*.one.*` atrapaba «Ready.Player.One». Se retiraron 151 patrones y se agregaron pruebas con títulos reales.
- qBittorrent 5 cambió el nombre de su cookie (`SID` a `QBT_SID_8080`) y la versión 5.3 confirma el inicio de sesión con respuesta vacía; Casita y el instalador se ajustaron.
- Jellyfin 12.4 dejó de aceptar la forma vieja de enviar la clave; el instalador además habría quitado el acceso de la TV.
- OpenRouter retiró el modelo gratuito que usaba la app; se cambió por uno vigente.
- Al crear las claves de avisos por primera vez se borraban las suscripciones recién guardadas (lo detectó una prueba nueva).

Verificación: 433 pruebas automatizadas, compilación de producción y comprobaciones en vivo contra cada servicio. Lo que no se pudo probar en vivo (una descarga real completa, los avisos en el iPhone) quedó anotado como pendiente.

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
| 2026-12-11 | Agente Claude - Integración | Asistente enrutado | Rutas local, suscripción y rápida; contexto de Panamá; formato con viñetas; búsqueda web con fuentes. | La nube solo recibe preguntas generales. | Pruebas del enrutador y prueba en vivo con Groq. |
| 2026-12-11 | Agente Claude - UX | Interfaz del teléfono | Revisión a 390 px de todas las secciones; dictado del teclado del iPhone en lugar del micrófono propio. | Sin textos cortados ni botones fuera de pantalla. | Capturas en tema claro y oscuro. |
| 2026-12-11 | Agente Codex - Desarrollo | Entretenimiento (servidor) | Conectores de Sonarr, Radarr, Prowlarr, qBittorrent, Jellyfin y Bazarr; guardián de descargas; Spotify con PKCE. | Servicios solo en 127.0.0.1 y sin devolver claves. | 39 pruebas con servicios simulados; revisión de Claude. |
| 2026-12-11 | Agente Codex - QA | Respaldos y capturas | Respaldo diario verificado; `npm run capturas` a 390 px. | La primera corrida encontró 372 avisos visuales; Claude corrigió casi todos. | Pruebas de respaldos y capturas. |
| 2026-12-12 | Agente Codex - Desarrollo | Instalador | `npm run entretenimiento` instala con winget, lee y guarda claves y conecta los servicios. | Claude corrigió el id de Bazarr, la escritura de `.secrets`, la cookie y la clave de Jellyfin. | Simulación y corrida real por el usuario. |
| 2026-12-12 | Agente Codex - Seguridad | Puerta de descargas | Descarga detenida, exclusiones verificadas, Defender antes de importar, cuarentena. | Ninguna importación sin revisión. | Pruebas de la puerta; Claude revisó el código que borra torrents. |
| 2026-12-12 | Agente Claude - Seguridad | Endurecimiento | Torrents con programas se descartan; carpeta sin ejecución; qBittorrent con usuario limitado; UPnP apagado. | ASR y máquina virtual descartadas (Windows 11 Home). | Comprobación en vivo de permisos y preferencias. |
| 2026-12-12 | Agente Claude - Integración | Alexa y Spotify | Cuenta de Amazon con sesión cifrada; aparatos de otra cuenta de Spotify; ficha de la Echo. | Librería fijada a una versión ya probada. | Pruebas con servicios simulados. |
| 2026-12-12 | Agente Codex - UX | Pantalla de la canción | Letra sincronizada, selector de aparatos y corrección de líneas encimadas. | Estilo de reproductor a pantalla completa. | Capturas revisadas por Claude. |
| 2026-12-12 | Agente Claude - Desarrollo | Avisos y operación | Web Push por perfil, vigilancia, recordatorios, resumen de la mañana, copia cifrada y botones de confirmación. | Todo apagado u ocultable por defecto. | 433 pruebas y compilación. |
| 2026-12-12 | Agente Claude - Documentación | Entrega final | Arquitectura final nueva, modelo de datos, specs, AI log, issues #30–#39 y PR. | La documentación coincide con el código. | Revisión contra el código y las rutas reales. |

## Decisiones principales

1. Mantener el sistema local para proteger información financiera.
2. Aplicar reglas deterministas antes de utilizar IA.
3. Requerir revisión humana para toda lectura generada por IA.
4. Separar el MCP de consulta del agente extractor para no ampliar privilegios.
5. Utilizar issues, ramas y PR desde esta etapa sin inventar retrospectivamente actividad que no ocurrió.
6. Mantener Ollama como único proveedor con datos de la casa; Home Assistant se retiró y Alexa se conecta directo con una sesión cifrada.
7. Agregar modelos rápidos en la nube solo para preguntas generales, sin contexto de la app.
8. Repartir el trabajo entre Claude (diseño, revisión, integración) y Codex (implementación en segundo plano) con reservas de archivos para no pisarse.
9. Tratar todo lo descargado como no confiable: varias capas independientes antes de que un archivo llegue a la biblioteca.
10. Hacer opcional por perfil cada aviso, resumen y sección nueva.

## Trazabilidad en GitHub

- Issues técnicos y académicos: #1, #2, #3, #6 y #8.
- Historias de planificación financiera: #12, #13 y #14.
- Historias de compras reutilizables e iconografía: #19 y #20.
- Historias del asistente local y hogar conectado: #22 y #23.
- PR #4: correcciones de calidad e integración MCP.
- PR #5: documentación, arquitectura, modelo y trazabilidad.
- PR #7: GitHub Actions para pruebas y compilación.
- PR #15: proyectos, tareas, agenda, avisos internos y gastos vinculados.
- Historias y tareas de Casita Hub: #30 a #39 (perfiles, asistente enrutado, entretenimiento, puerta de seguridad, Alexa, avisos, recordatorios, respaldos, confirmación y documentación).
- PR #29: perfiles, ingresos, balance, hogar, red y asistente enrutado.
- PR #40 (`feature/entretenimiento-seguridad-alexa`): entretenimiento, seguridad, avisos y documentación final.
- Issue #41 y rama `feature/asistente-motor-propio`: motor propio del asistente, voz local y corridas multiagente, con su propio PR.
- Todos los PR fueron revisados mediante diff, pruebas locales y estado de integración antes del merge.
