export const queries = {
  pause: `update conversations set paused=true,owner_id=coalesce($3,owner_id,(select assigned_to from leads where tenant_id=$1 and id=lead_id)) where tenant_id=$1 and id=$2 returning owner_id`,
  take: `insert into handoffs(tenant_id,conversation_id,owner_id,reason,status) values($1,$2,$3,$4,$5) on conflict(tenant_id,conversation_id) where closed_at is null do update set owner_id=excluded.owner_id,status=excluded.status returning *`,
  notify:
    "insert into notifications(tenant_id,user_id,conversation_id,body) values($1,$2,$3,$4)",
  escalationMinutes:
    "select settings->'escalationMinutes' minutes from tenant_settings where tenant_id=$1",
  optOut:
    "update leads set opted_out=true,consent=ARRAY[]::text[] where tenant_id=$1 and id=$2",
  reactivate: `update leads set stage='CONTACTED' where tenant_id=$1 and id=$2 and stage='INACTIVE' returning id`,
  escalate: `insert into notifications(tenant_id,user_id,conversation_id,body) select $1,m.user_id,h.conversation_id,'Unclaimed handoff' from handoffs h join tenant_members m on m.tenant_id=h.tenant_id where h.tenant_id=$1 and h.id=$2 and h.status='waiting' and m.role in ('manager','owner')`,
  lockCampaign:
    "select * from campaigns where tenant_id=$1 and id=$2 and status='scheduled' for update",
  audience: `select id from leads where tenant_id=$1 and deleted_at is null and not opted_out and $2=any(consent) and last_activity<=now()-make_interval(days=>$3) and not exists(select from conversations where tenant_id=$1 and lead_id=leads.id and paused)`,
  inactive:
    "update leads set stage='INACTIVE' where tenant_id=$1 and id=$2 and stage not in ('BOOKED','CONVERTED')",
  queued: "update campaigns set status='queued' where tenant_id=$1 and id=$2",
  list: "select * from handoffs where tenant_id=$1 order by created_at desc limit $2 offset $3",
  notifications:
    "select * from notifications where tenant_id=$1 and (user_id is null or user_id=$2) order by created_at desc limit $3 offset $4",
  resolve:
    "update handoffs set status='resolved',closed_at=now() where tenant_id=$1 and id=$2 and closed_at is null returning conversation_id",
  resume:
    "update conversations set paused=false,owner_id=null where tenant_id=$1 and id=$2",
  dormant:
    "select * from leads where tenant_id=$1 and deleted_at is null and last_activity<now()-make_interval(days=>$2) order by last_activity limit $3 offset $4",
  campaigns:
    "select * from campaigns where tenant_id=$1 order by due desc limit $2 offset $3",
  campaign: `select c.*, (select jsonb_object_agg(status,n) from (select status,count(*) n from messages where tenant_id=$1 and options->>'campaign'=$2::text group by status) a) delivery from campaigns c where tenant_id=$1 and id=$2::uuid`,
  create:
    "insert into campaigns(tenant_id,name,body,channel,template,due,inactive_days) values($1,$2,$3,$4,$5,$6,$7) returning *",
  cancel:
    "update campaigns set status='cancelled' where tenant_id=$1 and id=$2 returning *",
} as const;
