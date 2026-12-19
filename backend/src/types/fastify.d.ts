import type { User } from "../modules/auth/index.js";
import type { Role } from "../modules/tenancy/index.js";
declare module "fastify" {
  interface FastifyRequest {
    user: User;
    tenantId: string;
    role: Role;
  }
}
