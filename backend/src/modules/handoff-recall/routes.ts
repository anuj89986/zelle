import { queries } from "./repository.js";
import { z } from "zod";
import { type Route, list, empty, page } from "../../http/routes/resource.js";
import { enqueue } from "../../adapters/queue/repository.js";
import { takeover } from "./service.js";
export function recallRoutes(r: Route) {
  r(
    "POST",
    "handoffs",
    z.strictObject({
      conversationId: z.uuid(),
      ownerId: z.uuid().optional(),
      reason: z.string().default("Manual takeover"),
    }),
    (s, b) => takeover(s, b.conversationId, b.reason, b.ownerId ?? s.user),
  );
  r("GET", "handoffs", list, (s, b) => s.rows(queries.list, b.limit, b.offset));
  r("GET", "handoffs/notifications", list, (s, b) =>
    s.rows(queries.notifications, s.user, b.limit, b.offset),
  );
  r("POST", "handoffs/:id/resume", empty, async (s) => {
    await s.require("handoff_recall");
    const h = await s.one(queries.resolve, s.id);
    await s.rows(queries.resume, h.conversation_id);
    await s.track("handoff.resumed", { id: s.id });
  });
  r(
    "GET",
    "campaigns/inactive",
    z.object({ ...page, days: z.coerce.number().int().positive().default(30) }),
    (s, b) => s.rows(queries.dormant, b.days, b.limit, b.offset),
  );
  r("GET", "campaigns", list, (s, b) =>
    s.rows(queries.campaigns, b.limit, b.offset),
  );
  r("GET", "campaigns/:id", empty, (s) => s.one(queries.campaign, s.id));
  r(
    "POST",
    "campaigns",
    z.strictObject({
      name: z.string().min(1),
      body: z.string().min(1),
      channel: z.enum(["rcs", "sms", "whatsapp", "instagram"]),
      template: z.string().optional(),
      due: z.iso.datetime(),
      inactiveDays: z.number().int().min(0).default(30),
    }),
    async (s, b) => {
      await s.require("handoff_recall");
      const c = await s.one<{ id: string }>(
        queries.create,
        b.name,
        b.body,
        b.channel,
        b.template,
        b.due,
        b.inactiveDays,
      );
      await enqueue(
        s,
        "broadcast",
        "campaign",
        "campaign:" + c.id,
        { id: c.id },
        new Date(b.due),
      );
      return c;
    },
    true,
  );
  r("DELETE", "campaigns/:id", empty, (s) => s.one(queries.cancel, s.id), true);
}
