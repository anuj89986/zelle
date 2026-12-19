import { queries } from "./repository.js";
import { z } from "zod";
import type { Calendar } from "../../adapters/calendar.js";
import { type Route, empty, list } from "../../http/routes/resource.js";
import { enqueue } from "../../adapters/queue/repository.js";
import { book, cancel, booking, slot } from "./service.js";
import { hourOverrides } from "../../lib/hours.js";
import { availability, policy } from "./repository.js";
import { randomUUID } from "node:crypto";
export function bookingRoutes(r: Route, cal: Calendar) {
  const staff = z.strictObject({
    name: z.string().min(1),
    hours: hourOverrides
      .extend({ duration: policy.shape.duration.removeDefault() })
      .partial()
      .default({}),
  });
  r("GET", "staff", list, (s, b) => s.rows(queries.staff, b.limit, b.offset));
  r(
    "POST",
    "staff",
    staff.extend({ userId: z.uuid() }),
    (s, b) =>
      s.one(queries.addStaff, b.userId, b.name, JSON.stringify(b.hours)),
    true,
  );
  r(
    "PUT",
    "staff/:id",
    staff,
    (s, b) => s.one(queries.updateStaff, s.id, b.name, JSON.stringify(b.hours)),
    true,
  );
  r("DELETE", "staff/:id", empty, (s) => s.one(queries.deactivate, s.id), true);
  r(
    "POST",
    "staff/:id/oauth",
    empty,
    async (s) => {
      await s.require("auto_book");
      const state = randomUUID();
      await s.rows(queries.authorize, s.id, state);
      return { url: cal.authorize(state) };
    },
    true,
  );
  r(
    "POST",
    "staff/:id/oauth/callback",
    z.object({ state: z.uuid(), code: z.string() }),
    async (s, b) => {
      await s.require("auto_book");
      await s.one(queries.claimCode, s.id, b.state);
      const token = await cal.connect(b.code, s.tenantId + s.id);
      await s.rows(queries.saveToken, s.id, token);
      await enqueue(s, "scheduled", "busy", randomUUID(), {
        id: s.id,
        version: 1,
      });
    },
    true,
  );
  r(
    "POST",
    "staff/:id/refresh",
    empty,
    async (s) => {
      await s.require("auto_book");
      await enqueue(s, "scheduled", "busy", randomUUID(), {
        id: s.id,
        version: 1,
      });
    },
    true,
  );
  r("GET", "availability", slot.omit({ start: true }), (s, b) =>
    availability(s, b.staffId, b.date),
  );
  r("GET", "appointments", list, (s, b) =>
    s.rows(queries.list, b.limit, b.offset),
  );
  r("GET", "appointments/:id", empty, (s) => s.one(queries.get, s.id));
  r("POST", "appointments", booking, (s, b) => book(s, b));
  r("PATCH", "appointments/:id", slot, (s, b) =>
    book(s, { ...b, conversationId: "" }, s.id),
  );
  r("DELETE", "appointments/:id", empty, (s) => cancel(s, s.id));
  r(
    "POST",
    "appointments/:id/attendance",
    z.object({ status: z.enum(["showed", "no_show"]) }),
    async (s, b) => {
      await s.require("auto_book");
      const result = await s.one(queries.attendance, s.id, b.status);
      await s.track("appointment." + b.status, { id: s.id });
      return result;
    },
  );
}
