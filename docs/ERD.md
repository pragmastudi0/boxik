# Diagrama entidad-relación — Boxik

Diagramas por dominio para que sigan siendo legibles. La sección 1 (`Plataforma, organizaciones y acceso`) está implementada en la Fase 2 (incluyendo `platform_settings` para retención global de auditoría); las secciones operativas (2–4) se incorporan entre las Fases 3 y 6. Todas las tablas de negocio (todas salvo las de plataforma) tienen `workspace_id` y FK compuestas `(workspace_id, x_id)` o triggers equivalentes; los diagramas muestran la relación lógica.

## 1. Plataforma, organizaciones y acceso

```mermaid
erDiagram
  AUTH_USERS ||--|| USER_PROFILES : "tiene"
  AUTH_USERS ||--o| PLATFORM_ADMINS : "puede ser"
  ORGANIZATIONS ||--|{ WORKSPACES : "agrupa"
  ORGANIZATIONS ||--o{ ORGANIZATION_SUBSCRIPTIONS : "contrata"
  PLANS ||--o{ ORGANIZATION_SUBSCRIPTIONS : "se asigna en"
  PLANS ||--o{ PLAN_FEATURES : "incluye"
  FEATURES ||--o{ PLAN_FEATURES : "forma parte de"
  FEATURES ||--o{ WORKSPACE_FEATURE_OVERRIDES : "se ajusta en"
  WORKSPACES ||--o{ WORKSPACE_FEATURE_OVERRIDES : "tiene"
  FEATURES ||--o{ PERMISSIONS : "agrupa"
  ROLES ||--o{ ROLE_PERMISSIONS : "otorga"
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : "pertenece a"
  WORKSPACES ||--o{ ROLES : "define (personalizados)"
  WORKSPACES ||--o{ WORKSPACE_MEMBERS : "tiene"
  AUTH_USERS ||--o{ WORKSPACE_MEMBERS : "participa como"
  ROLES ||--o{ WORKSPACE_MEMBERS : "asignado a"
  WORKSPACES ||--o{ WORKSPACE_INVITATIONS : "emite"
  ROLES ||--o{ WORKSPACE_INVITATIONS : "propone"
  WORKSPACES ||--o{ AUDIT_LOGS : "registra"
  WORKSPACES ||--|| WORKSPACE_SETTINGS : "configura"

  WORKSPACES {
    uuid id PK
    uuid organization_id FK
    text slug UK
    text status
    text timezone
    text currency_code
  }
  WORKSPACE_MEMBERS {
    uuid id PK
    uuid workspace_id FK
    uuid user_id FK
    uuid role_id FK
    text status
  }
  ROLES {
    uuid id PK
    uuid workspace_id "null si es de sistema"
    text key
    boolean is_system
  }
  PERMISSIONS {
    text code PK
    text module_code FK
    text scope
  }
  WORKSPACE_INVITATIONS {
    uuid id PK
    uuid workspace_id FK
    citext email
    bytea token_hash UK
    timestamptz expires_at
    text status
  }
  AUDIT_LOGS {
    bigint id PK
    uuid workspace_id "null si es de plataforma"
    uuid actor_user_id
    text action
    jsonb before
    jsonb after
  }
```

## 2. Operación: clientes, vehículos, servicios, agenda y trabajos

```mermaid
erDiagram
  WORKSPACES ||--o{ LOCATIONS : "tiene"
  LOCATIONS ||--o{ BOXES : "contiene"
  WORKSPACES ||--o{ BUSINESS_HOURS : "atiende en"
  WORKSPACES ||--o{ SCHEDULE_EXCEPTIONS : "exceptúa"
  CUSTOMERS ||--o{ VEHICLES : "es propietario de"
  SERVICE_CATEGORIES ||--o{ SERVICES : "agrupa"
  SERVICES ||--o{ SERVICE_PRICE_HISTORY : "registra"
  CUSTOMERS ||--o{ APPOINTMENTS : "solicita"
  VEHICLES ||--o{ APPOINTMENTS : "recibe"
  BOXES ||--o{ APPOINTMENTS : "aloja"
  APPOINTMENTS ||--|{ APPOINTMENT_SERVICES : "incluye"
  SERVICES ||--o{ APPOINTMENT_SERVICES : "se aplica en"
  APPOINTMENTS ||--o{ APPOINTMENT_STATUS_EVENTS : "historial"
  APPOINTMENTS ||--o{ APPOINTMENT_ASSIGNMENTS : "asigna"
  EMPLOYEES ||--o{ APPOINTMENT_ASSIGNMENTS : "realiza"
  APPOINTMENT_SERVICES ||--o{ APPOINTMENT_ASSIGNMENTS : "detalla"
  WORKSPACE_MEMBERS |o--o| EMPLOYEES : "puede ser"

  CUSTOMERS {
    uuid id PK
    uuid workspace_id FK
    text full_name
    text phone_e164
    citext email
    timestamptz archived_at
    timestamptz anonymized_at
  }
  VEHICLES {
    uuid id PK
    uuid workspace_id FK
    uuid customer_id FK
    text plate_normalized
    text plate_format
    text vehicle_type
  }
  SERVICES {
    uuid id PK
    uuid workspace_id FK
    bigint price_minor
    int estimated_minutes
    numeric complexity_points
    boolean is_active
  }
  APPOINTMENTS {
    uuid id PK
    uuid workspace_id FK
    uuid customer_id FK
    uuid vehicle_id FK
    uuid box_id FK
    timestamptz scheduled_start
    timestamptz scheduled_end
    text status
    int version
  }
  APPOINTMENT_SERVICES {
    uuid id PK
    uuid appointment_id FK
    uuid service_id FK
    text service_name_snapshot
    bigint unit_price_minor
    int quantity
    numeric complexity_points_snapshot
  }
  APPOINTMENT_ASSIGNMENTS {
    uuid id PK
    uuid appointment_id FK
    uuid employee_id FK
    text assignment_role
    timestamptz assigned_at
    timestamptz unassigned_at
  }
```

