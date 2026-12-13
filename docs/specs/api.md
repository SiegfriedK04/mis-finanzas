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

## Estados relevantes

- `200`: operación correcta.
- `400`: datos de entrada inválidos.
- `401`: sesión requerida.
- `403`: escritura desde un origen no permitido.
- `404`: ruta o recurso inexistente.
- `413`: imagen o cuerpo demasiado grande.
- `500`: error interno no esperado.
