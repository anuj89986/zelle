import { queries } from "./repository.js";
import { z } from "zod";
import { type Route, page, list, empty } from "../../http/routes/resource.js";
import { stage, create, update, name } from "./schema.js";
import { combine, findLead } from "./service.js";
import { identify } from "../identity/index.js";
import { detail } from "./repository.js";
import { HttpError } from "../../lib/errors.js";
export function leadRoutes(r: Route) {
  r(
    "GET",
    "leads",
    z.object({
      ...page,
      q: z.string().default(""),
      source: z.string().optional(),
      stage: stage.optional(),
      assignedTo: z.uuid().optional(),
      tag: z.string().optional(),
    }),
    (s, b) =>
      s.rows(
        queries.search,
        b.q,
        b.stage,
        b.source,
        b.assignedTo,
        b.tag,
        b.limit,
        b.offset,
      ),
  );
  r("POST", "leads", create, async (s, { name, source, ...keys }) =>
    detail(s, await findLead(s, keys, name, source)),
  );
  r("GET", "leads/:id", empty, (s) => detail(s, s.id));
  r(
    "PATCH",
    "leads/:id",
    update,
    async (s, { name, stage, assignedTo, consent, optedOut, ...keys }) => {
      const identity = await identify(s, keys);
      if (identity.match && identity.match !== s.id)
        throw new HttpError(409, "Duplicate identity");
      await s.one(
        queries.update,
        s.id,
        name,
        stage,
        assignedTo !== undefined,
        assignedTo,
        consent,
        optedOut,
      );
      await identity.bind(s.id);
      return detail(s, s.id);
    },
  );
  r("DELETE", "leads/:id", empty, (s) => s.one(queries.archive, s.id), true);
  r(
    "POST",
    "leads/:id/merge",
    z.strictObject({ sourceId: z.uuid() }),
    (s, b) => combine(s, s.id, b.sourceId),
    true,
  );
  for (const [url, table] of [
    ["notes", "lead_notes"],
    ["tags", "lead_tags"],
    ["history", "lead_stage_history"],
  ] as const) {
    r("GET", "leads/:id/" + url, list, (s, b) =>
      s.rows(queries.children(table), s.id, b.limit, b.offset),
    );
    if (url !== "history")
      r(
        "DELETE",
        "leads/:id/" + url,
        z.strictObject({ itemId: z.uuid() }),
        (s, b) => s.one(queries.removeChild(table), s.id, b.itemId),
      );
  }
  r(
    "POST",
    "leads/:id/notes",
    z.strictObject({ note: z.string().min(1) }),
    (s, b) => s.one(queries.addNote, s.id, b.note, s.user),
  );
  r("POST", "leads/:id/tags", z.strictObject({ tag: name }), (s, b) =>
    s.one(queries.addTag, s.id, b.tag),
  );
}
