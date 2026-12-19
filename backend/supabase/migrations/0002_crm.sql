begin;
create table leads (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 name text not null, source text not null, stage text not null default 'NEW' check(stage in ('NEW','CONTACTED','QUALIFIED','BOOKED','CONVERTED','LOST','INACTIVE')),
assigned_to uuid, foreign key(tenant_id,assigned_to) references tenant_members(tenant_id,user_id),
fields jsonb not null default '{}', score int default 0, consent text[] not null default '{}', opted_out boolean not null default false,
last_activity timestamptz not null default now(), deleted_at timestamptz, merged_into uuid, foreign key(tenant_id,merged_into) references leads(tenant_id,id)
);
alter table leads enable row level security;
revoke all on leads from public,anon,authenticated;
create table lead_identities (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 lead_id uuid not null, foreign key(tenant_id,lead_id) references leads(tenant_id,id),kind text not null,value text not null,unique(tenant_id,kind,value)
);
alter table lead_identities enable row level security;
revoke all on lead_identities from public,anon,authenticated;
create table lead_notes (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 lead_id uuid not null, foreign key(tenant_id,lead_id) references leads(tenant_id,id),note text not null,author uuid references profiles(id)
);
alter table lead_notes enable row level security;
revoke all on lead_notes from public,anon,authenticated;
create table lead_tags (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 lead_id uuid not null, foreign key(tenant_id,lead_id) references leads(tenant_id,id),tag text not null,unique(tenant_id,lead_id,tag)
);
alter table lead_tags enable row level security;
revoke all on lead_tags from public,anon,authenticated;
create table lead_stage_history (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 lead_id uuid not null, foreign key(tenant_id,lead_id) references leads(tenant_id,id),stage text not null
);
alter table lead_stage_history enable row level security;
revoke all on lead_stage_history from public,anon,authenticated;
create table conversations (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 lead_id uuid not null, foreign key(tenant_id,lead_id) references leads(tenant_id,id),channel text not null,status text not null default 'open',paused boolean not null default false,owner_id uuid,foreign key(tenant_id,owner_id) references tenant_members(tenant_id,user_id),state jsonb not null default '{}'
);
alter table conversations enable row level security;
revoke all on conversations from public,anon,authenticated;
create table messages (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 conversation_id uuid not null,foreign key(tenant_id,conversation_id) references conversations(tenant_id,id),seq bigint generated always as identity, direction text not null,channel text not null,body text not null,sender text not null,status text not null,external_id text, dedupe text not null, unique(tenant_id,dedupe), unique(tenant_id,channel,external_id)
);
alter table messages enable row level security;
revoke all on messages from public,anon,authenticated;
create table conversation_summaries (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 conversation_id uuid not null,foreign key(tenant_id,conversation_id) references conversations(tenant_id,id),summary text not null,unique(tenant_id,conversation_id)
);
alter table conversation_summaries enable row level security;
revoke all on conversation_summaries from public,anon,authenticated;
alter table outbox add column position bigint generated always as identity;
create index ordered_outbox on outbox(tenant_id,position) where completed_at is null and failed_at is null;
create index recent_leads on leads(tenant_id,last_activity desc);
create index history on messages(tenant_id,conversation_id,seq);
create index lead_threads on conversations(tenant_id,lead_id,channel);
create function record_stage() returns trigger language plpgsql as $$
begin
if tg_op='INSERT' or new.stage is distinct from old.stage then
insert into lead_stage_history(tenant_id,lead_id,stage) values(new.tenant_id,new.id,new.stage);
insert into events(tenant_id,type,data) values(new.tenant_id,case when tg_op='INSERT' then 'lead.created' else 'lead.'||lower(new.stage) end,jsonb_build_object('leadId',new.id,'source',new.source));
end if;
return new;end $$;
create trigger lead_stage after insert or update of stage on leads for each row execute function record_stage();
commit;
