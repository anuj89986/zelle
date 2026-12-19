import { queries } from "./repository.js";
export * from "./service.js";
import { schedule } from "./service.js";
import { z } from "zod";
import { type Route, list, empty } from "../../http/routes/resource.js";
export function replyRoutes(r: Route) {
  r("GET", "follow-ups", list, (s, b) =>
    s.rows(queries.list, b.limit, b.offset),
  );
  r(
    "POST",
    "follow-ups",
    z.strictObject({
      conversationId: z.uuid(),
      text: z.string().min(1),
      due: z.iso.datetime(),
    }),
    (s, b) => schedule(s, b.conversationId, b.text, new Date(b.due)),
  );
  r("DELETE", "follow-ups/:id", empty, (s) => s.one(queries.cancel, s.id));
}
