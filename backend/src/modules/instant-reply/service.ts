import { queries } from "./repository.js";
import { z } from "zod";
import { hours, open } from "../../lib/hours.js";
import { enqueue } from "../../adapters/queue/repository.js";
import type { Scope } from "../../lib/repository.js";
import { send } from "../messaging/index.js";
export type Incoming = {
  conversationId: string;
  leadId: string;
  messageId: string;
  text: string;
};
const config = hours.extend({
  questions: z.array(z.string()).default([]),
  afterHours: z
    .string()
    .default(
      "Our team is currently away. We will follow up during business hours.",
    ),
  sequence: z
    .array(z.object({ minutes: z.number().int().positive(), text: z.string() }))
    .max(10)
    .default([]),
});
export async function schedule(
  s: Scope,
  id: string,
  text: string,
  due: Date,
  guard?: string,
) {
  await s.require("instant_reply");
  const row = await s.one<{ id: string }>(
    queries.schedule,
    id,
    text,
    due,
    guard,
  );
  await enqueue(
    s,
    "scheduled",
    "follow",
    "follow:" + row.id,
    { id: row.id },
    due,
  );
  return row;
}
export async function follow(s: Scope, input: unknown) {
  if (!(await s.enabled("instant_reply"))) return;
  const { id } = z.object({ id: z.uuid() }).parse(input);
  const b = (
    await s.rows<{ conversation_id: string; guard: string; body: string }>(
      queries.claim,
      id,
    )
  )[0];
  if (b)
    await send(s, {
      sender: "followup",
      conversationId: b.conversation_id,
      key: id,
      text: b.body,
      feature: "instant_reply",
      ...(b.guard ? { guard: b.guard } : {}),
    });
}
export function score(text: string, count: number, total: number) {
  return Math.min(
    100,
    10 +
      (/book|appointment|urgent/i.test(text) ? 50 : 0) +
      (/price|cost/i.test(text) ? 25 : 0) +
      (total ? Math.round((60 * Math.min(count, total)) / total) : 0),
  );
}
export async function instant(s: Scope, b: Incoming, blocked = false) {
  const id = b.conversationId;
  await s.rows(queries.cancelPending, id);
  if (blocked) return;
  const h = config.parse((await s.one(queries.settings)).settings);
  const after = !open(new Date(), h);
  if (after) await s.track("after_hours", { leadId: b.leadId });
  if (!(await s.enabled("instant_reply"))) return;
  const state = await s.one<{
    paused: boolean;
    state: { answers?: string[]; asked?: boolean };
  }>(queries.lockConversation, id);
  if (state.paused) return;
  const answers = state.state.answers ?? [];
  if (state.state.asked && answers.length < h.questions.length)
    answers.push(b.text);
  const next = h.questions[answers.length];
  const points = score(b.text, answers.length, h.questions.length);
  await s.rows(
    queries.saveState,
    id,
    JSON.stringify({ answers, asked: Boolean(next) }),
  );
  await s.rows(
    queries.qualify,
    b.leadId,
    points,
    JSON.stringify(answers),
    !next && answers.length > 0,
  );
  await enqueue(s, "ai", "reply", "ai:" + b.messageId, {
    ...b,
    responses: [
      (after ? h.afterHours + " " : "") +
        (next ?? "Thanks for reaching out. How can we help?"),
    ],
  });
  for (const step of h.sequence)
    await schedule(
      s,
      id,
      step.text,
      new Date(Date.now() + step.minutes * 60000),
      b.messageId,
    );
}
