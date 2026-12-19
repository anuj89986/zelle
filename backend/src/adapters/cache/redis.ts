import { Redis } from "ioredis";
import type { CachePort } from "../../ports/CachePort.js";
export function redisCache(url: string) {
  const redis = new Redis(url, {
    maxRetriesPerRequest: 1,
    commandTimeout: 2000,
    keyPrefix: "cache:",
  });
  redis.on("error", () => console.error("Cache unavailable"));
  const cache: CachePort = {
    async get(key) {
      const data = await redis.get(key);
      return data === null ? null : JSON.parse(data);
    },
    async set(key, value, ttl) {
      await redis.set(key, JSON.stringify(value), "EX", ttl);
    },
    async del(key) {
      await redis.del(key);
    },
  };
  return {
    cache,
    ready: async () => {
      await redis.ping();
    },
    close: () => redis.disconnect(),
  };
}
