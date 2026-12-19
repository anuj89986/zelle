import type { Database } from "../../adapters/db/postgres.js";
import type { Receipt } from "./model.js";
import type { Inbound } from "../../ports/QueuePort.js";
export function gatewayRepo(db: Database) {
  return {
    async accept(tenantId: string, items: Receipt[]) {
      // A single statement commits both tables, including during concurrent retries.
      await db.query(
        `with saved as (
insert into raw_events(tenant_id,channel_id,external_id,payload)
select $1,(item->>'channelId')::uuid,item->>'externalId',item->'payload'
from jsonb_array_elements($2::jsonb) with ordinality as a(item,ord) order by ord

on conflict(tenant_id,channel_id,external_id) do nothing returning id,tenant_id)
insert into outbox(tenant_id,raw_event_id) select tenant_id,id from saved`,
        [tenantId, JSON.stringify(items)],
      );
    },
    // Global dispatcher only leases identifiers. Expiry also recovers lost Redis jobs.
    async lease() {
      return (
        await db.query<Inbound>(`update outbox set attempts=attempts+1,available_at=now()+interval '30 seconds'
where id in (select o.id from outbox o where o.completed_at is null and o.failed_at is null and o.available_at<=now()
and not exists(select 1 from outbox p where p.tenant_id=o.tenant_id and p.completed_at is null and p.failed_at is null and p.position<o.position)
order by o.position limit 50 for update skip locked)
returning tenant_id as "tenantId",raw_event_id as "rawEventId"`)
      ).rows;
    },
    async fail(tenantId: string, id: string) {
      await db.query(
        "update outbox set failed_at=now() where tenant_id=$1 and raw_event_id=$2 and completed_at is null",
        [tenantId, id],
      );
    },
    async load(tenantId: string, id: string) {
      return (
        await db.query<{ payload: unknown }>(
          "select payload from raw_events where tenant_id=$1 and id=$2",
          [tenantId, id],
        )
      ).rows[0]?.payload;
    },
    async finish(tenantId: string, id: string) {
      return (
        (
          await db.query(
            `with done as (update raw_events set processed_at=now() where tenant_id=$1 and id=$2 and processed_at is null returning id)
update outbox set completed_at=now(),failed_at=null where tenant_id=$1 and raw_event_id in(select id from done) returning id`,
            [tenantId, id],
          )
        ).rows.length > 0
      );
    },
  };
}
