import { standalone } from "../auto-book/index.js";
import { intercept } from "../handoff-recall/index.js";
import { instant } from "../instant-reply/index.js";
import { receipt } from "../messaging/index.js";
import { scope } from "../../lib/repository.js";
import { receive } from "../conversation/index.js";
import type { QueuePort } from "../../ports/QueuePort.js";
import type { Transaction } from "../../adapters/db/postgres.js";
import { metrics } from "../metrics/index.js";
import { job, stored } from "./schema.js";
import { gatewayRepo } from "./repository.js";
export function inbound(
  transaction: Transaction,
  ad?: (tenant: string, id: string) => Promise<Record<string, string>>,
) {
  return async (data: unknown) => {
    const { tenantId, rawEventId } = job.parse(data);
    await transaction(async (db) => {
      const repo = gatewayRepo(db);
      const payload = stored.parse(await repo.load(tenantId, rawEventId));
      if (await repo.finish(tenantId, rawEventId)) {
        if (
          payload.provider === "web" &&
          ad &&
          typeof payload.body.data.leadgen === "string"
        ) {
          const fields = await ad(tenantId, payload.body.data.leadgen);
          payload.body.data = {
            source: "lead_ads",
            name: fields.full_name ?? fields.name ?? "Visitor",
            ...(fields.phone_number ? { phone: fields.phone_number } : {}),
            ...(fields.email ? { email: fields.email } : {}),
            message: "Lead form",
          };
        }
        const status =
          payload.provider === "meta" ? payload.body.statuses?.[0] : undefined;
        if (status)
          await receipt(scope(tenantId, db), status.id, status.status);
        else {
          const s = scope(tenantId, db);
          const b = await receive(s, rawEventId, payload);
          if (b) {
            const intercepted = await intercept(s, b);
            await instant(s, b, intercepted);
            if (!intercepted) await standalone(s, b);
          }
        }
        await metrics(db).track(tenantId, "inbound.processed", { rawEventId });
      }
    });
  };
}
export async function dispatch(
  repo: ReturnType<typeof gatewayRepo>,
  queue: QueuePort,
) {
  const rows = await repo.lease();
  const results = await Promise.allSettled(
    rows.map(async (row) => {
      if ((await queue.add("inbound", row)) === "failed")
        await repo.fail(row.tenantId, row.rawEventId);
    }),
  );
  if (results.some((r) => r.status === "rejected"))
    throw Error("Dispatch incomplete");
  return rows.length;
}
