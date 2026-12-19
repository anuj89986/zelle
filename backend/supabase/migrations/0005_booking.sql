begin;
create table staff (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 user_id uuid not null,foreign key(tenant_id,user_id) references tenant_members(tenant_id,user_id),name text not null,hours jsonb not null default '{}',active boolean default true,unique(tenant_id,user_id)
);
alter table staff enable row level security;
revoke all on staff from public,anon,authenticated;
create table appointments (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 staff_id uuid not null,foreign key(tenant_id,staff_id) references staff(tenant_id,id),conversation_id uuid not null,foreign key(tenant_id,conversation_id) references conversations(tenant_id,id),starts timestamptz not null,ends timestamptz not null check(ends>starts),status text not null default 'booked',version int not null default 1,sync text default 'pending'
);
alter table appointments enable row level security;
revoke all on appointments from public,anon,authenticated;
create table slot_locks (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 staff_id uuid not null,foreign key(tenant_id,staff_id) references staff(tenant_id,id),appointment_id uuid not null,foreign key(tenant_id,appointment_id) references appointments(tenant_id,id),minute timestamptz not null,unique(tenant_id,staff_id,minute)
);
alter table slot_locks enable row level security;
revoke all on slot_locks from public,anon,authenticated;
create table calendar_accounts (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 staff_id uuid not null,foreign key(tenant_id,staff_id) references staff(tenant_id,id),secret text,state uuid,expires timestamptz,unique(tenant_id,staff_id)
);
alter table calendar_accounts enable row level security;
revoke all on calendar_accounts from public,anon,authenticated;
create table calendar_busy (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 staff_id uuid not null,foreign key(tenant_id,staff_id) references staff(tenant_id,id),starts timestamptz,ends timestamptz
);
alter table calendar_busy enable row level security;
revoke all on calendar_busy from public,anon,authenticated;

commit;
