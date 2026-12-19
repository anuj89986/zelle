import { test, expect, beforeAll, afterAll } from "vitest";
import { createHmac } from "node:crypto";
import { fixture, owner, other, testEnv } from "../fixture.js";
import {
  dispatch,
  inbound,
  gatewayRepo,
} from "../../src/modules/gateway/index.js";
import type { Inbound } from "../../src/ports/QueuePort.js";
let f: Awaited<ReturnType<typeof fixture>>, tenantId: string;
beforeAll(async () => {
  f = await fixture();
  tenantId = String(
    (await f.tenant.create({ id: owner, email: null }, "A"))!.id,
  );
  await f.db.query(
    "insert into tenant_channels(tenant_id,provider,external_id) values($1,'web','site'),($1,'meta','123')",
    [tenantId],
  );
}, 30000);
afterAll(async () => f?.app.close());
const mac = (key: string, value: string) =>
  createHmac("sha256", key).update(value).digest("hex");
const send = (
  body: object,
  provider = "web",
  secret = mac(testEnv.WEB_SIGNING_SECRET, "site"),
) => {
  const payload = JSON.stringify(body, null, 2);
  return f.app.inject({
    url: "/webhooks/" + provider,
    method: "POST",
    payload,
    headers: {
      "content-type": "application/json",
      [provider === "web" ? "x-web-signature-256" : "x-hub-signature-256"]:
        "sha256=" + mac(secret, payload),
    },
  });
};
const web = { channelId: "site", eventId: "e1", data: { message: "hi" } };
test("Meta challenge, signature rejection and strict web validation", async () => {
  expect(
    (
      await f.app.inject(
        "/webhooks/meta?hub.mode=subscribe&hub.verify_token=verify&hub.challenge=abc",
      )
    ).body,
  ).toBe("abc");
  expect((await send(web, "meta", "wrong")).statusCode).toBe(401);
  expect((await send(web, "web", "wrong")).statusCode).toBe(401);
  expect((await send({ ...web, tenantId: other })).statusCode).toBe(400);
  expect(
    (
      await send(
        { ...web, channelId: "missing" },
        "web",
        mac(testEnv.WEB_SIGNING_SECRET, "missing"),
      )
    ).statusCode,
  ).toBe(404);
});
test("duplicate web requests create one record, recover after queue loss, process once", async () => {
  for (let i = 0; i < 2; i++) expect((await send(web)).statusCode).toBe(200);
  const repo = gatewayRepo(f.db);
  expect((await f.db.query("select * from raw_events")).rows).toHaveLength(1);
  expect((await f.db.query("select * from outbox")).rows).toHaveLength(1);
  await expect(
    dispatch(repo, {
      add: async () => {
        throw Error();
      },
    }),
  ).rejects.toThrow();
  const jobs: Inbound[] = [];
  const queue = {
    add: async (_: string, data: Inbound) => {
      jobs.push(data);
      return "queued" as const;
    },
  };
  expect(await dispatch(repo, queue)).toBe(0);
  await f.db.exec("update outbox set available_at=now()");
  expect(await dispatch(repo, queue)).toBe(1);
  const handle = inbound((fn) => f.db.transaction((tx) => fn(tx)));
  await expect(handle({ ...jobs[0], tenantId: other })).rejects.toThrow();
  await handle(jobs[0]);
  await handle(jobs[0]);
  expect(
    (await f.db.query("select * from events where type='inbound.processed'"))
      .rows,
  ).toHaveLength(1);
  await expect(f.db.query("delete from events")).rejects.toThrow();
  expect(
    (await f.db.query("select * from outbox where completed_at is null")).rows,
  ).toHaveLength(0);
});
test("signed Meta batch deduplicates messages and records terminal failures", async () => {
  const body = {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "123" },
              messages: [{ id: "a" }, { id: "b" }, { id: "a" }],
            },
          },
        ],
      },
    ],
  };
  expect((await send(body, "meta", "meta")).statusCode).toBe(200);
  for (let n = 0; n < 2; n++)
    expect(
      await dispatch(gatewayRepo(f.db), { add: async () => "failed" }),
    ).toBe(1);
  expect(
    (await f.db.query("select * from outbox where failed_at is not null")).rows,
  ).toHaveLength(2);
});
