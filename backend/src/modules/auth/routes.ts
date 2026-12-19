import type { FastifyInstance } from "fastify";
import type { Auth } from "./service.js";
import { authController } from "./controller.js";
import { authenticate } from "../../http/middleware/access.js";
export function authRoutes(app: FastifyInstance, auth: Auth) {
  const c = authController(auth);
  app.post("/api/v1/auth/register", c.register);
  app.post("/api/v1/auth/login", c.login);
  app.get("/api/v1/auth/me", { preHandler: authenticate(auth) }, c.me);
}
