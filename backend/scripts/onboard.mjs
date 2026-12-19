import { readFile } from "node:fs/promises";
import { config } from "dotenv";
config({
  quiet: true,
  path: process.argv[2] === "--demo" ? ".env.demo" : ".env",
});
const base = process.env.LOCAL_API ?? "http://127.0.0.1:3000";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base))
  throw Error("Local API required");
const demo = process.argv[2] === "--demo";
const input = JSON.parse(
  await readFile(demo ? "scripts/clinic.json" : process.argv[2], "utf8"),
);
let token = process.env.OWNER_TOKEN,
  t;
async function api(method, path, body) {
  const result = await fetch(base + "/api/v1/" + path, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(t ? { "x-tenant-id": t } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!result.ok) throw Error(path + " failed " + result.status);
  return result.json();
}
if (demo)
  token = (
    await api("POST", "auth/login", {
      email: "owner@demo.invalid",
      password: process.env.DEMO_PASSWORD,
    })
  ).access_token;
const owner = await api("GET", "auth/me");
t = (await api("POST", "tenants", { name: input.name })).id;
console.log("Created tenant", t);
await api("PATCH", "settings", input.settings ?? {});
for (const feature of input.features ?? [])
  await api("PUT", "tenants/" + t + "/features/" + feature, { enabled: true });
for (const item of input.knowledge ?? [])
  await api("POST", "knowledge-base", item);
await api("POST", "staff", {
  userId: owner.id,
  name: demo ? "Dr Mira Demo" : (input.ownerName ?? "Owner"),
});
if (demo) {
  const lead = await api("POST", "leads", {
    name: "Sample patient",
    phone: "+12025550111",
    source: "demo",
  });
  await api("PATCH", "leads/" + lead.id, {
    consent: ["sms", "whatsapp", "rcs"],
  });
  await api("POST", "conversations", { leadId: lead.id, channel: "sms" });
  await api("PUT", "metrics/baseline", {
    fee: 2500,
    minutes: 4,
    baseline: { bookings: 12 },
  });
}
