# API reference

Use Bearer authentication and x-tenant-id for tenant resources. See README for auth, webhooks and provider configuration.

| Method | Path | Input fields |
| --- | --- | --- |
| GET | /health |  |
| GET | /ready |  |
| POST | /api/v1/auth/register | email, password |
| POST | /api/v1/auth/login | email, password |
| GET | /api/v1/auth/me |  |
| GET | /api/v1/staff |  |
| POST | /api/v1/staff | name, hours, userId |
| PUT | /api/v1/staff/{id} | name, hours |
| DELETE | /api/v1/staff/{id} |  |
| POST | /api/v1/staff/{id}/oauth |  |
| POST | /api/v1/staff/{id}/oauth/callback | state, code |
| POST | /api/v1/staff/{id}/refresh |  |
| GET | /api/v1/availability | staffId, date |
| GET | /api/v1/appointments |  |
| POST | /api/v1/appointments | staffId, date, start, conversationId |
| GET | /api/v1/appointments/{id} |  |
| PATCH | /api/v1/appointments/{id} | staffId, date, start |
| DELETE | /api/v1/appointments/{id} |  |
| POST | /api/v1/appointments/{id}/attendance | status |
| GET | /api/v1/dashboard |  |
| GET | /api/v1/analytics/roi |  |
| GET | /api/v1/metrics |  |
| PUT | /api/v1/metrics/baseline | fee, minutes, baseline |
| POST | /api/v1/metrics/revenue | leadId, amount, reference |
| GET | /api/v1/metrics/daily |  |
| GET | /api/v1/dashboard/weekly |  |
| GET | /api/v1/dashboard/stream |  |
| POST | /api/v1/handoffs | conversationId, ownerId, reason |
| GET | /api/v1/handoffs |  |
| GET | /api/v1/handoffs/notifications |  |
| POST | /api/v1/handoffs/{id}/resume |  |
| GET | /api/v1/campaigns/inactive |  |
| GET | /api/v1/campaigns |  |
| POST | /api/v1/campaigns | name, body, channel, template, due, inactiveDays |
| GET | /api/v1/campaigns/{id} |  |
| DELETE | /api/v1/campaigns/{id} |  |
| GET | /api/v1/follow-ups |  |
| POST | /api/v1/follow-ups | conversationId, text, due |
| DELETE | /api/v1/follow-ups/{id} |  |
| GET | /api/v1/leads |  |
| POST | /api/v1/leads | phone, email, instagram, name, source |
| GET | /api/v1/leads/{id} |  |
| PATCH | /api/v1/leads/{id} | phone, email, instagram, name, stage, assignedTo, consent, optedOut |
| DELETE | /api/v1/leads/{id} |  |
| POST | /api/v1/leads/{id}/merge | sourceId |
| GET | /api/v1/leads/{id}/notes |  |
| DELETE | /api/v1/leads/{id}/notes | itemId |
| POST | /api/v1/leads/{id}/notes | note |
| GET | /api/v1/leads/{id}/tags |  |
| DELETE | /api/v1/leads/{id}/tags | itemId |
| POST | /api/v1/leads/{id}/tags | tag |
| GET | /api/v1/leads/{id}/history |  |
| POST | /api/v1/messages | conversationId, text, key, channels, template |
| GET | /api/v1/messages | conversationId |
| GET | /api/v1/messages/{id} |  |
| GET | /api/v1/conversations/{id}/summary |  |
| GET | /api/v1/knowledge-base |  |
| POST | /api/v1/knowledge-base | kind, title, answer, price |
| PUT | /api/v1/knowledge-base/{id} | kind, title, answer, price |
| DELETE | /api/v1/knowledge-base/{id} |  |
| GET | /api/v1/settings |  |
| PATCH | /api/v1/settings | timezone, days, open, close, holidays, duration, prompt, afterHours, questions, fallback, templates, sequence, escalationMinutes |
| GET | /api/v1/conversations |  |
| POST | /api/v1/conversations | leadId, channel |
| GET | /api/v1/conversations/{id} |  |
| PATCH | /api/v1/conversations/{id} | status |
| POST | /api/v1/tenants | name |
| GET | /api/v1/tenants/{tenantId} |  |
| PATCH | /api/v1/tenants/{tenantId}/settings |  |
| PUT | /api/v1/tenants/{tenantId}/features/{feature} | enabled |
| GET | /webhooks/meta | hub.mode, hub.verify_token, hub.challenge |
| POST | /webhooks/meta | object, entry |
| POST | /webhooks/web | eventId, channelId, data |
