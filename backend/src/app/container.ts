import { demoAuth } from "../adapters/db/demo.js";
import { stream } from "../adapters/cache/stream.js";
import { tick } from "../modules/metrics/index.js";
import { Redis } from "ioredis";
import { calendar } from "../adapters/calendar.js";
import { providers } from "../adapters/providers.js";
import { handlers } from "./jobs.js";
import { pump, processor } from "../adapters/queue/repository.js";
import type { Env } from "../config/env.js";
import { postgres, type Database } from "../adapters/db/postgres.js";
import { supabase } from "../adapters/supabase.js";
import {
  authentication,
  profiles,
  type AuthProvider,
} from "../modules/auth/index.js";
import { tenancy, tenants } from "../modules/tenancy/index.js";
import {
  gateway,
  gatewayRepo,
  inbound,
  dispatch,
} from "../modules/gateway/index.js";
import { redisCache } from "../adapters/cache/redis.js";
import { bull } from "../adapters/queue/bullmq.js";
import { pino } from "pino";
export function services(
  db: Database,
  provider: AuthProvider,
  env: Env,
  transaction: import("../adapters/db/postgres.js").Transaction,
) {
  const auth = authentication(provider, profiles(db));
  const tenant = tenancy(tenants(db), auth);
  return {
    stream: stream(env.REDIS_URL),
    calendar: calendar(env),
    transaction,
    auth,
    tenant,
    gateway: gateway(env, tenant, gatewayRepo(db)),
  };
}
export function container(env: Env) {
  const pg = postgres(env.DATABASE_URL);
  const redis = redisCache(env.REDIS_URL);
  const api = services(
    pg.db,
    env.AUTH_MODE === "demo"
      ? demoAuth(pg.db, env.DEMO_PASSWORD)
      : supabase(env.SUPABASE_URL, env.SUPABASE_ANON_KEY),
    env,
    pg.transaction,
  );
  return {
    ...api,
    cache: redis.cache,
    ready: async () => {
      await Promise.all([pg.ready(), redis.ready()]);
    },
    close: async () => {
      api.stream.close();
      redis.close();
      await pg.close();
    },
  };
}
export function workerContainer(env: Env) {
  const pg = postgres(env.DATABASE_URL);
  const log = pino({ level: env.LOG_LEVEL });
  const queue = bull(env.REDIS_URL, log);
  const processInbound = inbound(pg.transaction, (t, id) =>
    providers(env, t).lead(id),
  );
  const publisher = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  publisher.on("error", () => log.warn("Metrics stream unavailable"));
  function notify(process: (data: unknown) => Promise<void>) {
    return async (data: unknown) => {
      await process(data);
      const tenantId = (data as { tenantId: string }).tenantId;
      void publisher
        .publish("metrics:" + tenantId, JSON.stringify({ refresh: true }))
        .catch(() => log.warn("Stream publish failed"));
    };
  }
  const worker = queue.consume(notify(processInbound));
  let next = 0;
  const consumers = (
    ["ai", "outbound", "scheduled", "broadcast", "metrics"] as const
  ).map((q) =>
    queue.consume(notify(processor(pg.transaction, q, handlers(env))), q),
  );
  const repo = gatewayRepo(pg.db);
  return {
    log,
    dispatch: async () => {
      if (Date.now() > next) {
        await tick(pg.db);
        next = Date.now() + 30000;
      }
      return (
        (await dispatch(repo, queue.port)) + (await pump(pg.db, queue.port))
      );
    },
    close: async () => {
      await Promise.all([worker, ...consumers].map((w) => w.close()));
      publisher.disconnect();
      await queue.close();
      await pg.close();
    },
  };
}
