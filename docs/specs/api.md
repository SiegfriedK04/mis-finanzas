# Especificación de API

Base local: `http://127.0.0.1:4300/api`. Las respuestas normales usan JSON. Toda operación de escritura requiere sesión, `Content-Type: application/json` y un origen permitido.

## Autenticación

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/auth/state` | Estado inicial y sesión. |
| POST | `/auth/setup` | Crear la única cuenta local. |
| POST | `/auth/login` | Iniciar sesión. |
| POST | `/auth/logout` | Cerrar sesión. |
| POST | `/auth/password` | Cambiar contraseña. |

## Finanzas

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/summary?month=YYYY-MM&person=:id` | Balance real/proyectado, tendencia, borradores y próximos pagos; `person` es opcional. |
| GET/POST | `/people` | Listar personas del hogar o agregar una. |
| PATCH/DELETE | `/people/:id` | Editar o archivar una persona; sus registros pasan a Familia. |
| GET/POST | `/income-sources` | Consultar o crear fuentes de ingreso recurrentes. |
| PATCH/DELETE | `/income-sources/:id` | Editar o desactivar una fuente de ingreso. |
| GET/POST | `/incomes` | Consultar por mes/persona o registrar un ingreso recibido. |
| DELETE | `/incomes/:id` | Eliminar un ingreso recibido. |
| GET/POST | `/categories` | Listar o crear/actualizar categorías. |
| DELETE | `/categories/:id` | Archivar categoría. |
| POST | `/budget` | Guardar presupuesto general o mensual para Familia o una persona. |
| GET/POST | `/expenses` | Consultar o crear gastos. Admite `month`, `category`, `person` y `q`. |
| PATCH/DELETE | `/expenses/:id` | Actualizar o eliminar gasto. |
| GET | `/drafts` | Recibos pendientes. |
| POST | `/expenses/:id/reread` | Reintentar lectura con Codex. |
| POST | `/expenses/photo` | Crear borrador desde JPG, PNG o WebP. |
| GET | `/export.csv` | Exportar gastos confirmados. |

## Proyectos y agenda

| Método | Ruta | Uso |
| --- | --- | --- |
| GET/POST | `/projects` | Consultar o crear proyectos financieros. |
| GET/PATCH/DELETE | `/projects/:id` | Detalle, edición o archivado de un proyecto. |
| POST | `/projects/:id/contributions` | Registrar un aporte de ahorro. |
| DELETE | `/contributions/:id` | Eliminar un aporte. |
| POST | `/projects/:id/tasks` | Crear una tarea del proyecto. |
| PATCH/DELETE | `/tasks/:id` | Actualizar estado/datos o borrar una tarea. |
| GET | `/agenda?from=YYYY-MM-DD&to=YYYY-MM-DD` | Eventos y avisos internos del periodo. |
| POST | `/agenda/events` | Crear un evento personal con fecha, hora, color y nota. |
| PATCH | `/agenda/events/:type/:id` | Editar un evento personal o los datos comunes de una tarea, meta o pago. |
| DELETE | `/agenda/events/event/:id` | Eliminar un evento personal. |

## Listas y pagos

| Método | Ruta | Uso |
| --- | --- | --- |
| GET/POST | `/lists` | Consultar o crear listas, incluidas las recurrentes. |
| PATCH/DELETE | `/lists/:id` | Actualizar nombre/recurrencia o eliminar lista. |
| POST | `/lists/:id/duplicate` | Crear una copia editable con todos los artículos sin marcar. |
| POST | `/lists/:id/reset` | Desmarcar todos los artículos para iniciar otro ciclo. |
| POST | `/lists/:id/items` | Agregar artículo con cantidad, precio, enlace y nota opcionales. |
| PATCH/DELETE | `/items/:id` | Actualizar o eliminar artículo y sus referencias. |
| POST | `/lists/:id/checkout` | Convertir seleccionados en gasto. |
| POST | `/lists/:id/clear` | Limpiar artículos marcados. |
| GET/POST | `/recurring` | Consultar o guardar pago recurrente; `all=1` incluye los pausados. |
| PATCH | `/recurring/:id` | Pausar o reanudar un pago. |
| DELETE | `/recurring/:id` | Compatibilidad: pausa el pago. |
| POST | `/recurring/:id/pay` | Registrar pago y avanzar vencimiento. |

