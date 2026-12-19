import { test, expect } from "vitest";
import { randomUUID, createHmac } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { Pool } from "pg";
import { spawn } from "node:child_process";
const active = process.env.RUN_LOCAL_STACK === "1";
test.skipIf(!active)(
  "compiled API → PostgreSQL → BullMQ → mock AI and SMS → booking → mock calendar → dashboard",
  async () => {
    const env = {
      ...process.env,
      PROVIDER_MODE: "mock",
      AUTH_MODE: "demo",
      DEMO_PASSWORD: randomUUID(),
      HOST: "127.0.0.1",
      PORT: "13671",
      DATABASE_URL:
        "postgres://postgres:local_test_only@127.0.0.1:15439/postgres",
      REDIS_URL: "redis://127.0.0.1:16389/4",
      META_VERIFY_TOKEN: "local",
      META_APP_SECRET: "local",
      WEB_SIGNING_SECRET: randomUUID(),
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_ANON_KEY: "fake",
      LOG_LEVEL: "warn",
    };
    const db = new Pool({ connectionString: env.DATABASE_URL });
    const children = [];
    try {
      if (
        !(await db.query("select to_regclass('public.tenants') as t")).rows[0].t
      ) {
        await db.query(await readFile("scripts/demo.sql", "utf8"));
        for (const file of (await readdir("supabase/migrations")).sort())
          await db.query(await readFile("supabase/migrations/" + file, "utf8"));
      }
      for (const app of ["api", "worker"])
        children.push(
          spawn(process.execPath, ["dist/app/" + app + ".js"], {
            env,
            windowsHide: true,
            stdio: "inherit",
          }),
        );
      const host = "http://127.0.0.1:13671";
      await expect
        .poll(
          async () =>
            fetch(host + "/ready")
              .then((r) => r.ok)
              .catch(() => false),
          { timeout: 15000 },
        )
        .toBe(true);
      const headers: Record<string, string> = {};
      async function api(
        path: string,
        body?: object,
        method = body ? "POST" : "GET",
      ) {
        const r = await fetch(host + "/api/v1/" + path, {
          method,
          headers: {
            ...headers,
            ...(body ? { "content-type": "application/json" } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const json = await r.json();
        expect(r.status, path + JSON.stringify(json)).toBe(200);
        return json;
      }
      headers.authorization =
        "Bearer " +
        (
          await api("auth/login", {
            email: "owner@demo.invalid",
            password: env.DEMO_PASSWORD,
          })
        ).access_token;
      const t = (await api("tenants", { name: "Fictional clinic" })).id;
      headers["x-tenant-id"] = t;
      for (const feature of ["instant_reply", "auto_book", "handoff_recall"])
        await api(
          "tenants/" + t + "/features/" + feature,
          { enabled: true },
          "PUT",
        );
      const staff = await api("staff", {
        name: "Demo",
        userId: (await api("auth/me")).id,
        hours: { days: [0, 1, 2, 3, 4, 5, 6] },
      });
      const lead = await api("leads", { name: "Demo", phone: "+12025550111" });
      await api("leads/" + lead.id, { consent: ["sms"] }, "PATCH");
      await db.query(
        "insert into tenant_channels(tenant_id,external_id,provider) values($1,$2,'web')",
        [t, t],
      );
      const mac = (key: string, body: string) =>
        createHmac("sha256", key).update(body).digest("hex");
      const body = JSON.stringify({
        channelId: t,
        eventId: "test",
        data: {
          source: "sms",
          phone: "+12025550111",
          message: "book appointment price",
        },
      });
      for (let i = 0; i < 2; i++)
        expect(
          (
            await fetch(host + "/webhooks/web", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-web-signature-256":
                  "sha256=" + mac(mac(env.WEB_SIGNING_SECRET, t), body),
              },
              body,
            })
          ).status,
        ).toBe(200);
      await expect
        .poll(async () => (await api("dashboard")).measured.outgoing, {
          timeout: 20000,
        })
        .toBe(1);
      const c = (await api("conversations"))[0];
      expect(await api("messages?conversationId=" + c.id)).toHaveLength(2);
      const date = new Date(Date.now() + 172800000).toISOString().slice(0, 10);
      const slots = await api(
        "availability?date=" + date + "&staffId=" + staff.id,
      );
      const b = {
        conversationId: c.id,
        staffId: staff.id,
        date,
        start: slots[0].starts,
      };
      const responses = await Promise.all(
        [1, 2].map(() =>
          fetch(host + "/api/v1/appointments", {
            method: "POST",
            headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify(b),
          }),
        ),
      );
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      await expect
        .poll(async () => (await api("appointments"))[0]?.sync, {
          timeout: 10000,
        })
        .toBe("mock");
      await api("metrics/revenue", {
        leadId: lead.id,
        amount: 500,
        reference: "demo",
      });
      expect((await api("dashboard")).measured.attributedRevenue).toBe(500);
    } finally {
      for (const child of children) child.kill();
      await db.end();
    }
  },
  60000,
);
