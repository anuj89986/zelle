import type { Scope } from "../../lib/repository.js";
import type { Database, Transaction } from "../db/postgres.js";
import { scope } from "../../lib/repository.js";
import type { QueueName, QueuePort, Inbound } from "../../ports/QueuePort.js";
import { z } from "zod";
export async function enqueue(
  s: Scope,
  queue: QueueName,
  kind: string,
  key: string,
  data: object,
  due = new Date(),
) {
  await s.rows(
    "insert into work_items(tenant_id,queue,kind,dedupe,data,due) values($1,$2,$3,$4,$5,$6) on conflict do nothing",
    queue,
    kind,
    key,
    JSON.stringify(data),
    due,
  );
}
export async function pump(db: Database, port: QueuePort) {
  const { rows } = await db.query<
    Inbound & { queue: QueueName; delay: number }
  >(`update work_items set lease=greatest(now(),due)+interval '2 minutes' where id in
(select id from work_items where done is null and not failed and due<=now()+interval '1 day' and (lease is null or lease<now()) order by due limit 50 for update skip locked)
returning queue,tenant_id as "tenantId",id as "rawEventId", greatest(0,ceil(extract(epoch from due-now())*1000))::int delay`);
  for (const row of rows)
    if ((await port.add(row.queue, row, row.delay)) === "failed")
      await db.query(
        "update work_items set failed=true where tenant_id=$1 and id=$2 and done is null",
        [row.tenantId, row.rawEventId],
      );
  return rows.length;
}
export type Handler = (s: Scope, kind: string, data: unknown) => Promise<void>;
export function processor(tx: Transaction, queue: QueueName, handle: Handler) {
  return async (input: unknown) => {
    const { tenantId, rawEventId } = z
      .object({ tenantId: z.uuid(), rawEventId: z.uuid() })
      .parse(input);
    await tx(async (db) => {
      const s = scope(tenantId, db);
      const job = (
        await s.rows<{ kind: string; data: unknown }>(
          "select kind,data from work_items where tenant_id=$1 and id=$2 and queue=$3 and done is null and due<=clock_timestamp() for update",
          rawEventId,
          queue,
        )
      )[0];
      if (!job) return;
      await handle(s, job.kind, job.data);
      await s.rows(
        "update work_items set done=now() where tenant_id=$1 and id=$2",
        rawEventId,
      );
    });
  };
}