## Integraciones

| Método | Ruta | Uso |
| --- | --- | --- |
| GET/POST | `/settings` | Consultar o actualizar preferencias no secretas. |
| POST/DELETE | `/gmail` | Conectar o desconectar Gmail. |
| POST | `/gmail/sync` | Ejecutar sincronización. |
| GET | `/ai/status` | Estado del proveedor de IA. |

## Asistente local y hogar

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/assistant/status` | Disponibilidad de Ollama, modelo seleccionado y modelos instalados. |
| POST | `/assistant/model` | Seleccionar un modelo ya instalado en Ollama. |
| POST | `/assistant/ask` | Consultar un mes con contexto financiero calculado y respuesta JSON validada. |
| GET | `/devices/status` | Estado público de la conexión con LG ThinQ; nunca devuelve el token. |
| POST/DELETE | `/devices/connect`, `/devices` | Conectar o eliminar la configuración cifrada de LG ThinQ. |
| GET | `/devices` | Listar equipos LG, estados y controles autorizados por sus perfiles. |
| POST | `/devices/action` | Ejecutar una acción permitida después de confirmación explícita. |
| GET | `/devices/:id/apps` | Emparejar una TV webOS local y listar las aplicaciones instaladas. |

## Perfiles, accesos y atajos del iPhone

| Método | Ruta | Uso |
| --- | --- | --- |
| PATCH | `/profile` | Guardar preferencias del perfil: nombre, tema, bloques y pestañas ocultas, `remindersHidden`. |
| GET/POST | `/security` | Equipos y actividad del perfil; el administrador puede bloquear equipos y ajustar permisos de Stephany. |
| GET/POST/DELETE | `/atajos/devices` | Crear, listar o revocar la llave de un atajo de Siri o Wallet. La llave se muestra una sola vez. |
| POST | `/ingest/wallet`, `/ingest/dictado` | Entrada de los atajos (con llave): un pago de Apple Pay o un gasto dictado. |
| GET | `/events` | Canal SSE: avisa a las pantallas abiertas que un dato cambió. |

## Asistente enrutado y uso de IA

| Método | Ruta | Uso |
| --- | --- | --- |
| POST | `/assistant/ask` | Pregunta con modo `auto`, `fast` o `deep`; devuelve respuesta, ruta usada y, si hay una orden, botones `choices` para confirmar. |
| GET/DELETE | `/assistant/history` | Historial del perfil (nunca el del otro perfil). |
| POST | `/assistant/actions/confirm` | Ejecutar una acción que el usuario confirmó (gastos, pagos, equipos). |
| POST | `/ai/insights` | Resumen del día, de la semana o análisis de una sección. |
| GET/POST/DELETE | `/ai/keys` | Estado de las llaves de Groq y OpenRouter (solo administrador; nunca devuelve el valor). |
| GET | `/ai/usage`, `/ai/team` | Uso de los modelos y cuota de Claude y Codex. |

## Motor propio del asistente y voz (HU-27)

| Método | Ruta | Uso |
| --- | --- | --- |
| POST | `/assistant/eleccion` | Guardar qué opción eligió el perfil ante una duda, para aprenderla solo para él. |
| POST | `/assistant/feedback` | Calificar una respuesta (👍/👎) y anotar qué se esperaba. |
| GET | `/assistant/aprendizaje` | Panel de lo aprendido y lo no entendido (solo administrador). |
| DELETE | `/assistant/aprendizaje/no-entendida?texto=` | Quitar una frase no entendida del panel (solo administrador). |
| GET/DELETE | `/assistant/unknown` | Preguntas que el motor no entendió, o borrarlas (solo administrador). |
| POST | `/assistant/revision` | Preparar un archivo de revisión fuera de `data/` (solo administrador). |
| GET | `/assistant/planes` | Planes guiados del perfil (por ejemplo, un viaje). |
| GET | `/assistant/planes/:id`, `/assistant/investigacion/:id` | Un plan o el resultado de su investigación de precios. |
| POST | `/assistant/planes/:id/revisar` | Volver a investigar un plan. |
| POST | `/assistant/warm` | Precargar el modelo local si está encendido y la tarjeta gráfica está libre. |
| GET/POST | `/assistant/game-mode` | Ver o cambiar el modo juego: `auto`, `on` u `off` (cambiarlo es solo del administrador). |
| GET/DELETE | `/asistente/aprendidas/:id` | Ver o quitar las frases que Casita aprendió del perfil. |
| POST | `/asistente/probar` | «Probar Casita»: comprobación simulada o con equipos (`modo`: `comprobar` o `equipos`; solo administrador). |
| GET | `/asistente/cobertura`, `/asistente/propuestas` | Cobertura del vocabulario y propuestas por revisar (solo administrador). |
| POST | `/asistente/propuestas/:id` | Aprobar o rechazar una propuesta de vocabulario. |
| GET/POST | `/ai/private-names` | Nombres y apodos que la ruta rápida siempre oculta. |
| GET | `/voz/estado` | Disponibilidad de Whisper y Dalia. |
| POST | `/voz/transcribir` | Dictado: recibe audio y devuelve el texto (Whisper local). |
| POST | `/voz/decir` | Devuelve `audio/mpeg` con el texto leído por Dalia. |
| POST | `/voz/preparar` | Precalentar la voz del perfil (responde 204). |
| GET | `/voz/voces` | Voces instaladas (solo administrador). |
| PUT | `/voz/ajustes` | Voz y velocidad (solo administrador). |

Las rutas de voz tienen cuota por perfil: al pasarla responden `429`.

## Estado del servidor, red y llegadas

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/sistema` | CPU, memoria, tarjeta gráfica, temperaturas, disco y batería (solo administrador). |
| GET | `/sistema/historial?rango=`, `/sistema/procesos?rango=` | Historial del equipo y memoria por programa (solo administrador). |
| GET/POST | `/sistema/memoria`, `/sistema/optimizar` | Ver la memoria y cerrar programas elegidos (solo administrador). |
| GET/PUT | `/sistema/ollama` | Estado del modelo local; encenderlo o apagarlo (`activo`, solo administrador). |
| POST | `/sistema/reiniciar` | Reiniciar Casita con `confirmed: true`; antes hace un respaldo verificado y, si falla, no reinicia (solo administrador). |
| GET/POST | `/sistema/velocidad` | Activar o pausar la medición automática de velocidad (solo administrador). |
| GET | `/red`, `/red/historial`, `/red/eventos` | Estado de internet, historial y cortes (solo administrador). |
| GET | `/red/equipos` | Equipos de la red local leídos de la tabla ARP (solo administrador). |
| POST | `/red/equipos/nombre` | Ponerle nombre a un equipo de la red (solo administrador). |
| POST | `/red/velocidad` | Medir la velocidad ahora; `409` si ya hay una medición (solo administrador). |
| GET/POST | `/llegada/telefono` | Ver o elegir el teléfono del perfil para «cuando llegue a casa». |
| GET/DELETE | `/telefono` | iPhone que la app aprendió para el perfil, u olvidarlo. |
| POST | `/ingest/llegada`, `/ingest/salida` | Atajos «Llegué a casa» y «Salí de casa» (con llave): recordatorios al llegar y aviso si algo quedó encendido al salir. |
| POST | `/ingest/compras` | Atajo «Agrega a Compras» (con llave): agrega lo dictado a una lista. |
| GET | `/thinq/diagnostico` | Diagnóstico de LG ThinQ (solo administrador). |
| PUT | `/devices/alias` | Hasta cinco apodos por equipo (solo administrador). |
| GET | `/lists/sugerencias?q=` | Sugerencias de artículos al escribir en una lista. |
| GET | `/version` | Huella de la página compilada, para que el teléfono se recargue si hay una versión nueva. |

