# Modelo de datos

```mermaid
erDiagram
    CATEGORY ||--o{ EXPENSE : clasifica
    CATEGORY ||--o{ BUDGET_MONTH : limita
    PERSON ||--o{ PERSONAL_BUDGET : asigna
    CATEGORY ||--o{ PERSONAL_BUDGET : limita
    CATEGORY ||--o{ RECURRING : clasifica
    SHOP_LIST ||--o{ SHOP_ITEM : contiene
    PROJECT ||--o{ PROJECT_CONTRIBUTION : recibe
    PROJECT ||--o{ PROJECT_TASK : organiza
    PROJECT ||--o{ EXPENSE : vincula
    PERSON ||--o{ EXPENSE : realiza
    PERSON ||--o{ INCOME_SOURCE : recibe
    PERSON ||--o{ INCOME_ENTRY : registra
    INCOME_SOURCE ||--o{ INCOME_ENTRY : origina

    CATEGORY {
        integer id PK
        text name UK
        text icon
        text color
        real budget
        integer archived
    }
    EXPENSE {
        integer id PK
        text date
        real amount
        text vendor
        integer category_id FK
        integer project_id
        integer person_id
        text source
        text status
        text source_key UK
        text data
    }
    PERSON {
        integer id PK
        text name UK
        text color
        text scope
        integer archived
    }
    INCOME_SOURCE {
        integer id PK
        integer person_id FK
        text name
        real amount
        text cadence
        text start_date
        integer active
    }
    INCOME_ENTRY {
        integer id PK
        integer source_id FK
        integer person_id FK
        text name
        real amount
        text date
        text note
    }
    BUDGET_MONTH {
        text month PK
        integer category_id PK,FK
        real amount
    }
    PERSONAL_BUDGET {
        integer person_id PK,FK
        text month PK
        integer category_id PK,FK
        real amount
    }
    SHOP_LIST {
        integer id PK
        text name
        integer repeatable
        integer archived
    }
    SHOP_ITEM {
        integer id PK
        integer list_id FK
        text name
        text qty
        real price
        text url
        text note
        integer done
    }
    RECURRING {
        integer id PK
        text kind
        text name
        real amount
        text cadence
        integer custom_days
        text next_due
        integer category_id FK
        integer person_id FK
    }
    PROJECT {
        integer id PK
        text name
        real target_amount
        text deadline
        text priority
        text status
        text color
        integer person_id FK
        real monthly_commitment
        integer archived
    }
    PROJECT_CONTRIBUTION {
        integer id PK
        integer project_id FK
        real amount
        text date
        text note
    }
    PROJECT_TASK {
        integer id PK
        integer project_id FK
        text title
        text due_date
        integer reminder_days
        text priority
        text status
        real estimated_cost
    }
    CALENDAR_EVENT {
        integer id PK
        text title
        text description
        text date
        text time
        text color
    }
    MAIL_SEEN {
        text msg_id PK
        integer ts
        text result
    }
    SETTING {
        text key PK
        text value
    }
```

## Hogar, perfiles, IA y avisos

Tablas agregadas con los perfiles (Gabriel y Stephany), el asistente enrutado, los atajos del iPhone y los recordatorios. Las preferencias de cada perfil, los avisos y el resumen de la mañana viven en `setting` con la clave del perfil.

```mermaid
erDiagram
    INGEST_DEVICE ||--o{ INGEST_RATE : limita
    INCOME_SOURCE ||--o{ INCOME_EXCEPTION : omite
    HUB_ACCESS }o--|| SETTING : "perfil (profile:owner / profile:member)"

    HUB_ACCESS {
        text id PK
        text profile
        text device UK "hash de cuenta + IP"
        text label
        integer seen
        integer blocked
    }
    HUB_AUDIT {
        integer id PK
        text profile
        text event
        integer stamp
    }
    SESSION {
        text token_hash PK
        integer created
        integer expires
    }
    INGEST_DEVICE {
        integer id PK
        text profile
        text name
        text token_hash UK
        integer last_used
        integer revoked
    }
    INGEST_RATE {
        integer device_id FK
        integer stamp
    }
    INCOME_EXCEPTION {
        integer source_id PK
        text date PK
        integer created
    }
    AI_MESSAGE {
        integer id PK
        text profile
        text role
        text text
        text meta
        text route "local / cli / fast"
        text status
        integer created
    }
    AI_INSIGHT {
        integer id PK
        text profile
        text kind
        text period
        text module
        text payload
    }
    AI_CALL {
        integer id PK
        integer stamp
        text profile
        text module
        text provider
        text route
        integer private
        integer ms
        integer ok
    }
    AI_QUOTA_SNAPSHOT {
        integer id PK
        text agent "claude / codex"
        text window "5h / semana"
        real used_percent
        integer resets_at
    }
    AI_QUOTA_RESET {
        integer id PK
        text agent
        text window
        integer reset_at
        real used_before
    }
    HOME_REMINDER {
        integer id PK
        text title
        integer every
        text unit "dias / semanas / meses / anios"
        text next_due
        text owner "casa / owner / member"
        integer notify
        text last_done
        integer active
    }
```

