import { queries } from "./repository.js";
import { z } from "zod";
import type { Scope } from "../../lib/repository.js";
import { enqueue } from "../../adapters/queue/repository.js";
import { send } from "../messaging/index.js";
import { thread } from "../conversation/index.js";
import { channel } from "../leads/index.js";
export async function takeover(
  s: Scope,
  id: string,
  reason: string,
  user?: string,
) {
  await s.require("handoff_recall");
  const c = await s.one<{ owner_id: string }>(queries.pause, id, user);
  const row = await s.one<{ id: string }>(
    queries.take,
    id,
    c.owner_id,
    reason,
    user ? "assigned" : "waiting",
  );
  await s.rows(queries.notify, c.owner_id, id, reason);
  await s.track("handoff.started", { conversationId: id });
  const minutes = z
    .number()
    .positive()
    .catch(10)
    .parse((await s.one(queries.escalationMinutes)).minutes);
  if (!user)
    await enqueue(
      s,
      "scheduled",
      "escalate",
      "escalate:" + row.id,
      { id: row.id },
      new Date(Date.now() + minutes * 60000),
    );
  return row;
}
export async function intercept(
  s: Scope,
  b: { text: string; conversationId: string; leadId: string },
) {
  if (/^(stop|unsubscribe|opt out)$/i.test(b.text.trim())) {
    await s.rows(queries.optOut, b.leadId);
    await s.track("lead.opt_out", { leadId: b.leadId });
    return true;
  }
  if (!(await s.enabled("handoff_recall"))) return false;
  const active = await s.rows(queries.reactivate, b.leadId);
  if (active.length) await s.track("lead.reactivated", { leadId: b.leadId });
  if (/\b(human|agent|complaint|manager|emergency)\b/i.test(b.text)) {
    await takeover(s, b.conversationId, "Human requested");
    return true;
  }
  return false;
}
export async function recallJob(s: Scope, kind: string, input: unknown) {
  if (!(await s.enabled("handoff_recall"))) return;
  const { id } = z.object({ id: z.uuid() }).parse(input);
  if (kind === "escalate") {
    await s.rows(queries.escalate, id);
    return;
  }
  const campaign = (
    await s.rows<{
      body: string;
      channel: string;
      template: string;
      inactive_days: number;
    }>(queries.lockCampaign, id)
  )[0];
  if (!campaign) return;
  const targets = await s.rows<{ id: string }>(
    queries.audience,
    campaign.channel,
    campaign.inactive_days,
  );
  for (const lead of targets) {
    const c = await thread(s, lead.id, campaign.channel);
    if (campaign.inactive_days > 0) await s.rows(queries.inactive, lead.id);
    await send(s, {
      conversationId: c.id,
      text: campaign.body,
      channels: [channel.parse(campaign.channel)],
      sender: "campaign",
      feature: "handoff_recall",
      key: id + "-" + lead.id,
      campaign: id,
      template: campaign.template ?? undefined,
    });
  }
  await s.rows(queries.queued, id);
  await s.track("campaign.queued", { id, count: targets.length });
}
