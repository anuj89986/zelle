import { workerContainer } from "./container.js";
import { environment } from "../config/env.js";
import { setTimeout as sleep } from "node:timers/promises";
const runtime = workerContainer(environment());
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    stopping = true;
  });
try {
  while (!stopping) {
    try {
      if (await runtime.dispatch()) continue;
    } catch {
      runtime.log.error("Outbox dispatch failed, pending leases will expire");
    }
    await sleep(500);
  }
} finally {
  await runtime.close();
}
