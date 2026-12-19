import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Transaction } from "../../adapters/db/postgres.js";
import type { Auth } from "../../modules/auth/index.js";
import type { Tenancy } from "../../modules/tenancy/index.js";
import { authenticate, authorize } from "../middleware/access.js";
import { scope, type Scope } from "../../lib/repository.js";
declare module "fastify" {
  interface FastifyContextConfig {
    input?: z.ZodType;
  }
}
export const page = {
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
};
export const list = z.object(page);
export const empty = z.object({});
export type Context = Scope & { user: string; id: string; reply: FastifyReply };
export function routes(
  app: FastifyInstance,
  auth: Auth,
  tenant: Tenancy,
  transaction: Transaction,
) {
  return function route<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    schema: z.ZodType<T>,
    run: (s: Context, input: T) => Promise<unknown>,
    admin = false,
  ) {
    app.route({
      method,
      url: "/api/v1/" + path,
      config: { input: schema },
      preHandler: [
        authenticate(auth),
        async (r) => {
          r.tenantId = z.uuid().parse(r.headers["x-tenant-id"]);
          r.role = await tenant.membership(r.tenantId, r.user.id);
        },
        ...(admin ? [authorize("owner", "manager")] : []),
      ],
      handler: async (r, reply) => {
        const input = schema.parse(method === "GET" ? r.query : (r.body ?? {}));
        const id = path.includes(":id")
          ? z.object({ id: z.uuid() }).parse(r.params).id
          : "";
        let result: unknown;
        await transaction(async (db) => {
          result = await run(
            { ...scope(r.tenantId, db), user: r.user.id, id, reply },
            input,
          );
        });
        return result ?? { ok: true };
      },
    });
  };
}
export type Route = ReturnType<typeof routes>;