## Hogar, Alexa y red

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/alexa/status`, `/alexa/devices`, `/alexa/now-playing`, `/alexa/info`, `/alexa/routines` | Estado de la sesión de Amazon y de cada Echo. |
| POST | `/alexa/login`, `/alexa/disconnect` | Conectar o desconectar la cuenta (solo administrador). |
| POST | `/alexa/command`, `/alexa/volume`, `/alexa/say`, `/alexa/music`, `/alexa/dnd`, `/alexa/routine` | Controlar una Echo. |
| GET/POST | `/network`, `/network/device`, `/network/protection` | Aparatos de la red local y filtro DNS. |

## Entretenimiento

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/media/status` | Estado de Sonarr, Radarr, Prowlarr, Bazarr, qBittorrent y Jellyfin. |
| GET/POST | `/media/series`, `/media/movies` | Títulos que se siguen y agregar uno nuevo. |
| GET | `/media/series/search`, `/media/movies/calendar`, `…/queue` (igual para `series` y `movies`) | Buscar títulos, estrenos y cola de descarga. |
| GET | `/media/bazarr/wanted` | Subtítulos que faltan. |
| GET/POST | `/media/requests` | Pedidos de Stephany y su aprobación. |
| GET/POST | `/media/torrents`, `/media/quarantine`, `/media/security`, `/media/sweep` | Descargas, cuarentena y panel de la puerta de seguridad (solo administrador). |
| GET | `/media/jellyfin/resume`, `/media/jellyfin/latest` | «Seguir viendo» y lo último agregado. |
| GET | `/spotify/auth`, `/spotify/callback` | Conectar la cuenta de Spotify del perfil (OAuth PKCE). |
| GET | `/spotify/status`, `/spotify/now-playing`, `/spotify/targets`, `/spotify/search`, `/spotify/lyrics` | Spotify del perfil, aparatos disponibles, búsqueda de canciones y listas, y letra sincronizada. |
| POST | `/spotify/playlist`, `/spotify/command`, `/spotify/volume`, `/spotify/seek`, `/spotify/transfer`, `/spotify/tv`, `/spotify/share` | Reproducir una lista o canción, controlar, cambiar de aparato, abrir Spotify en la TV y compartir los aparatos de esa cuenta con la casa. |

