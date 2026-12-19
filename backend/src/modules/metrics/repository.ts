import type { Database } from "../../adapters/db/postgres.js";
export function eventRepository(db: Database) {
  return async (tenantId: string, type: string, data: object) => {
    await db.query(
      "insert into events(tenant_id,type,data) values($1,$2,$3::jsonb)",
      [tenantId, type, JSON.stringify(data)],
    );
  };
}

export const queries = {
  baseline: "select * from baselines where tenant_id=$1",
  eventTotals: `select type,count(*)::int n,coalesce(sum((data->>'cost')::float),0) cost,coalesce(sum((data->>'amount')::float),0) revenue from events where tenant_id=$1 and occurred_at>=$2 and occurred_at<$3 group by type`,
  chats: `with chats as (
select data->>'conversationId' id,min(occurred_at) filter(where type='message.received') first_in,
min(occurred_at) filter(where type='message.sent') first_out,
count(*) filter(where data->>'sender'='staff') staff,count(*) filter(where data->>'sender'='ai') ai
from events where tenant_id=$1 and occurred_at>=$2 and occurred_at<$3 and type in ('message.received','message.sent') group by 1)
select count(*) filter(where staff=0 and ai>0)::int automated,avg(extract(epoch from first_out-first_in)) filter(where first_out>=first_in)::float seconds,coalesce(sum(ai),0)::int ai from chats`,
  distinctLeads: `select count(distinct data->>'leadId') filter(where type='lead.qualified')::int qualified,count(distinct data->>'leadId') filter(where type='lead.converted')::int converted,count(distinct data->>'leadId') filter(where type='after_hours')::int after,count(distinct data->>'leadId') filter(where type='lead.reactivated')::int reactivated from events where tenant_id=$1 and occurred_at>=$2 and occurred_at<$3`,
  scheduleRollup: `insert into work_items(tenant_id,queue,kind,dedupe,data,due) select id,'metrics','aggregate',$1,'{}',now() from tenants on conflict do nothing`,
  saveDay:
    "insert into daily_metrics(tenant_id,day,report) values($1,$2,$3) on conflict(tenant_id,day) do update set report=excluded.report",
  findWeek: "select id from weekly_reports where tenant_id=$1 and week=$2",
  saveWeek:
    "insert into weekly_reports(tenant_id,week,report) values($1,$2,$3) on conflict do nothing",
  saveBaseline:
    "insert into baselines(tenant_id,fee,minutes,baseline) values($1,$2,$3,$4) on conflict(tenant_id) do update set fee=excluded.fee,minutes=excluded.minutes,baseline=excluded.baseline returning *",
  convert:
    "update leads set stage='CONVERTED' where tenant_id=$1 and id=$2 and deleted_at is null returning id",
  daily:
    "select * from daily_metrics where tenant_id=$1 order by day desc limit $2 offset $3",
  weekly:
    "select * from weekly_reports where tenant_id=$1 order by week desc limit $2 offset $3",
} as const;
