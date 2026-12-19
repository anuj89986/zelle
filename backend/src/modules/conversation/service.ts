import { queries } from "./repository.js";
import { z } from "zod";
import { contact } from "../identity/index.js";
import { findLead } from "../leads/index.js";
import type { Scope } from "../../lib/repository.js";
import { thread } from "./repository.js";
const data = z.object({
  source: z.enum(["instagram", "lead_ads", "web", "sms", "rcs"]).optional(),
  ...contact,
  name: z.string().optional(),
  message: z.string().optional(),
});
export async function receive(s: Scope, raw: string, payload: unknown) {
  const parsed = z
    .object({
      provider: z.string(),
      body: z.object({
        data: z.unknown().optional(),
        messages: z
          .array(
            z.object({
              from: z.string().optional(),
              text: z.object({ body: z.string() }).optional(),
            }),
          )
          .optional(),
      }),
    })
    .parse(payload);
  const msg = parsed.body.messages?.[0];
  if (parsed.provider === "meta" && !msg) return;
  const { source, name, message, ...keys } = data.parse(
    msg ? { phone: msg.from, message: msg.text?.body } : parsed.body.data,
  );
  const channel = msg ? "whatsapp" : (source ?? "web");
  const leadId = await findLead(
    s,
    keys,
    name ?? keys.phone ?? "Visitor",
    channel,
    true,
  );
  const { id } = await thread(s, leadId, channel);
  const row = await s.one<{ id: string }>(
    queries.insertIncoming,
    id,
    channel,
    message ?? "",
    raw,
  );
  await s.track("message.received", {
    leadId,
    conversationId: id,
    messageId: row.id,
    channel,
  });
  return { leadId, conversationId: id, messageId: row.id, text: message ?? "" };
}
