begin;
create table work_items (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 queue text not null,kind text not null,dedupe text not null,data jsonb not null,due timestamptz not null,lease timestamptz,done timestamptz,failed boolean default false, unique(tenant_id,dedupe)
);
alter table work_items enable row level security;
revoke all on work_items from public,anon,authenticated;
create table knowledge (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 kind text not null,title text not null,answer text not null,price numeric(12,2),unique(tenant_id,title)
);
alter table knowledge enable row level security;
revoke all on knowledge from public,anon,authenticated;
create table ai_usage (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 conversation_id uuid not null,foreign key(tenant_id,conversation_id) references conversations(tenant_id,id),model text,input_tokens int,output_tokens int,cost numeric
);
alter table ai_usage enable row level security;
revoke all on ai_usage from public,anon,authenticated;
alter table messages add column options jsonb not null default '{}',add column cost numeric default 0;
create index due_work on work_items(due) where done is null and not failed;
commit;
