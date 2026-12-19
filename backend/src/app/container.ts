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
export function services(db: Database, provider: AuthProvider, env: Env) {
  const auth = authentication(provider, profiles(db));
  const tenant = tenancy(tenants(db), auth);
  return { auth, tenant, gateway: gateway(env, tenant, gatewayRepo(db)) };
}
export function container(env: Env) {
  const pg = postgres(env.DATABASE_URL);
  const redis = redisCache(env.REDIS_URL);
  return {
    ...services(pg.db, supabase(env.SUPABASE_URL, env.SUPABASE_ANON_KEY), env),
    cache: redis.cache,
    ready: async () => {
      await Promise.all([pg.ready(), redis.ready()]);
    },
    close: async () => {
      redis.close();
      await pg.close();
    },
  };
}
export function workerContainer(env: Env) {
  const pg = postgres(env.DATABASE_URL);
  const log = pino({ level: env.LOG_LEVEL });
  const queue = bull(env.REDIS_URL, log);
  const worker = queue.consume(inbound(pg.transaction));
  const repo = gatewayRepo(pg.db);
  return {
    log,
    dispatch: () => dispatch(repo, queue.port),
    close: async () => {
      await worker.close();
      await queue.close();
      await pg.close();
    },
  };
}
