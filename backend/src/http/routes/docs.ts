import type { FastifyInstance } from "fastify";
import { z } from "zod";
export function docs(app: FastifyInstance) {
  const paths: Record<string, Record<string, unknown>> = {};
  app.addHook("onRoute", (route) => {
    if (
      !route.url.startsWith("/api/") &&
      !route.url.startsWith("/webhooks/") &&
      !["/health", "/ready"].includes(route.url)
    )
      return;
    const method = String(route.method).toLowerCase();
    if (method === "head") return;
    const path = route.url.replace(/:(\w+)/g, "{$1}");
    const baseSchemas: Record<string, z.ZodType> = {
      "/api/v1/tenants": z.object({ name: z.string() }),
      "/api/v1/tenants/{tenantId}/features/{feature}": z.object({
        enabled: z.boolean(),
      }),
      "/api/v1/tenants/{tenantId}/settings": z.object({}).passthrough(),
      "/webhooks/web": z.object({
        eventId: z.string(),
        channelId: z.string(),
        data: z.object({}).passthrough(),
      }),
      "/webhooks/meta":
        method === "get"
          ? z.object({
              "hub.mode": z.literal("subscribe"),
              "hub.verify_token": z.string(),
              "hub.challenge": z.string(),
            })
          : z.object({
              object: z.string(),
              entry: z.array(z.object({}).passthrough()),
            }),
    };
    const input =
      route.config?.input ??
      (path.startsWith("/api/v1/auth/") && method === "post"
        ? z.object({ email: z.email(), password: z.string().min(8) })
        : baseSchemas[path]);
    const parameters: object[] = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
      in: "path",
      name: m[1],
      required: true,
      schema: { type: "string" },
    }));
    if (path.startsWith("/webhooks/") && method === "post")
      parameters.push({
        in: "header",
        name: path.endsWith("meta")
          ? "x-hub-signature-256"
          : "x-web-signature-256",
        required: true,
        schema: { type: "string" },
      });
    if (route.config?.input)
      parameters.push({
        in: "header",
        name: "x-tenant-id",
        required: true,
        schema: { type: "string", format: "uuid" },
      });
    const schema = input
      ? z.toJSONSchema(input, { io: "input", unrepresentable: "any" })
      : { type: "object" };
    const properties = "properties" in schema ? (schema.properties ?? {}) : {};
    if (method === "get")
      for (const [name, p] of Object.entries(properties))
        parameters.push({
          name,
          in: "query",
          schema: p,
          required:
            "required" in schema &&
            Array.isArray(schema.required) &&
            schema.required.includes(name),
        });
    const secure =
      path.startsWith("/api/") && !/auth\/(register|login)$/.test(path);
    const body =
      method !== "get" &&
      (!input ||
        Object.keys(properties).length ||
        "additionalProperties" in schema);
    (paths[path] ??= {})[method] = {
      parameters,
      security: secure ? [{ bearer: [] }] : [],
      ...(body
        ? { requestBody: { content: { "application/json": { schema } } } }
        : {}),
      responses: {
        200: { description: "Success" },
        400: { description: "Invalid input" },
        403: { description: "Access denied" },
        409: { description: "Conflict" },
      },
    };
  });
  app.get("/openapi.json", async () => ({
    openapi: "3.1.0",
    info: { title: "Zellé Lead Engine", version: "1.0.0" },
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
    },
    paths,
  }));
}
