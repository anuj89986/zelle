import { test, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { pino } from "pino";
import { bull } from "../../src/adapters/queue/bullmq.js";
import { redisCache } from "../../src/adapters/cache/redis.js";
const url = process.env.TEST_REDIS_URL;
test.skipIf(!url)(
  "real Redis cache, BullMQ deduplication and retry after failure",
  async () => {
    const cache = redisCache(url!);
    const queue = bull(url!, pino({ level: "silent" }));
    const data = { tenantId: randomUUID(), rawEventId: randomUUID() };
    let calls = 0;
    const worker = queue.consume(async (input) => {
      expect(input).toEqual(data);
      if (++calls === 1) throw Error("transient");
    });
    try {
      await cache.cache.set(data.tenantId, data, 5);
      expect(await cache.cache.get(data.tenantId)).toEqual(data);
      await cache.cache.del(data.tenantId);
      expect(await cache.cache.get(data.tenantId)).toBeNull();
      await queue.port.add("inbound", data);
      await queue.port.add("inbound", data);
      await expect.poll(() => calls, { timeout: 8000 }).toBe(2);
    } finally {
      cache.close();
      await worker.close();
      await queue.close();
    }
  },
  15000,
);
