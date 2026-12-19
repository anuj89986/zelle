import { writeFile, mkdir } from "node:fs/promises";
import { server } from "../dist/app/server.js";
import { services } from "../dist/app/container.js";
import { envSchema } from "../dist/config/env.js";
const config = envSchema.parse({
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgres://localhost/local",
  SUPABASE_URL: "http://localhost",
  SUPABASE_ANON_KEY: "fake",
  META_APP_SECRET: "x",
  META_VERIFY_TOKEN: "x",
  WEB_SIGNING_SECRET: "x".repeat(32),
});
const app = server(config, {
  ...services({}, {}, config, async () => {}),
  ready: async () => {},
  close: async () => {},
});
const spec = (await app.inject("/openapi.json")).json();
await app.close();
const groups = {};
const lines = [
  "# API reference",
  "",
  "Use Bearer authentication and x-tenant-id for tenant resources. See README for auth, webhooks and provider configuration.",
  "",
  "| Method | Path | Input fields |",
  "| --- | --- | --- |",
];
for (const [path, methods] of Object.entries(spec.paths))
  for (const [verb, op] of Object.entries(methods)) {
    const group = path.split("/")[3] ?? path.split("/")[1];
    const method = verb.toUpperCase();
    const header = op.parameters
      .filter((x) => x.in === "header")
      .map((x) => ({
        key: x.name,
        value: x.name === "x-tenant-id" ? "{{tenantId}}" : "{{signature}}",
      }));
    const schema = op.requestBody?.content["application/json"].schema;
    const fields = Object.keys(schema?.properties ?? {});
    const query = op.parameters.filter((x) => x.in === "query" && x.required);
    const url =
      "{{baseUrl}}" +
      path.replace(/\{(\w+)\}/g, "{{$1}}") +
      (query.length
        ? "?" + query.map((x) => x.name + "={{" + x.name + "}}").join("&")
        : "");
    const sample = Object.fromEntries(
      fields
        .filter((k) => schema.required?.includes(k))
        .map((k) => [
          k,
          {
            enabled: true,
            amount: 250,
            fee: 100,
            minutes: 5,
            baseline: {},
            data: { message: "Demo" },
            entry: [],
            hours: {},
          }[k] ?? "{{" + k + "}}",
        ]),
    );
    if (schema) header.push({ key: "Content-Type", value: "application/json" });
    (groups[group] ??= []).push({
      name: method + " " + path,
      request: {
        method,
        url,
        header,
        auth: op.security.length
          ? {
              type: "bearer",
              bearer: [{ key: "token", value: "{{token}}", type: "string" }],
            }
          : { type: "noauth" },
        ...(schema
          ? { body: { mode: "raw", raw: JSON.stringify(sample, null, 2) } }
          : {}),
      },
    });
    lines.push(
      "| " +
        method +
        " | " +
        path +
        " | " +
        [...fields, ...query.map((x) => x.name)].join(", ") +
        " |",
    );
  }
await mkdir("docs", { recursive: true });
await writeFile("docs/API.md", lines.join("\n") + "\n");
await writeFile("docs/openapi.json", JSON.stringify(spec, null, 2));
await writeFile(
  "docs/Zelle.postman_collection.json",
  JSON.stringify(
    {
      info: {
        name: "Zellé backend",
        schema:
          "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      variable: [
        { key: "baseUrl", value: "http://127.0.0.1:3000" },
        { key: "token", value: "" },
        { key: "tenantId", value: "" },
      ],
      item: Object.entries(groups).map(([name, item]) => ({ name, item })),
    },
    null,
    2,
  ),
);
console.log(lines.length - 6, "API operations");
