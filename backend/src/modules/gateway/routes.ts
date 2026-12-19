import type { FastifyInstance } from "fastify";
import type { Gateway } from "./service.js";
import { controller } from "./controller.js";
export function gatewayRoutes(app: FastifyInstance, service: Gateway) {
  const c = controller(service);
  app.register(async (scope) => {
    scope.removeContentTypeParser("application/json");
    scope.addContentTypeParser(
      "application/json",
      { parseAs: "buffer" },
      (_, body, done) => done(null, body),
    );
    scope.get("/webhooks/meta", c.verify);
    scope.post("/webhooks/meta", c.receive("meta"));
    scope.post("/webhooks/web", c.receive("web"));
  });
}
