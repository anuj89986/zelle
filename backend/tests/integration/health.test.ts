import { test, expect } from "vitest";
import { server } from "../../src/app/server.js";
import { envSchema } from "../../src/config/env.js";
test("liveness, security headers, request IDs and unavailable dependencies", async () => {
  const app = server(envSchema.parse(testEnv), {
    ready: async () => {
      throw Error();
    },
    close: async () => {},
  });
  const res = await app.inject("/health");
  expect(res.json()).toEqual({ ok: true });
  expect(res.headers["x-request-id"]).toBeTruthy();
  expect(res.headers["x-content-type-options"]).toBe("nosniff");
  expect((await app.inject("/ready")).statusCode).toBe(503);
  await app.close();
});
import { testEnv } from "../fixture.js";