## 3. Finanzas

```mermaid
erDiagram
  LOCATIONS ||--o{ CASH_REGISTERS : "tiene"
  CASH_REGISTERS ||--o{ CASH_SESSIONS : "abre"
  CASH_SESSIONS ||--o{ PAYMENTS : "registra"
  CASH_SESSIONS ||--o{ EXPENSES : "registra"
  CASH_SESSIONS ||--o{ CASH_MOVEMENTS : "registra"
  PAYMENT_METHODS ||--o{ PAYMENTS : "usa"
  PAYMENT_METHODS ||--o{ EXPENSES : "usa"
  APPOINTMENTS ||--o{ PAYMENTS : "se cobra con"
  INCOME_CATEGORIES ||--o{ PAYMENTS : "clasifica"
  PAYMENTS ||--o{ PAYMENTS : "devolución de"
  EXPENSE_CATEGORIES ||--o{ EXPENSES : "clasifica"

  CASH_SESSIONS {
    uuid id PK
    uuid cash_register_id FK
    text status
    bigint opening_float_minor
    bigint expected_cash_minor
    bigint counted_cash_minor
    bigint difference_minor
  }
  PAYMENTS {
    uuid id PK
    uuid workspace_id FK
    uuid appointment_id FK
    uuid cash_session_id FK
    uuid payment_method_id FK
    text kind
    uuid refund_of_payment_id FK
    bigint amount_minor
    text status
    text idempotency_key
  }
  CASH_MOVEMENTS {
    uuid id PK
    uuid cash_session_id FK
    text movement_type
    bigint amount_minor
    text status
  }
```

## 4. CRM y WhatsApp

```mermaid
erDiagram
  CUSTOMERS ||--o{ CUSTOMER_FOLLOWUPS : "tiene"
  CUSTOMER_FOLLOWUPS ||--o{ FOLLOWUP_ACTIVITIES : "registra"
  WORKSPACE_MEMBERS ||--o{ CUSTOMER_FOLLOWUPS : "responsable de"
  WORKSPACES ||--o{ MESSAGE_TEMPLATES : "personaliza"

  CUSTOMER_FOLLOWUPS {
    uuid id PK
    uuid customer_id FK
    text status
    text segment_at_open
    timestamptz next_followup_at
  }
  FOLLOWUP_ACTIVITIES {
    uuid id PK
    uuid followup_id FK
    text activity_type
    text outcome
  }
  MESSAGE_TEMPLATES {
    uuid id PK
    uuid workspace_id FK
    text template_key
    text body
  }
```

## 5. Cardinalidades clave

| Relación | Cardinalidad | Regla |
|---|---|---|
| Organización → Workspaces | 1 : 1..N | Límite por plan (`max_workspaces`) |
| Usuario → Membresías | 1 : 0..N | Una por workspace |
| Membresía → Rol | N : 1 | Un rol por membresía; rol de sistema o del mismo workspace |
| Cliente → Vehículos | 1 : 0..N | Un propietario vigente por vehículo |
| Visita → Servicios | 1 : 1..N | Al menos un servicio para pasar a RECIBIDO |
| Visita → Box | N : 0..1 | Sin box mientras no se asigne |
| Visita → Pagos | 1 : 0..N | Pagos parciales y varios medios |
| Pago → Devoluciones | 1 : 0..N | Suma de devoluciones ≤ pago |
| Caja → Sesiones | 1 : 0..N | A lo sumo una abierta |
| Cliente → Seguimientos | 1 : 0..N | A lo sumo uno abierto |
| Empleado → Membresía | 0..1 : 0..1 | Un empleado puede no tener usuario |
