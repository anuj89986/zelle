# Database relationships

All application tables except profiles and tenants carry a tenant_id. The diagram omits repeated tenant links. The API uses a private DB role, verifies membership first and scopes queries by tenant. New tables deny direct browser access through grants and RLS.

```mermaid
erDiagram
  AUTH_USERS ||--o| PROFILES : authenticates
  PROFILES ||--o{ TENANT_MEMBERS : joins
  TENANTS ||--o{ TENANT_MEMBERS : employs
  TENANTS ||--|| TENANT_SETTINGS : configures
  TENANTS ||--o{ TENANT_FEATURES : enables
  TENANTS ||--o{ TENANT_CHANNELS : routes
  TENANT_CHANNELS ||--o{ RAW_EVENTS : accepts
  RAW_EVENTS ||--|| OUTBOX : dispatches
  TENANTS ||--o{ WORK_ITEMS : schedules
  TENANTS ||--o{ LEADS : owns
  LEADS ||--o{ LEAD_IDENTITIES : matches
  LEADS ||--o{ LEAD_NOTES : annotates
  LEADS ||--o{ LEAD_TAGS : classifies
  LEADS ||--o{ LEAD_STAGE_HISTORY : transitions
  LEADS ||--o{ CONVERSATIONS : starts
  CONVERSATIONS ||--o{ MESSAGES : stores
  CONVERSATIONS ||--o| CONVERSATION_SUMMARIES : summarizes
  CONVERSATIONS ||--o{ AI_USAGE : consumes
  CONVERSATIONS ||--o{ FOLLOW_UPS : schedules
  CONVERSATIONS ||--o{ HANDOFFS : transfers
  CONVERSATIONS ||--o{ NOTIFICATIONS : alerts
  TENANTS ||--o{ KNOWLEDGE : approves
  TENANTS ||--o{ CAMPAIGNS : sends
  TENANT_MEMBERS ||--o| STAFF : schedules
  STAFF ||--o| CALENDAR_ACCOUNTS : connects
  STAFF ||--o{ CALENDAR_BUSY : blocks
  STAFF ||--o{ APPOINTMENTS : serves
  CONVERSATIONS ||--o{ APPOINTMENTS : books
  APPOINTMENTS ||--o{ SLOT_LOCKS : reserves
  TENANTS ||--o{ EVENTS : records
  TENANTS ||--o| BASELINES : compares
  TENANTS ||--o{ DAILY_METRICS : aggregates
  TENANTS ||--o{ WEEKLY_REPORTS : reports
```

