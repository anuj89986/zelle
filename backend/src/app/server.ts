import { docs } from "../http/routes/docs.js";
import { routes } from "../http/routes/resource.js";
import { leadRoutes } from "../modules/leads/index.js";
import { conversationRoutes } from "../modules/conversation/index.js";
import { messagingRoutes } from "../modules/messaging/index.js";
import { replyRoutes } from "../modules/instant-reply/index.js";
import { bookingRoutes } from "../modules/auto-book/index.js";
import { recallRoutes } from "../modules/handoff-recall/index.js";
import { metricRoutes } from "../modules/metrics/index.js";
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
  docs(app);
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
  app.addHook("preClose", async () => deps.stream?.end());
  app.addHook("onClose", async () => deps.close());
  errors(app);
  health(app, deps.ready);
  app.register(async (scope) => {
    if (deps.gateway) gatewayRoutes(scope, deps.gateway);
    if (deps.auth && deps.tenant) {
      authRoutes(scope, deps.auth);
      if (deps.transaction) {
        const r = routes(scope, deps.auth, deps.tenant, deps.transaction);
        if (deps.calendar) bookingRoutes(r, deps.calendar);
        metricRoutes(r, deps.stream?.listen);
        recallRoutes(r);
        replyRoutes(r);
        leadRoutes(r);
        messagingRoutes(r);
        conversationRoutes(r);
      }
      tenantRoutes(scope, deps.auth, deps.tenant);
    }
  });
  return app;
}
