import { queries } from "./repository.js";
import { z } from "zod";
import { channel } from "../leads/index.js";
import type { Scope } from "../../lib/repository.js";
import type { MessagingPort } from "../../ports/MessagingPort.js";
import { enqueue } from "../../adapters/queue/repository.js";
export const sendInput = z.strictObject({
  conversationId: z.uuid(),
  text: z.string().trim().min(1).max(4000),
  key: z.string().min(1).max(200),
  channels: z.array(channel).min(1).optional(),
  template: z.string().optional(),
});
export type Send = z.infer<typeof sendInput> & {
  sender: string;
  feature?: string;
  guard?: string;
  campaign?: string;
  appointment?: string;
  version?: number;
};
export async function send(s: Scope, b: Send) {
  const key = "out:" + b.conversationId + ":" + b.sender + ":" + b.key;
  const row = await s.one<{ id: string }>(
    queries.queue,
    b.conversationId,
    b.text,
    b.sender,
    key,
    JSON.stringify(b),
  );
  await enqueue(s, "outbound", "send", key, { id: row.id });
  return row;
}
export async function deliver(
  s: Scope,
  input: unknown,
  adapter: MessagingPort,
) {
  const { id } = z.object({ id: z.uuid() }).parse(input);
  const m = (
    await s.rows<{
      options: Send;
      channel: string;
      consent: string[];
      paused: boolean;
      opted_out: boolean;
      lead_id: string;
      settings: Record<string, unknown>;
      status: string;
    }>(queries.lockDelivery, id)
  )[0];
  if (!m) return;
  const b = m.options;
  const stop = async (status: string) => {
    await s.rows(queries.setStatus, id, status);
    await s.track("message." + status, { messageId: id });
  };
  if (
    m.opted_out ||
    m.status === "closed" ||
    (b.sender !== "staff" && m.paused) ||
    (b.feature && !(await s.enabled(b.feature)))
  )
    return stop("suppressed");
  if (b.campaign && !(await s.rows(queries.activeCampaign, b.campaign)).length)
    return stop("suppressed");
  if (
    b.appointment &&
    !(await s.rows(queries.activeBooking, b.appointment, b.version)).length
  )
    return stop("suppressed");
  if (
    b.guard &&
    (await s.rows(queries.latestInbound, b.conversationId))[0]?.id !== b.guard
  )
    return stop("suppressed");
  const fallback = z.array(channel).catch([]).parse(m.settings.fallback);
  const templates = z.array(z.string()).catch([]).parse(m.settings.templates);
  let tried = false;
  for (const ch of new Set(b.channels ?? [m.channel, ...fallback])) {
    // A direct in-session reply may use the originating Meta channel only.
    const direct =
      (b.sender === "ai" || b.sender === "booking" || b.sender === "staff") &&
      ch === m.channel &&
      ["whatsapp", "instagram"].includes(ch) &&
      !b.template;
    if (
      (!direct && !m.consent.includes(ch)) ||
      !["sms", "rcs", "instagram", "whatsapp"].includes(ch)
    )
      continue;
    const to = (
      await s.rows<{ value: string }>(
        queries.destination,
        m.lead_id,
        ch === "instagram" ? "instagram" : "phone",
      )
    )[0]?.value;
    if (!to) continue;
    const template = ch === "whatsapp" ? b.template : undefined;
    if (template && !templates.includes(template)) continue;
    if (
      (ch === "instagram" || ch === "whatsapp") &&
      !template &&
      !(await s.rows(queries.recentSession, b.conversationId, ch)).length
    )
      continue;
    tried = true;
    let result;
    try {
      result = await adapter.send({
        channel: ch,
        to,
        text: b.text,
        key: id,
        template,
      });
    } catch {
      continue;
    }
    await s.rows(queries.markSent, id, ch, result.id, result.cost);
    await s.track("message.sent", {
      messageId: id,
      leadId: m.lead_id,
      conversationId: b.conversationId,
      channel: ch,
      sender: b.sender,
      cost: result.cost,
    });
    return;
  }
  await stop(tried ? "failed" : "suppressed");
}
export async function receipt(s: Scope, id: string, status: string) {
  if (!["sent", "delivered", "read", "failed"].includes(status)) return;
  await s.rows(queries.receipt, id, status);
}
