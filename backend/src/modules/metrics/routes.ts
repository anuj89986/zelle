import { queries } from "./repository.js";
import { z } from "zod";
import { type Route, list, empty } from "../../http/routes/resource.js";
import { report } from "./service.js";
import type { FastifyReply } from "fastify";
export function metricRoutes(
  r: Route,
  listen?: (t: string, r: FastifyReply) => Promise<void>,
) {
  const range = z
    .object({
      from: z.iso.datetime().optional(),
      to: z.iso.datetime().optional(),
    })
    .refine((b) => !b.from || !b.to || Date.parse(b.from) < Date.parse(b.to));
  for (const url of ["dashboard", "analytics/roi", "metrics"])
    r("GET", url, range, (s, b) =>
      report(s, new Date(b.from ?? 0), new Date(b.to ?? Date.now() + 1)),
    );
  r(
    "PUT",
    "metrics/baseline",
    z.strictObject({
      fee: z.number().nonnegative(),
      minutes: z.number().nonnegative(),
      baseline: z.record(z.string(), z.number()),
    }),
    (s, b) =>
      s.one(queries.saveBaseline, b.fee, b.minutes, JSON.stringify(b.baseline)),
    true,
  );
  r(
    "POST",
    "metrics/revenue",
    z.strictObject({
      leadId: z.uuid(),
      amount: z.number().positive(),
      reference: z.string().min(1),
    }),
    async (s, b) => {
      await s.one(queries.convert, b.leadId);
      await s.track("deal.won", b);
    },
    true,
  );
  r("GET", "metrics/daily", list, (s, b) =>
    s.rows(queries.daily, b.limit, b.offset),
  );
  r("GET", "dashboard/weekly", list, (s, b) =>
    s.rows(queries.weekly, b.limit, b.offset),
  );
  if (listen)
    r("GET", "dashboard/stream", empty, (s) => listen(s.tenantId, s.reply));
}
