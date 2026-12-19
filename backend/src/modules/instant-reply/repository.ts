export const queries = {
  schedule:
    "insert into follow_ups(tenant_id,conversation_id,body,due,guard) values($1,$2,$3,$4,$5) returning *",
  claim:
    "update follow_ups set status='queued' where tenant_id=$1 and id=$2 and status='pending' returning *",
  cancelPending:
    "update follow_ups set status='cancelled' where tenant_id=$1 and conversation_id=$2 and status='pending'",
  settings: "select settings from tenant_settings where tenant_id=$1",
  lockConversation:
    "select paused,state from conversations where tenant_id=$1 and id=$2 for update",
  saveState:
    "update conversations set state=state||$3::jsonb where tenant_id=$1 and id=$2",
  qualify: `update leads set score=greatest(score,$3::int),fields=fields||jsonb_build_object('answers',$4::jsonb),stage=case when stage in ('NEW','CONTACTED') and ($5 or $3>=70) then 'QUALIFIED' when stage='NEW' then 'CONTACTED' else stage end where tenant_id=$1 and id=$2`,
  list: "select * from follow_ups where tenant_id=$1 order by due limit $2 offset $3",
  cancel:
    "update follow_ups set status='cancelled' where tenant_id=$1 and id=$2 and status='pending' returning *",
} as const;