Columnas agregadas a tablas existentes: `calendar_event.private_for` y `project_task.private_for` (solo las ve su dueño), `expense.recurring_id`, `expense.created_by` y `expense.updated_by` (quién registró o cambió el gasto, puesto por un trigger con `hub_profile()`), `recurring.person_id`, `recurring.custom_days` y `recurring.auto` (cobro automático).

### Claves de `setting` usadas por las funciones nuevas

| Clave | Contenido |
| --- | --- |
| `profile:<perfil>` | Nombre, foto, tema, bloques ocultos del Inicio, pestañas ocultas, `remindersHidden`. |
| `notify:<perfil>` | Avisos activos, temas elegidos y horario de silencio. |
| `notify:log:<perfil>` / `notify:sent` | Últimos 30 avisos del perfil y etiquetas ya enviadas (evita repetir). |
| `push:vapid` / `push:subs` | Claves VAPID y suscripciones de los teléfonos, **cifradas** con `APP_SECRET`. |
| `briefing:<perfil>` | Resumen de la mañana: hora, días, Echo, secciones, montos y tono. |
| `backups:mirror` | Carpeta de la copia cifrada de los respaldos. |
| `media:gate` / `media:requests` | Estado de cada descarga en la puerta de seguridad y pedidos de Stephany por aprobar. |
| `spotify:<perfil>` / `spotify:shared` / `alexa:session` | Sesiones de Spotify y Amazon, **cifradas**; nunca se devuelven al navegador. |

## Motor del asistente, red y estado del servidor

