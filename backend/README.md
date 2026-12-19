# Zellé Lead Engine backend

Fastify API and six BullMQ consumers in one TypeScript project. PostgreSQL holds the durable event and delivery state. Use Node 22.18+ and Docker Compose.

## Quick start without external accounts

Run from backend. Use Node 22.18+ and Docker Desktop. These commands create an isolated local PostgreSQL demo, Redis, API and worker. They do not call external providers. The environment generation command creates an ignored .env.demo file once and refuses to overwrite it.

```powershell
npm ci
npm run demo:env
docker compose --env-file .env.demo -f compose.demo.yml up --build -d --wait
npm run seed
```

Sign in at POST /api/v1/auth/login with owner@demo.invalid and DEMO_PASSWORD from .env.demo. The demo has an in-memory session and registration is disabled. Use the printed tenant UUID in x-tenant-id and the returned access token in Authorization (Bearer). Each seed run creates a separate fictional clinic. To stop, use `docker compose --env-file .env.demo -f compose.demo.yml down`. The PostgreSQL volume persists. To onboard a custom tenant, set OWNER_TOKEN for your local authenticated account and run `npm run onboard -- scripts/clinic.json` with a customized copy.

- [API endpoints](docs/API.md) and [OpenAPI 3.1](docs/openapi.json), also served at GET /openapi.json. Import the document into Swagger tooling.
- [Postman collection](docs/Zelle.postman_collection.json). Set baseUrl, token, tenantId and the request-specific placeholders. Generate webhook signatures on the actual request body.
- [Database ER diagram](docs/ER.md)
- [Access, integration, queues, reporting and tests](docs/OPERATIONS.md)
- [Implementation and verification status](IMPLEMENTATION_STATUS.md)

## Local setup with Supabase

Run from `backend` in PowerShell. Use a fresh local Supabase project with Auth enabled. If you already have one, skip the CLI initialization and use its local credentials.

```powershell
npm ci
Copy-Item .env.example .env
docker compose up -d --wait redis
npx supabase init
npx supabase start
npx supabase status
```

Supabase applies migrations 0001 through 0007 in supabase/migrations when initializing an empty local database. For an existing local project apply pending migrations with `npx supabase migration up --local` from the project containing the migration. The migration expects Supabase roles, auth.users and auth.uid(). Never point local tests at production.

Set these values in the ignored .env file before starting either process.

| Variable | Use |
| --- | --- |
| DATABASE_URL | Private PostgreSQL URI from local Supabase. Use a trusted backend role with table access and RLS bypass. Keep this URI server-side. |
| SUPABASE_URL | Local Supabase API URL |
| SUPABASE_ANON_KEY | Publishable or legacy anon key for Auth |
| META_APP_SECRET | Meta app secret for webhook signatures |
| META_VERIFY_TOKEN | Private random token shared with Meta for subscription setup |
| WEB_SIGNING_SECRET | Private random master secret of at least 32 characters |
| REDIS_URL | Defaults to redis://127.0.0.1:6379 |
| HOST, PORT | Default 127.0.0.1 and 3000 |
| CORS_ORIGIN, LOG_LEVEL | Default http://localhost:3001 and info |

For local testing without Meta, use separate random values for the three webhook secrets. Generate each with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep secrets out of browser code and logs.

Run `npm run dev` and `npm run dev:worker` in separate terminals. For compiled execution run `npm run build` once, then `npm start` and `npm run worker` separately. Both processes accept SIGINT and SIGTERM.

## HTTP contract

Send JSON bodies. The API generates an x-request-id. Protected routes require `Authorization: Bearer <access_token>`. Supabase verifies the token via getUser. Profiles synchronize on successful login, profile reads and tenant creation. Confirm signup email through local Supabase mail when required.

