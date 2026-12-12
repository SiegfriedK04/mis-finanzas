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
