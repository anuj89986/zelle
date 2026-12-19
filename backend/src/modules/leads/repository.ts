import type { Scope } from "../../lib/repository.js";
export async function merge(s: Scope, target: string, source: string) {
  await s.rows(
    "update conversations set paused=true where tenant_id=$1 and lead_id in ($2,$3) and exists(select from conversations where tenant_id=$1 and lead_id in ($2,$3) and paused)",
    target,
    source,
  );
  await s.rows(
    "update leads set opted_out=opted_out or b.blocked,consent=array(select unnest(consent) intersect select unnest(b.allowed)) from (select opted_out blocked,consent allowed from leads where tenant_id=$1 and id=$3)b where tenant_id=$1 and id=$2",
    target,
    source,
  );
  await s.rows(
    "delete from lead_tags where tenant_id=$1 and lead_id=$3 and tag in(select tag from lead_tags where tenant_id=$1 and lead_id=$2)",
    target,
    source,
  );
  for (const table of [
    "lead_identities",
    "lead_tags",
    "lead_notes",
    "lead_stage_history",
    "conversations",
  ])
    await s.rows(
      "update " + table + " set lead_id=$2 where tenant_id=$1 and lead_id=$3",
      target,
      source,
    );
  await s.rows(
    "update leads set merged_into=$2,deleted_at=now() where tenant_id=$1 and id=$3",
    target,
    source,
  );
  await s.track("lead.merged", { target, source });
}
export function detail(s: Scope, id: string) {
  return s.one(
    `select *,case when score>=70 then 'hot' when score>=35 then 'warm' else 'cold' end temperature,
(select jsonb_agg(jsonb_build_object('kind',kind,'value',value)) from lead_identities i where i.tenant_id=$1 and i.lead_id=l.id) identities
from leads l where tenant_id=$1 and id=$2 and deleted_at is null`,
    id,
  );
}

export const queries = {
  touch:
    "update leads set last_activity=now() where tenant_id=$1 and id=$2 and deleted_at is null returning id",
  create:
    "insert into leads(tenant_id,name,source) values($1,$2,$3) returning id",
  lockPair:
    "select id from leads where tenant_id=$1 and id in ($2,$3) and deleted_at is null order by id for update",
  search: `select l.* from leads l where tenant_id=$1 and deleted_at is null and (name ilike '%'||$2||'%' or exists(select from lead_identities where tenant_id=$1 and lead_id=l.id and value ilike '%'||$2||'%')) and ($3::text is null or stage=$3) and ($4::text is null or source=$4) and ($5::uuid is null or assigned_to=$5) and ($6::text is null or exists(select from lead_tags where tenant_id=$1 and lead_id=l.id and tag=$6)) order by last_activity desc,id limit $7 offset $8`,
  update: `update leads set name=coalesce($3,name),stage=coalesce($4,stage),assigned_to=case when $5 then $6 else assigned_to end,consent=coalesce($7::text[],consent), opted_out=coalesce($8,opted_out) where tenant_id=$1 and id=$2 and deleted_at is null returning id`,
  archive:
    "update leads set deleted_at=now() where tenant_id=$1 and id=$2 and deleted_at is null returning id",
  children: (table: "lead_tags" | "lead_notes" | "lead_stage_history") =>
    "select * from " +
    table +
    " where tenant_id=$1 and lead_id=$2 order by created_at desc limit $3 offset $4",
  removeChild: (table: "lead_tags" | "lead_notes" | "lead_stage_history") =>
    "delete from " +
    table +
    " where tenant_id=$1 and lead_id=$2 and id=$3 returning id",
  addNote:
    "insert into lead_notes(tenant_id,lead_id,note,author) values($1,$2,$3,$4) returning *",
  addTag:
    "insert into lead_tags(tenant_id,lead_id,tag) values($1,$2,$3) returning *",
} as const;
