import type { FastifyInstance } from "fastify";
import type { Auth } from "../auth/index.js";
import type { Tenancy } from "./service.js";
import { tenantController } from "./controller.js";
import {
  authenticate,
  resolveTenant,
  authorize,
} from "../../http/middleware/access.js";
export function tenantRoutes(
  app: FastifyInstance,
  auth: Auth,
  service: Tenancy,
) {
  const c = tenantController(service);
  const member = [authenticate(auth), resolveTenant(service)];
  const path = "/api/v1/tenants/:tenantId";
  app.post("/api/v1/tenants", { preHandler: authenticate(auth) }, c.create);
  app.get(path, { preHandler: member }, c.get);
  app.patch(
    path + "/settings",
    { preHandler: [...member, authorize("owner", "manager")] },
    c.update,
  );
  app.put(
    path + "/features/:feature",
    { preHandler: [...member, authorize("owner")] },
    c.toggle,
  );
}