## Avisos, recordatorios, resumen y operación

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/notify/state` | Clave pública, equipos suscritos, temas permitidos y últimos avisos del perfil. |
| POST | `/notify/subscribe`, `/notify/unsubscribe` | Registrar o quitar un teléfono (solo servicios de push conocidos). |
| POST | `/notify/prefs`, `/notify/test` | Elegir temas y horario de silencio; enviar un aviso de prueba. |
| GET/POST | `/reminders` | Recordatorios visibles para el perfil (de la casa y propios) y crear uno. |
| PATCH/DELETE | `/reminders/:id` | Editar o borrar (solo si el perfil puede verlo). |
| POST | `/reminders/:id/done` | Marcar hecho y calcular la siguiente fecha. |
| GET/POST | `/briefing` | Configuración del resumen de la mañana del perfil. |
| GET | `/briefing/preview` | Texto que diría la Echo hoy. |
| POST | `/briefing/speak` | Decirlo ahora en la Echo elegida. |
| GET | `/monitor/status` | Espacio en disco y estado de servicios (solo administrador). |
| GET/POST | `/backups/status`, `/backups/run` | Estado de los respaldos y respaldar ahora (solo administrador). |
| POST | `/backups/mirror` | Elegir o quitar la carpeta de la copia cifrada. |

## Estados relevantes

- `200`: operación correcta.
- `400`: datos de entrada inválidos.
- `401`: sesión requerida.
- `403`: escritura desde un origen no permitido o acción reservada al administrador.
- `404`: ruta o recurso inexistente.
- `409`: ya hay una medición o prueba en curso.
- `413`: imagen o cuerpo demasiado grande.
- `429`: se pasó la cuota de voz del perfil; se puede volver a intentar en un minuto.
- `500`: error interno no esperado.
