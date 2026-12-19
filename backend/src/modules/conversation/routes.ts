import { queries } from "./repository.js";
import { z } from "zod";
import { channel } from "../leads/index.js";
import { thread } from "./repository.js";
import { type Route, empty, list, page } from "../../http/routes/resource.js";
export function conversationRoutes(r: Route) {
  r(
    "GET",
    "conversations",
    z.object({ ...page, leadId: z.uuid().optional() }),
    (s, b) => s.rows(queries.list, b.leadId, b.limit, b.offset),
  );
  r("GET", "conversations/:id", empty, (s) => s.one(queries.get, s.id));
  r(
    "POST",
    "conversations",
    z.strictObject({ leadId: z.uuid(), channel }),
    (s, b) => thread(s, b.leadId, b.channel),
  );
  r(
    "PATCH",
    "conversations/:id",
    z.strictObject({ status: z.enum(["open", "closed", "pending"]) }),
    (s, b) => s.one(queries.changeStatus, s.id, b.status),
  );
  r(
    "GET",
    "messages",
    z.object({ ...page, conversationId: z.uuid() }),
    (s, b) => s.rows(queries.history, b.conversationId, b.limit, b.offset),
  );
}
