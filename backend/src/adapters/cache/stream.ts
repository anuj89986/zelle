import { Redis } from "ioredis";
import type { FastifyReply } from "fastify";
export function stream(url: string) {
  const sub = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
  const clients = new Map<string, Set<FastifyReply>>();
  sub.on("error", () => {});
  sub.on("message", (key, body) => {
    for (const r of clients.get(key) ?? [])
      r.raw.write("event: metrics\ndata: " + body + "\n\n");
  });
  function end() {
    for (const clientsForTenant of clients.values())
      for (const r of clientsForTenant) r.raw.end();
  }
  return {
    end,
    close: () => {
      end();
      sub.disconnect();
    },
    async listen(tenant: string, r: FastifyReply) {
      const key = "metrics:" + tenant;
      await sub.subscribe(key);
      const set = clients.get(key) ?? new Set<FastifyReply>();
      clients.set(key, set);
      set.add(r);
      r.hijack();
      for (const [name, value] of Object.entries(r.getHeaders()))
        if (value !== undefined) r.raw.setHeader(name, value);
      r.raw.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
      });
      r.raw.write(": connected\n\n");
      const timer = setInterval(() => r.raw.write(": ping\n\n"), 15000);
      r.raw.once("close", () => {
        clearInterval(timer);
        set.delete(r);
        if (!set.size) {
          clients.delete(key);
          void sub.unsubscribe(key).catch(() => {});
        }
      });
    },
  };
}
