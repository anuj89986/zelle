begin;
create table handoffs (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 conversation_id uuid not null,foreign key(tenant_id,conversation_id) references conversations(tenant_id,id),owner_id uuid,foreign key(tenant_id,owner_id) references tenant_members(tenant_id,user_id),reason text,status text default 'waiting',closed_at timestamptz
);
alter table handoffs enable row level security;
revoke all on handoffs from public,anon,authenticated;
create table notifications (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 user_id uuid,foreign key(tenant_id,user_id) references tenant_members(tenant_id,user_id),conversation_id uuid not null,foreign key(tenant_id,conversation_id) references conversations(tenant_id,id),body text
);
alter table notifications enable row level security;
revoke all on notifications from public,anon,authenticated;
create table campaigns (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 name text not null,body text not null,channel text not null,template text,due timestamptz not null,inactive_days int,status text default 'scheduled'
);
alter table campaigns enable row level security;
revoke all on campaigns from public,anon,authenticated;
create unique index one_takeover on handoffs(tenant_id,conversation_id) where closed_at is null;
commit;
