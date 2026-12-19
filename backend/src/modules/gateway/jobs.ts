import type { QueuePort } from "../../ports/QueuePort.js";
import type { Transaction } from "../../adapters/db/postgres.js";
import { metrics } from "../metrics/index.js";
import { job, stored } from "./schema.js";
import { gatewayRepo } from "./repository.js";
export function inbound(transaction: Transaction) {
  return async (data: unknown) => {
    const { tenantId, rawEventId } = job.parse(data);
    await transaction(async (db) => {
      const repo = gatewayRepo(db);
      stored.parse(await repo.load(tenantId, rawEventId));
      if (await repo.finish(tenantId, rawEventId)) {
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
