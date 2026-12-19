import type { FastifyRequest } from "fastify";
import type { Gateway } from "./service.js";
import { HttpError } from "../../lib/errors.js";
export function controller(service: Gateway) {
  return {
    verify: async (r: FastifyRequest) => service.verify(r.query),
    receive: (provider: "web" | "meta") => async (r: FastifyRequest) => {
      if (!Buffer.isBuffer(r.body)) throw new HttpError(415, "JSON required");
      return service.receive(
        provider,
        r.body,
        r.headers[
          provider === "meta" ? "x-hub-signature-256" : "x-web-signature-256"
        ],
      );
    },
  };
}
