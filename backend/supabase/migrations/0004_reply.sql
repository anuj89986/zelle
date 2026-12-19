begin;
create table follow_ups (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 conversation_id uuid not null,foreign key(tenant_id,conversation_id) references conversations(tenant_id,id),body text not null,due timestamptz not null,status text default 'pending',guard uuid
);
alter table follow_ups enable row level security;
revoke all on follow_ups from public,anon,authenticated;

commit;
