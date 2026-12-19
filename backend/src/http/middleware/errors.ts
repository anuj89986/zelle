import { ZodError } from "zod";
import type { FastifyInstance } from "fastify";
import { HttpError } from "../../lib/errors.js";
export function errors(app: FastifyInstance) {
  app.setNotFoundHandler(() => {
    throw new HttpError(404, "Not found");
  });
  app.setErrorHandler((err: Error & { statusCode?: number }, req, res) => {
    const status = ["23503", "23505", "23P01", "23514"].includes(
      String((err as { code?: string }).code),
    )
      ? 409
      : err instanceof ZodError
        ? 400
        : (err.statusCode ?? 500);
    if (status >= 500) req.log.error({ status }, "Request failed");
    res.code(status).send({
      error:
        err instanceof HttpError
          ? err.message
          : status >= 500
            ? "Internal error"
            : "Request rejected",
      requestId: req.id,
    });
  });
}
