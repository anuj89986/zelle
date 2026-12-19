export const queries = {
  queue: `insert into messages(tenant_id,conversation_id,direction,channel,body,sender,status,dedupe,options)
select $1,id,'out',channel,$3,$4,'queued',$5,$6 from conversations where tenant_id=$1 and id=$2
on conflict(tenant_id,dedupe) do update set dedupe=excluded.dedupe returning *`,
  lockDelivery: `select m.options,c.channel,l.consent,c.paused,l.opted_out,c.lead_id,t.settings,c.status from messages m join conversations c on c.id=m.conversation_id join leads l on l.id=c.lead_id join tenant_settings t on t.tenant_id=m.tenant_id where m.tenant_id=$1 and m.id=$2 and m.status='queued' and l.deleted_at is null for update of c,m,l`,
  setStatus: "update messages set status=$3 where tenant_id=$1 and id=$2",
  activeCampaign:
    "select id from campaigns where tenant_id=$1 and id=$2 and status='queued'",
  activeBooking:
    "select id from appointments where tenant_id=$1 and id=$2 and version=$3 and status='booked' and starts>now()",
  latestInbound:
    "select id from messages where tenant_id=$1 and conversation_id=$2 and direction='in' order by seq desc limit 1",
  destination:
    "select value from lead_identities where tenant_id=$1 and lead_id=$2 and kind=$3 order by created_at limit 1",
  recentSession:
    "select id from messages where tenant_id=$1 and conversation_id=$2 and channel=$3 and direction='in' and created_at>now()-interval '24 hours' limit 1",
  markSent:
    "update messages set channel=$3,external_id=$4,status='sent',cost=$5 where tenant_id=$1 and id=$2",
  receipt: `update messages set status=$3 where tenant_id=$1 and channel='whatsapp' and external_id=$2 and status!='read' and (status!='delivered' or $3='read')`,
  message: "select * from messages where tenant_id=$1 and id=$2",
  summary:
    "select * from conversation_summaries where tenant_id=$1 and conversation_id=$2",
  knowledge:
    "select * from knowledge where tenant_id=$1 order by title limit $2 offset $3",
  addKnowledge:
    "insert into knowledge(tenant_id,kind,title,answer,price) values($1,$2,$3,$4,$5) returning *",
  replaceKnowledge:
    "update knowledge set kind=$3,title=$4,answer=$5,price=$6 where tenant_id=$1 and id=$2 returning *",
  deleteKnowledge:
    "delete from knowledge where tenant_id=$1 and id=$2 returning id",
  settings: "select settings from tenant_settings where tenant_id=$1",
  patchSettings:
    "update tenant_settings set settings=settings||$2::jsonb,updated_at=now() where tenant_id=$1 returning settings",
} as const;
