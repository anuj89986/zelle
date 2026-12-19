import type { FastifyRequest } from "fastify";
import type { Tenancy } from "./service.js";
import { create, settings, flagParams, toggle } from "./schema.js";
export function tenantController(service: Tenancy) {
  return {
    create: async (r: FastifyRequest) =>
      service.create(r.user, create.parse(r.body).name),
    get: async (r: FastifyRequest) => service.get(r.tenantId),
    update: async (r: FastifyRequest) =>
      service.update(r.tenantId, settings.parse(r.body)),
    toggle: async (r: FastifyRequest) =>
      service.toggle(
        r.tenantId,
        flagParams.parse(r.params).feature,
        toggle.parse(r.body).enabled,
      ),
  };
}
