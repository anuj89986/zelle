import { settings } from "../tenancy/index.js";
import { queries } from "./repository.js";
import { z } from "zod";
import { sendInput, send } from "./service.js";
import { type Route, list, empty } from "../../http/routes/resource.js";
const knowledge = z.strictObject({
  kind: z.enum(["faq", "service", "pricing"]),
  title: z.string().min(1),
  answer: z.string().min(1),
  price: z.number().nonnegative().optional(),
});
export function messagingRoutes(r: Route) {
  r("POST", "messages", sendInput, (s, b) =>
    send(s, { ...b, sender: "staff" }),
  );
  r("GET", "messages/:id", empty, (s) => s.one(queries.message, s.id));
  r("GET", "conversations/:id/summary", empty, (s) =>
    s.one(queries.summary, s.id),
  );
  r("GET", "knowledge-base", list, (s, b) =>
    s.rows(queries.knowledge, b.limit, b.offset),
  );
  r(
    "POST",
    "knowledge-base",
    knowledge,
    (s, b) => s.one(queries.addKnowledge, b.kind, b.title, b.answer, b.price),
    true,
  );
  r(
    "PUT",
    "knowledge-base/:id",
    knowledge,
    (s, b) =>
      s.one(queries.replaceKnowledge, s.id, b.kind, b.title, b.answer, b.price),
    true,
  );
  r(
    "DELETE",
    "knowledge-base/:id",
    empty,
    (s) => s.one(queries.deleteKnowledge, s.id),
    true,
  );
  r("GET", "settings", empty, (s) => s.one(queries.settings));
  r(
    "PATCH",
    "settings",
    settings,
    (s, b) => s.one(queries.patchSettings, JSON.stringify(b)),
    true,
  );
}
