# Modelo de datos

```mermaid
erDiagram
    CATEGORY ||--o{ EXPENSE : clasifica
    CATEGORY ||--o{ BUDGET_MONTH : limita
    CATEGORY ||--o{ RECURRING : clasifica
    SHOP_LIST ||--o{ SHOP_ITEM : contiene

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
        text source
        text status
        text source_key UK
        text data
    }
    BUDGET_MONTH {
        text month PK
        integer category_id PK,FK
        real amount
    }
    SHOP_LIST {
        integer id PK
        text name
        integer archived
    }
    SHOP_ITEM {
        integer id PK
        integer list_id FK
        text name
        text qty
        real price
        integer done
    }
    RECURRING {
        integer id PK
        text kind
        text name
        real amount
        text cadence
        text next_due
        integer category_id FK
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
