import type { FastifyRequest } from "fastify";
import type { Auth } from "../../modules/auth/index.js";
import {
  tenantParams,
  type Tenancy,
  type Role,
} from "../../modules/tenancy/index.js";
import { HttpError } from "../../lib/errors.js";
export const authenticate = (auth: Auth) => async (r: FastifyRequest) => {
  const token = /^Bearer (\S+)$/i.exec(r.headers.authorization ?? "")?.[1];
  if (!token) throw new HttpError(401, "Bearer token required");
  r.user = await auth.verify(token);
};
export const resolveTenant =
  (service: Tenancy) => async (r: FastifyRequest) => {
    const { tenantId } = tenantParams.parse(r.params);
    r.role = await service.membership(tenantId, r.user.id);
    r.tenantId = tenantId;
  };
export const authorize =
  (...roles: Role[]) =>
  async (r: FastifyRequest) => {
    if (!roles.includes(r.role))
      throw new HttpError(403, "Insufficient permissions");
  };
