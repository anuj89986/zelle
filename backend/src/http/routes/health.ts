import type { FastifyInstance } from "fastify";
export function health(app: FastifyInstance, ready: () => Promise<void>) {
  app.get("/health", async () => ({ ok: true }));
  app.get("/ready", async (_, reply) => {
    try {
      await ready();
      return { ready: true };
    } catch {
      return reply.code(503).send({ ready: false });
    }
  });
}
