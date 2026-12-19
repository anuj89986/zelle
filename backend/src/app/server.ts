import Fastify, { LogController } from "fastify";
import { tenantRoutes } from "../modules/tenancy/index.js";
import { authRoutes } from "../modules/auth/index.js";
import type { services } from "./container.js";
import { gatewayRoutes } from "../modules/gateway/index.js";
import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { health } from "../http/routes/health.js";
import { errors } from "../http/middleware/errors.js";
import type { Env } from "../config/env.js";
export function server(
  env: Env,
  deps: { ready: () => Promise<void>; close: () => Promise<void> } & Partial<
    ReturnType<typeof services>
  >,
) {
  const app = Fastify({
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    logController: new LogController({ disableRequestLogging: true }),
    logger: { level: env.LOG_LEVEL },
  });
  app.register(cors, { origin: env.CORS_ORIGIN });
  app.register(helmet);
  app.register(rateLimit, { max: 300, timeWindow: "1 minute" });
  app.addHook("onRequest", async (req, res) => {
    res.header("x-request-id", req.id);
  });
  app.addHook("onResponse", async (req, res) =>
    req.log.info(
      {
        method: req.method,
        route: req.routeOptions.url,
        status: res.statusCode,
        ms: res.elapsedTime,
      },
      "Request complete",
    ),
  );
  app.addHook("onClose", async () => deps.close());
  errors(app);
  health(app, deps.ready);
  app.register(async (scope) => {
    if (deps.gateway) gatewayRoutes(scope, deps.gateway);
    if (deps.auth && deps.tenant) {
      authRoutes(scope, deps.auth);
      tenantRoutes(scope, deps.auth, deps.tenant);
    }
  });
  return app;
}
