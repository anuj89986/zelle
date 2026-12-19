import { queries } from "./repository.js";
import type { Scope } from "../../lib/repository.js";

import type { Database } from "../../adapters/db/postgres.js";
export function percent(n: number, d: number) {
  return d ? Math.round((n / d) * 10000) / 100 : null;
}
export async function report(s: Scope, from: Date, to: Date) {
  const baseline = (await s.rows(queries.baseline))[0];
  const fee = Number(baseline?.fee ?? 0);
  const totals = await s.rows<{
    type: string;
    n: number;
    cost: number;
    revenue: number;
  }>(queries.eventTotals, from, to);
  const n = (type: string) => totals.find((x) => x.type === type)?.n ?? 0;
  const revenue = totals.find((x) => x.type === "deal.won")?.revenue ?? 0;
  const messages = await s.one<{
    automated: number;
    seconds: number;
    ai: number;
  }>(queries.chats, from, to);
  const distinct = await s.one<{
    qualified: number;
    converted: number;
    after: number;
    reactivated: number;
  }>(queries.distinctLeads, from, to);
  const attendance = n("appointment.showed") + n("appointment.no_show");
  return {
    from,
    to,
    baseline: baseline?.baseline ?? {},
    measured: {
      totalLeads: n("lead.created"),
      qualifiedLeads: distinct.qualified,
      conversionRate: percent(distinct.converted, n("lead.created")),
      averageFirstResponseSeconds: messages.seconds,
      automatedConversations: messages.automated,
      afterHoursLeads: distinct.after,
      bookings: n("appointment.booked"),
      cancellations: n("appointment.cancelled"),
      showRate: percent(n("appointment.showed"), attendance),
      noShowRate: percent(n("appointment.no_show"), attendance),
      reactivatedLeads: distinct.reactivated,
      handoffs: n("handoff.started"),
      incoming: n("message.received"),
      outgoing: n("message.sent"),
      attributedRevenue: revenue,
      fee,
      roiPercent: percent(revenue - fee, fee),
    },
    estimated: {
      staffHoursSaved: (messages.ai * Number(baseline?.minutes ?? 0)) / 60,
      operatingCost: totals.reduce((a, b) => a + b.cost, 0),
    },
  };
}
export async function tick(db: Database) {
  const bucket = Math.floor(Date.now() / 300000);
  await db.query(queries.scheduleRollup, ["metrics:" + bucket]);
}
export async function aggregate(s: Scope) {
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  for (const start of [day, new Date(+day - 86400000)]) {
    const value = await report(s, start, new Date(+start + 86400000));
    await s.rows(
      queries.saveDay,
      start.toISOString().slice(0, 10),
      JSON.stringify(value),
    );
  }
  const end = new Date(+day - ((day.getUTCDay() + 6) % 7) * 86400000);
  const start = new Date(+end - 7 * 86400000);
  const week = start.toISOString().slice(0, 10);
  if (!(await s.rows(queries.findWeek, week)).length)
    await s.rows(
      queries.saveWeek,
      week,
      JSON.stringify(await report(s, start, end)),
    );
}