Tablas agregadas con el motor propio del asistente (HU-27, #41), la detección de equipos y llegadas en la red, y la sección Estado del servidor. En total la base tiene 45 tablas.

```mermaid
erDiagram
    AI_MESSAGE ||--o| AI_FEEDBACK : califica
    AI_PLAN ||--o{ AI_INVESTIGACION : investiga

    AI_CONVERSACION {
        text profile PK
        text estado "tema y guía en curso"
        integer actualizado
    }
    AI_DESCONOCIDA {
        integer id PK
        text profile
        text text "máx. 300 caracteres"
        text intencion
        real confianza
        integer created
        text respondio
    }
    AI_ACCION {
        integer id PK
        text profile
        text tipo
        integer ok
        integer created
    }
    AI_RECORDATORIO {
        integer id PK
        text profile
        text texto
        integer at
        integer llegada "1 = al llegar a casa"
        integer alarma
        integer created
        integer sent
    }
    AI_EJEMPLO {
        integer id PK
        text profile
        text frase
        text intent
        text origen "eleccion / accion / guiada"
        integer creado
    }
    AI_PLANTILLA {
        integer id PK
        text profile
        text frase UK "única por perfil"
        text intent
        text orden
        integer desde
    }
    AI_SEGUIMIENTO {
        text id PK
        text profile
        text frase
        text intent
        text tipo
        integer creado
        integer deshecha
        integer confirmada
        text gastos
    }
    AI_FEEDBACK {
        integer messageId PK
        text profile
        text valor
        text esperaba
        text pregunta
        integer fecha
    }
    AI_VOCAB_PROPUESTA {
        integer id PK
        text profile
        text texto UK "único por perfil"
        text intencion
        text origen
        real confianza
        text estado "pendiente / aprobada / rechazada / descartada"
        integer creada
        integer resuelta
    }
    AI_VOCAB_USO {
        integer fecha PK
        text via PK
        integer cantidad
    }
    AI_PLAN {
        text id PK
        text perfil
        text tipo
        text titulo
        text plan
        text ficha
        text investigado
        integer actualizado
        integer siguiente
        text hechas
    }
    AI_INVESTIGACION {
        text id PK
        text perfil
        text tipo
        text ficha
        text resultado
        text estado
        text error
        integer creado
        integer terminado
        text plan_id
        integer cache
        text mensaje
    }
    NET_DEVICE {
        text key PK
        text ip
        text mac
        integer first_seen
        integer last_seen
    }
    NET_EVENT {
        integer id PK
        integer ts
        text kind
        text detail
        integer duration_ms
    }
    NET_SAMPLE {
        integer ts PK
        real internet
        real router
        real internet_max
        real offline
    }
    SYS_SAMPLE {
        integer ts PK
        real cpu
        real memory
        real gpu
        real temp
        real gpu_temp
        real app_mb
        real disk_free
        real battery
    }
    SYS_PROC {
        integer ts PK
        text nombre PK
        real mb
        integer n
    }
```

Columnas agregadas en esta etapa: `ai_desconocida.respondio`, `income_entry.auto` (depósito programado), `shop_item.section`, `recurring.anchor_day` y `home_reminder.anchor_day` (día del mes original, para no correr la fecha tras un mes corto) y, en `hub_access`, `approved`, `code`, `login`, `tries` y `refreshed` (aprobación de cada equipo con un código).

Claves de `setting` nuevas: `ollama:activo` (apagado por defecto), `asistente:motor`, `asistente:modoJuego` (`auto`, `on` u `off`), `voz:modelo` y `voz:velocidad`, `equipos:alias` (apodos de los equipos), `ai:privateNames` (nombres que la ruta rápida siempre oculta), `llegada:telefonos`, `llegada:estado` y `llegada:visto:<perfil>`, y `red:velocidad`, `red:velocidadAutomatica` y `red:ultimo`.

## Criterios

- `expense.source_key` evita duplicados provenientes de un documento conocido.
- `mail_seen.msg_id` impide procesar dos veces el mismo correo.
- `category.archived` conserva la relación histórica sin mostrar categorías retiradas.
- `budget_month` permite sobrescribir un presupuesto solamente durante un mes.
- `setting` almacena configuración serializada; los secretos se guardan cifrados.
- Los aportes se almacenan aparte de los gastos para no alterar el presupuesto mensual.
- `expense.project_id` es opcional y permite medir el gasto real asociado a una meta.
- Las tareas completadas conservan `completed_at`; los avisos se calculan localmente a partir de `due_date`.
- `shop_list.repeatable` conserva los artículos después de registrar la compra y los prepara para el siguiente ciclo.
- `shop_item.url` y `shop_item.note` guardan una referencia opcional y la preferencia de compra sin alterar el gasto.
- `setting[ollama:model]` conserva únicamente el nombre del modelo local seleccionado.
- `setting[thinQ]` guarda el país, un identificador de cliente estable y el token LG cifrado; la API nunca expone el secreto.
- `calendar_event` almacena únicamente compromisos creados directamente en la agenda; tareas, metas y pagos continúan en sus tablas originales.
- `person.scope=household` identifica la vista Familia, que consolida a todos los integrantes.
- Las fuentes representan lo esperado; `income_entry` conserva exclusivamente dinero recibido.
- El balance separa ingreso esperado/recibido, gasto presupuestado/real y saldo proyectado/actual.
- `home_reminder.owner` es `casa` (lo ven los dos perfiles) o el id del perfil; marcarlo como hecho calcula la siguiente fecha (31 de enero + 1 mes = fin de febrero).
- `hub_access` y `hub_audit` registran desde qué equipo entra cada perfil por Tailscale y permiten bloquearlo.
- `ai_message` y `ai_insight` son de cada perfil: un perfil nunca ve el historial del asistente del otro.
- `ai_call` mide cada llamada a un modelo (proveedor, ruta, duración, éxito) sin guardar la pregunta.
- `ingest_device.token_hash` guarda solo el hash de la llave de cada atajo del iPhone; `ingest_rate` limita los envíos por minuto.
- `ai_accion` audita cada acción del asistente (tipo y si funcionó) sin guardar la frase ni los datos.
- `ai_desconocida` guarda como máximo 300 preguntas no entendidas, recortadas a 300 caracteres, para enseñárselas al motor; solo las ve el administrador.
- `ai_ejemplo`, `ai_plantilla` y `ai_seguimiento` son de cada perfil: lo que aprende con uno nunca cambia las respuestas del otro.
- `ai_vocab_uso` solo cuenta usos por día y vía, sin texto, y se borra a los 60 días.
- `ai_investigacion.ficha` excluye texto libre, identificadores y dinero de la casa antes de buscar precios fuera.
- `ai_recordatorio.llegada` espera la llegada a casa del mismo perfil, detectada sin pings ni consultas a los equipos.
- `net_device` se llena escuchando la red (ARP, DHCP y mDNS); `net_sample`, `sys_sample` y `sys_proc` se borran a los 30 días y `net_event` a los 90.
