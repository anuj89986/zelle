import { queries } from "./repository.js";
import { z } from "zod";
import type { Scope } from "../../lib/repository.js";
import type { LlmPort } from "../../ports/LlmPort.js";
import { send } from "../messaging/index.js";
export const tool = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("save_lead_fields"),
    args: z.strictObject({ interest: z.string().max(150) }),
  }),
  z.strictObject({
    name: z.literal("update_lead_stage"),
    args: z.strictObject({ stage: z.literal("CONTACTED") }),
  }),
  ...(
    [
      "check_availability",
      "offer_slots",
      "book_appointment",
      "request_handoff",
      "schedule_followup",
    ] as const
  ).map((name) =>
    z.strictObject({ name: z.literal(name), args: z.strictObject({}) }),
  ),
]);
export const decision = z.strictObject({
  answer: z.number().int().nonnegative(),
  calls: z.array(tool).max(4),
});
export type ToolSet = Record<string, () => Promise<string | void>>;
export async function reply(
  s: Scope,
  input: unknown,
  llm: LlmPort,
  tools: ToolSet = {},
  responses: string[] = [],
) {
  const { conversationId, messageId } = z
    .object({ conversationId: z.uuid(), messageId: z.uuid() })
    .parse(input);
  if (!(await s.enabled("instant_reply"))) return;
  const c = (
    await s.rows<{ lead_id: string; prompt: string }>(
      queries.lockForReply,
      conversationId,
    )
  )[0];
  if (!c) return;
  const rows = await s.rows<{ body: string; sender: string; id: string }>(
    queries.recent,
    conversationId,
  );
  if (rows[0]?.id !== messageId) return;
  if (
    (
      await s.rows(
        queries.alreadyReplied,
        "out:" + conversationId + ":ai:" + messageId,
      )
    ).length
  )
    return;
  const history = rows.reverse().map((x) => x.sender + ": " + x.body);
  const summary = history
    .slice(-8)
    .map((line) => line.slice(0, 160))
    .join("\n");
  const kb = await s.rows<{
    title: string;
    answer: string;
    price: string | null;
  }>(queries.knowledge);
  const answers = [
    ...responses,
    "Thanks for your message. A team member can help with more details.",
    ...kb.map(
      (k) => k.title + ": " + k.answer + (k.price ? " " + k.price : ""),
    ),
  ];
  const allowed = [
    "save_lead_fields",
    "update_lead_stage",
    ...Object.keys(tools),
  ];
  const usage = await llm.complete({
    system: c.prompt ?? "Help this customer.",
    history,
    answers,
    tools: allowed,
    summary,
  });
  await s.rows(
    queries.recordUsage,
    conversationId,
    usage.model,
    usage.input,
    usage.output,
    usage.cost,
  );
  await s.rows(queries.summarize, conversationId, summary);
  await s.track("ai.response", {
    conversationId,
    cost: usage.cost,
    input: usage.input,
    output: usage.output,
  });
  const d = decision.safeParse(usage.result);
  let text = answers[0]!;
  if (
    d.success &&
    answers[d.data.answer] &&
    d.data.calls.every((x) => allowed.includes(x.name)) &&
    d.data.calls.filter((x) => x.name === "book_appointment").length <= 1
  ) {
    text = answers[d.data.answer]!;
    for (const call of d.data.calls) {
      if (
        call.name === "save_lead_fields" &&
        rows.at(-1)!.body.includes(call.args.interest)
      )
        await s.rows(queries.interest, c.lead_id, call.args.interest);
      else if (call.name === "update_lead_stage")
        await s.rows(queries.contacted, c.lead_id);
      else if (tools[call.name]) {
        text = (await tools[call.name]!()) || text;
        if (call.name === "book_appointment" || call.name === "request_handoff")
          break;
      }
    }
  }
  await send(s, {
    conversationId,
    key: messageId,
    guard: messageId,
    text,
    sender: "ai",
    feature: "instant_reply",
  });
}
