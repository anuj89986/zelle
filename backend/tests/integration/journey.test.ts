import { test, beforeAll, afterAll, expect } from "vitest";
import { fixture, owner, other } from "../fixture.js";
import { scope } from "../../src/lib/repository.js";
import { receive } from "../../src/modules/conversation/index.js";
let f: Awaited<ReturnType<typeof fixture>>, t: string, lead: string, c: string;
beforeAll(async () => {
  f = await fixture();
  t = String((await f.tenant.create({ id: owner, email: null }, "Clinic"))!.id);
}, 30000);
afterAll(() => f.app.close());
async function api(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  payload?: object,
  status = 200,
  user = owner,
) {
  const res = await f.app.inject({
    method,
    url: "/api/v1/" + path,
    headers: { authorization: "Bearer " + user, "x-tenant-id": t },
    ...(payload ? { payload } : {}),
  });
  expect(res.statusCode, path + res.body).toBe(status);
  return res.json();
}
test("lead CRUD, identity match, isolation and manual merge", async () => {
  const a = { name: "Test", phone: "+1 (202) 555-0111" };
  lead = (await api("POST", "leads", a)).id;
  await api("POST", "leads", a, 409);
  await api("GET", "leads/" + lead, undefined, 403, other);
  await api("PATCH", "leads/" + lead, {
    assignedTo: owner,
    consent: ["sms", "whatsapp"],
  });
  const second = await api("POST", "leads", {
    name: "Alias",
    email: "alias@example.org",
  });
  await api("POST", "leads/" + lead + "/merge", { sourceId: second.id });
  const x = await receive(scope(t, f.db), "raw1", {
    provider: "meta",
    body: { messages: [{ from: "12025550111", text: { body: "hello" } }] },
  });
  expect(x?.leadId).toBe(lead);
  c = x!.conversationId;
  expect(await api("GET", "messages?conversationId=" + c)).toHaveLength(1);
  const tmp = await api("POST", "leads", { name: "Remove" });
  await api("DELETE", "leads/" + tmp.id);
  await api("GET", "leads/" + tmp.id, undefined, 404);
});
test("disabled booking, overlapping attempts, cancellation and rescheduling", async () => {
  const staff = await api("POST", "staff", {
    userId: owner,
    name: "Dr Demo",
    hours: { days: [0, 1, 2, 3, 4, 5, 6] },
  });
  const date = new Date(Date.now() + 172800000).toISOString().slice(0, 10);
  const path = "availability?date=" + date + "&staffId=" + staff.id;
  await api("GET", path, undefined, 403);
  await f.tenant.toggle(t, "auto_book", true);
  const slots = await api("GET", path);
  const b = {
    conversationId: c,
    staffId: staff.id,
    date,
    start: slots[0].starts,
  };
  const results = await Promise.all(
    [1, 2].map(() =>
      f.app.inject({
        url: "/api/v1/appointments",
        method: "POST",
        headers: { authorization: "Bearer " + owner, "x-tenant-id": t },
        payload: b,
      }),
    ),
  );
  expect(results.map((x) => x.statusCode).sort()).toEqual([200, 409]);
  const id = results.find((x) => x.statusCode === 200)!.json().id;
  await api("PATCH", "appointments/" + id, { ...b, start: slots[1].starts });
  await api("DELETE", "appointments/" + id);
  expect(await api("GET", path)).toHaveLength(slots.length);
});
import { recallJob } from "../../src/modules/handoff-recall/index.js";
import { deliver } from "../../src/modules/messaging/index.js";
import { mock } from "../../src/adapters/providers.js";
import { instant } from "../../src/modules/instant-reply/index.js";
test("pause, resume, cancellation, consent and failed delivery", async () => {
  const s = scope(t, f.db);
  await f.tenant.toggle(t, "handoff_recall", true);
  await f.tenant.toggle(t, "instant_reply", true);
  const h = await api("POST", "handoffs", { conversationId: c });
  expect((await api("GET", "conversations/" + c)).paused).toBe(true);
  await api("POST", "handoffs/" + h.id + "/resume");
  await api("POST", "follow-ups", {
    conversationId: c,
    due: new Date().toISOString(),
    text: "test",
  });
  const messageId = (await api("GET", "messages?conversationId=" + c))[0].id;
  await instant(s, {
    text: "hello",
    leadId: lead,
    conversationId: c,
    messageId,
  });
  expect((await api("GET", "follow-ups"))[0].status).toBe("cancelled");
  const campaign = await api("POST", "campaigns", {
    name: "demo",
    body: "test",
    channel: "sms",
    due: new Date().toISOString(),
    inactiveDays: 0,
  });
  await recallJob(s, "campaign", campaign);
  expect((await api("GET", "campaigns/" + campaign.id)).delivery).toBeNull();
  await api("PATCH", "leads/" + lead, { consent: ["sms"] });
  const b = { conversationId: c, key: "a", text: "test", channels: ["sms"] };
  const m = await api("POST", "messages", b);
  expect((await api("POST", "messages", b)).id).toBe(m.id);
  await deliver(s, m, {
    ...mock,
    send: async () => {
      throw Error();
    },
  });
  expect((await api("GET", "messages/" + m.id)).status).toBe("failed");
});
import { aggregate } from "../../src/modules/metrics/index.js";
test("zero fee, actual revenue, ROI and weekly aggregation", async () => {
  expect((await api("GET", "analytics/roi")).measured.roiPercent).toBeNull();
  await api("PUT", "metrics/baseline", {
    fee: 100,
    minutes: 5,
    baseline: { bookings: 10 },
  });
  await api("POST", "metrics/revenue", {
    leadId: lead,
    amount: 250,
    reference: "order",
  });
  expect((await api("GET", "dashboard")).measured.roiPercent).toBe(150);
  await aggregate(scope(t, f.db));
  expect(await api("GET", "dashboard/weekly")).toHaveLength(1);
});
import { intercept } from "../../src/modules/handoff-recall/index.js";
import { reply } from "../../src/modules/conversation/index.js";
import { vi } from "vitest";
test("partial settings retain timezone and reject bad zones", async () => {
  await api("PATCH", "settings", { timezone: "Asia/Kolkata" });
  expect(
    (await api("PATCH", "settings", { prompt: "Hello" })).settings.timezone,
  ).toBe("Asia/Kolkata");
  await api("PATCH", "settings", { timezone: "Invalid/zone" }, 400);
});
test("paused and opted out customers receive no automated replies", async () => {
  const s = scope(t, f.db);
  const input = { conversationId: c, leadId: lead, text: "human please" };
  await intercept(s, input);
  const complete = vi.fn(mock.complete);
  await reply(s, { conversationId: c, messageId: owner }, { complete });
  expect(complete).not.toHaveBeenCalled();
  await intercept(s, { ...input, text: "STOP" });
  const h = (await api("GET", "handoffs"))[0];
  await api("POST", "handoffs/" + h.id + "/resume");
  const out = await api("POST", "messages", {
    conversationId: c,
    key: "opted",
    text: "no",
  });
  const send = vi.fn(mock.send);
  await deliver(s, out, { ...mock, send });
  expect(send).not.toHaveBeenCalled();
  expect((await api("GET", "messages/" + out.id)).status).toBe("suppressed");
});
test("all requested resource groups documented", async () => {
  const spec = (await f.app.inject("/openapi.json")).json();
  for (const path of [
    "leads",
    "conversations",
    "messages",
    "appointments",
    "availability",
    "staff",
    "handoffs",
    "campaigns",
    "follow-ups",
    "knowledge-base",
    "settings",
    "dashboard",
    "metrics",
    "analytics/roi",
  ])
    expect(spec.paths["/api/v1/" + path]).toBeDefined();
});
import { standalone } from "../../src/modules/auto-book/index.js";
test("standalone booking requires a previously offered slot, independent of instant reply", async () => {
  await f.tenant.toggle(t, "instant_reply", false);
  const l = await api("POST", "leads", { name: "Booking only" });
  const conversationId = (
    await api("POST", "conversations", { leadId: l.id, channel: "web" })
  ).id;
  const s = scope(t, f.db);
  const date = new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10);
  const request = async (text: string) => {
    await f.db.transaction((tx) =>
      standalone(scope(t, tx), {
        text,
        conversationId,
        messageId: crypto.randomUUID(),
      }),
    );
  };
  await request("BOOK invalid");
  expect(
    (await api("GET", "appointments")).filter(
      (a: { conversation_id: string }) => a.conversation_id === conversationId,
    ),
  ).toHaveLength(0);
  await request("slots " + date);
  const slot = (await api("GET", "conversations/" + conversationId)).state
    .slots[0];
  await request("BOOK " + slot.start);
  expect(
    await s.rows(
      "select * from appointments where tenant_id=$1 and conversation_id=$2",
      conversationId,
    ),
  ).toHaveLength(1);
});
