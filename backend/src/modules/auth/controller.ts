import type { FastifyRequest } from "fastify";
import type { Auth } from "./service.js";
import { credentials } from "./schema.js";
export function authController(auth: Auth) {
  return {
    register: async (r: FastifyRequest) =>
      auth.register(credentials.parse(r.body)),
    login: async (r: FastifyRequest) => auth.login(credentials.parse(r.body)),
    me: async (r: FastifyRequest) => auth.profile(r.user),
  };
}