| Method and path | Input and access |
| --- | --- |
| GET /health | Liveness |
| GET /ready | PostgreSQL and Redis connectivity, 503 when unavailable |
| POST /api/v1/auth/register | email and password (8–256 characters), returns confirmationRequired |
| POST /api/v1/auth/login | email and password, returns access_token and refresh_token |
| GET /api/v1/auth/me | Verified profile |
| POST /api/v1/tenants | Authenticated, send {"name":"Clinic"}. Creator becomes owner |
| GET /api/v1/tenants/:tenantId | Owner, manager or staff, includes settings and flags |
| PATCH /api/v1/tenants/:tenantId/settings | Owner or manager, shallow JSON merge such as {"timezone":"Asia/Kolkata"} |
| PUT /api/v1/tenants/:tenantId/features/:feature | Owner, send {"enabled":true} or false. instant_reply, auto_book and handoff_recall start disabled |
| GET /webhooks/meta | hub.mode=subscribe, hub.verify_token, hub.challenge |
| POST /webhooks/meta | WhatsApp Business messages and statuses. X-Hub-Signature-256 is sha256= followed by lowercase HMAC-SHA256 hex over exact JSON bytes using META_APP_SECRET |
| POST /webhooks/web | Signed server-to-server JSON as below |

### Provisioning and web signatures

A trusted operator must provision channel mappings. Replace the UUID and external IDs in this local example. A provider and external ID must identify one tenant. Extra members are provisioned in tenant_members using a verified profile ID and owner, manager or staff role.

```sql
insert into tenant_channels(tenant_id,provider,external_id) values
 ('<tenant-uuid>', 'web', 'clinic-site'),
 ('<tenant-uuid>', 'meta', '<phone_number_id>');
```

Use the following Node snippet with the master secret available in the trusted provisioning environment. Give the submitting server only its derived key. Reuse the same eventId on retries.

```js
import { createHmac } from 'node:crypto'
const sign = (key, text) => createHmac('sha256', key).update(text).digest('hex')
const channelId = 'clinic-site'
const channelKey = sign(process.env.WEB_SIGNING_SECRET, channelId)
const body = JSON.stringify({ channelId, eventId: 'form-001', data: { message: 'Hello' } })
await fetch('http://127.0.0.1:3000/webhooks/web', {
  method: 'POST', body,
  headers: { 'Content-Type': 'application/json', 'X-Web-Signature-256': 'sha256=' + sign(channelKey, body) }
})
```

### Delivery and recovery

Each tenant batch inserts raw_events and outbox in one SQL statement. Retries deduplicate by tenant, channel and provider event identifier. WhatsApp batches split into per-message or per-status JSON with channel context. Exact bytes are used for signature verification only. If one tenant fails after another commits, replay the batch safely.

The worker polls every 500 ms when idle. It leases up to 50 rows with SKIP LOCKED for 30 seconds. Expired incomplete leases are dispatched again with the raw event UUID as the BullMQ job ID. This covers failed enqueue, worker crashes and lost Redis data. The consumer revalidates stored JSON and commits processing timestamps and one append-only inbound.processed event together. The worker also resolves lead identity, persists messages and dispatches enabled service jobs.

BullMQ retries five times with exponential backoff from one second. Failed jobs remain in Redis. The next dispatch detects exhausted jobs and sets outbox.failed_at. Inspect those rows and the corresponding inbound job IDs. After correcting the cause, retry the retained job with BullMQ Job.retry(). If the job no longer exists, reset failed_at to null and available_at to now() only for the specific tenant and incomplete raw_event_id. Monitor backlog separately from API readiness.

## Verification

```powershell
npm run typecheck
npm test
npm run build
docker compose config -q
```

Vitest uses PGlite with a minimal Supabase auth schema and a fake Auth provider. One Redis test skips unless TEST_REDIS_URL is set. Use an isolated empty Redis instance because the test starts an inbound consumer.

```powershell
docker run --rm -d --name zelle-redis-check -p 127.0.0.1:16389:6379 redis:7-alpine
$env:TEST_REDIS_URL='redis://127.0.0.1:16389'
npm test
Remove-Item Env:TEST_REDIS_URL
docker stop zelle-redis-check
```

The compiled process test also needs RUN_LOCAL_STACK=1 and isolated PostgreSQL. Follow the full verification guide in docs/OPERATIONS.md. Regenerate API artifacts with npm run docs.
