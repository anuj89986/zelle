import type { Scope } from "../../lib/repository.js";
export async function thread(s: Scope, id: string, channel: string) {
  await s.one(
    "select id from leads where tenant_id=$1 and id=$2 and deleted_at is null for update",
    id,
  );
  return (
    (
      await s.rows<{ id: string }>(
        "select * from conversations where tenant_id=$1 and lead_id=$2 and channel=$3 and status!='closed' order by created_at desc limit 1",
        id,
        channel,
      )
    )[0] ??
    s.one<{ id: string }>(
      "insert into conversations(tenant_id,lead_id,channel) values($1,$2,$3) returning *",
      id,
      channel,
    )
  );
}

export const queries = {
  alreadyReplied: "select id from messages where tenant_id=$1 and dedupe=$2",
  insertIncoming: `insert into messages(tenant_id,conversation_id,direction,channel,body,sender,status,dedupe) values($1,$2,'in',$3,$4,'customer','received',$5) returning id`,
  list: "select * from conversations where tenant_id=$1 and ($2::uuid is null or lead_id=$2) order by created_at desc limit $3 offset $4",
  get: "select * from conversations where tenant_id=$1 and id=$2",
  changeStatus:
    "update conversations set status=$3 where tenant_id=$1 and id=$2 returning *",
  history:
    "select * from messages where tenant_id=$1 and conversation_id=$2 order by seq desc limit $3 offset $4",
  lockForReply: `select c.lead_id,t.settings->>'prompt' prompt from conversations c join tenant_settings t on t.tenant_id=c.tenant_id join leads l on c.lead_id=l.id where c.tenant_id=$1 and c.id=$2 and not c.paused and c.status='open' and not l.opted_out and l.deleted_at is null for update of c`,
  recent:
    "select body,sender,id from messages where tenant_id=$1 and conversation_id=$2 and status in ('received','sent','read','delivered') order by seq desc limit 20",
  knowledge:
    "select * from knowledge where tenant_id=$1 order by title limit 50",
  recordUsage:
    "insert into ai_usage(tenant_id,conversation_id,model,input_tokens,output_tokens,cost) values($1,$2,$3,$4,$5,$6)",
  summarize:
    "insert into conversation_summaries(tenant_id,conversation_id,summary) values($1,$2,$3) on conflict(tenant_id,conversation_id) do update set summary=excluded.summary",
  interest:
    "update leads set fields=fields||jsonb_build_object('interest',$3::text) where tenant_id=$1 and id=$2",
  contacted:
    "update leads set stage='CONTACTED' where tenant_id=$1 and id=$2 and stage='NEW'",
} as const;
