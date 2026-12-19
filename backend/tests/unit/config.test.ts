import { test, expect } from "vitest";
import { envSchema } from "../../src/config/env.js";
import { queues } from "../../src/ports/QueuePort.js";
import { retry } from "../../src/adapters/queue/bullmq.js";
test("missing credentials rejected", () =>
  expect(envSchema.safeParse({}).success).toBe(false));
test("six queues, five exponential retries, failed jobs retained", () => {
  expect(queues).toHaveLength(6);
  expect(retry).toMatchObject({
    attempts: 6,
    backoff: { type: "exponential" },
    removeOnFail: false,
  });
});
