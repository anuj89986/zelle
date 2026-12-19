# Backend operating guide

## Access and data

Use bearer tokens and the x-tenant-id header for all business routes. The API verifies membership for every request. The original tenants API uses the tenant UUID in the URL. Owners control service flags. Owners and managers can maintain staff, knowledge, settings, revenue, baselines and campaigns and merge or archive leads. Staff can maintain conversations, bookings, handoffs, leads and consent. Use limit (1–100, default 25) and offset (default 0) on lists.

A tenant's settings include timezone (IANA), open and close (integer local hours), days (Sunday 0), holidays (YYYY-MM-DD), duration (minutes), prompt, questions, afterHours, sequence, fallback, templates and escalationMinutes. See scripts/clinic.json. Staff hours override individual tenant fields. A service flag is required for new automation. Read access to historical records remains available.

Phone numbers require a country code. Formatting punctuation is removed and 00 becomes +. Email is lowercased. Conflicting identifiers require manual resolution. PATCH adds aliases. Explicit merge retains the survivor's profile and transfers identifiers, notes, tags, history and threads. Consent intersects, opt-out takes priority and the old record is archived. Review aliases before enabling sends. DELETE archives and preserves identity history.

## Provider contracts

Mock mode never calls Claude, Meta, Google, SMS or RCS providers. Supabase login remains separate unless AUTH_MODE=demo. The mock model selects the first approved answer. Ask for "slots YYYY-MM-DD" and then "BOOK <exact ISO timestamp>" to simulate the slot tools. The first active staff ID supplies availability. Real model output is constrained to answer indices and validated calls. Conversation summaries are short extracts of recent messages. Prompt and knowledge entries are trusted operator content. Review before enabling any live workflow.

Live connectors are unverified. Use separate staging credentials and check model IDs, Meta version, fees, OAuth scopes, channel policies and provider quotas before use. Keep all secrets in a backend secrets store. Never store tokens in tenant settings. PROVIDER_CONFIG is a JSON object keyed by tenant UUID. Each value accepts token, phoneId, instagramId, sms, rcs, relayToken and cost (per-channel amount). SMS and RCS are HTTPS relay contracts. POST a JSON object with channel, to, text, key and optional template using bearer auth and an idempotency-key header. Return JSON with id. The relay must enforce carrier-specific capability, regulatory and throughput rules. Queue limits are shared across tenants, ten jobs per second per queue. Use signed /webhooks/web for inbound SMS or RCS with data.source and data.phone. WhatsApp status callbacks map provider IDs to messages. Instagram text and page leadgen callbacks use the signed Meta endpoint. Map the appropriate page, Instagram account or WhatsApp phone ID in tenant_channels. Only trusted operators can provision these mappings.

For an inbound reply configure a lead's consent with PATCH /leads/:id using {"consent":["sms","rcs","whatsapp"]} only when permission has been captured. A direct customer-initiated WhatsApp or Instagram session permits in-channel staff/AI replies within 24 hours. Proactive sends require explicit channel permission. STOP, unsubscribe and opt out suppress further sends. Approved WhatsApp template names go in settings.templates. The reminder uses appointment_reminder with en_US and no variable components. RCS, WhatsApp template and SMS are tried in order. Providers without idempotency support can duplicate sends after an ambiguous network failure. Examine failed or suppressed messages before retrying.

Google OAuth uses GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI and a random 32-byte hex CALENDAR_KEY. POST staff/:id/oauth to obtain the consent URL. A trusted redirect handler must return the code and state to the authenticated POST staff/:id/oauth/callback endpoint. Refresh tokens are encrypted with AES-256-GCM and bound to tenant and staff. The worker exchanges a refresh token per operation. Initial connection and POST staff/:id/refresh import the next 30 days of busy windows. Refresh before offering times. The local database is authoritative. Calendar changes between imports can conflict. Sync failures preserve reservations. Inspect appointments.sync and failed work items. Rescheduling keeps the same staff member. Reminders default to 24 hours before the start, or immediately for shorter notice.

## Jobs and monitoring

The API commits raw events with the outbox. Delivery advances one event at a time per tenant. After five retries an exhausted head is marked failed. Review outbox.failed_at. Other work uses work_items with a two-minute recovery lease and delayed BullMQ jobs within a 24-hour horizon. Completed jobs are idempotent at the database layer. Inspect work_items.failed and BullMQ failed sets. Fix the cause before retrying the retained BullMQ job. If lost, clear failed and lease for that particular incomplete row only. Check sync state and provider delivery first.

The metrics worker schedules aggregates every five minutes. Results include today's and yesterday's UTC dates plus the previous completed Monday–Sunday report. The authenticated dashboard/stream SSE route sends metrics refresh notifications via Redis. Use an HTTP streaming client supporting authorization headers. Fetch dashboard on refresh. /metrics and /analytics/roi accept optional UTC ISO from and to boundaries. The interval is half open. Conversion compares distinct lead conversions with creation events in the interval. Show rate uses attended and missed appointments only. Staff-recorded deal amounts require a unique reference. ROI is null for a zero fee. Set the baseline fee for the comparison period. It is applied once per report without proration. Hour savings use minutes per sent AI message. Estimated cost sums configured per-message costs and token rates. Use the same currency throughout. No currency conversion is performed.

## Tests

npm test runs the credential-free suite. To run all integration tests, use disposable empty PostgreSQL and Redis containers. The compiled stack test creates roles, tables and fictional records in that database and uses Redis DB 4. Do not reuse application services.

```powershell
docker run --rm -d --name zelle-check-pg -e POSTGRES_PASSWORD=local_test_only -p 127.0.0.1:15439:5432 postgres:16-alpine
docker run --rm -d --name zelle-check-redis -p 127.0.0.1:16389:6379 redis:7-alpine
npm run typecheck
npm run build
$env:RUN_LOCAL_STACK='1'
$env:TEST_REDIS_URL='redis://127.0.0.1:16389'
npm test
Remove-Item Env:RUN_LOCAL_STACK,Env:TEST_REDIS_URL
docker stop zelle-check-pg zelle-check-redis
```

