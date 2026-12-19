import { z } from "zod";
import { follow, schedule } from "../modules/instant-reply/index.js";
import { calendar } from "../adapters/calendar.js";
import { calendarJob, bookingTools } from "../modules/auto-book/index.js";
import { takeover, recallJob } from "../modules/handoff-recall/index.js";
import { providers } from "../adapters/providers.js";
import type { Handler } from "../adapters/queue/repository.js";
import { deliver } from "../modules/messaging/index.js";
import { reply } from "../modules/conversation/index.js";
import type { Env } from "../config/env.js";
import { aggregate } from "../modules/metrics/index.js";
export function handlers(env: Env): Handler {
  return async (s, kind, data) => {
    if (kind === "aggregate") {
      await aggregate(s);
      return;
    }
    if (kind === "campaign" || kind === "escalate")
      return recallJob(s, kind, data);
    if (kind === "send") return deliver(s, data, providers(env, s.tenantId));
    if (["sync", "busy", "remind"].includes(kind))
      return calendarJob(s, kind, data, calendar(env));
    if (kind === "follow") return follow(s, data);
    if (kind === "reply") {
      const b = z
        .object({
          conversationId: z.uuid(),
          messageId: z.uuid(),
          responses: z.array(z.string()),
          text: z.string(),
        })
        .parse(data);
      const tools: import("../modules/conversation/index.js").ToolSet = {};
      if (
        (await s.enabled("instant_reply")) &&
        /follow up|remind me/i.test(b.text)
      )
        tools.schedule_followup = async () => {
          await schedule(
            s,
            b.conversationId,
            "Would you like further assistance?",
            new Date(Date.now() + 86400000),
            b.messageId,
          );
        };
      if (await s.enabled("handoff_recall"))
        tools.request_handoff = async () => {
          await takeover(s, b.conversationId, "AI escalation");
        };
      if (await s.enabled("auto_book")) {
        Object.assign(tools, bookingTools(s, b));
      }
      return reply(s, b, providers(env, s.tenantId), tools, b.responses);
    }
    throw Error("Unknown job");
  };
}
