begin;
create table profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table tenants (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 120),
 created_at timestamptz not null default now()
);
create table tenant_members (
 tenant_id uuid references tenants(id), user_id uuid references profiles(id),
 role text not null check(role in ('owner','manager','staff')),
 created_at timestamptz not null default now(), primary key(tenant_id,user_id)
);
create index memberships_by_user on tenant_members(user_id);
create table tenant_settings (
 tenant_id uuid primary key references tenants(id), settings jsonb not null default '{}',
 updated_at timestamptz not null default now()
);
create table tenant_features (
 tenant_id uuid references tenants(id), feature text check(feature in ('instant_reply','auto_book','handoff_recall')),
 enabled boolean not null default false, updated_at timestamptz not null default now(), primary key(tenant_id,feature)
);
create table tenant_channels (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id),
 provider text not null check(provider in ('meta','web')), external_id text not null,
 created_at timestamptz not null default now(), unique(provider,external_id), unique(tenant_id,id)
);
create table raw_events (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null, channel_id uuid not null,
 external_id text not null, payload jsonb not null, received_at timestamptz not null default now(), processed_at timestamptz,
 foreign key(tenant_id,channel_id) references tenant_channels(tenant_id,id),
 unique(tenant_id,channel_id,external_id), unique(tenant_id,id)
);
create table outbox (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null, raw_event_id uuid not null unique,
 created_at timestamptz not null default now(), available_at timestamptz not null default now(),
 attempts int not null default 0, completed_at timestamptz, failed_at timestamptz,
 foreign key(tenant_id,raw_event_id) references raw_events(tenant_id,id)
);
create index outbox_due on outbox(available_at) where completed_at is null and failed_at is null;
create index outbox_by_tenant on outbox(tenant_id);
create table events (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id),
 type text not null, data jsonb not null, occurred_at timestamptz not null default now()
);
create index events_by_tenant on events(tenant_id,occurred_at);
create function prevent_event_change() returns trigger language plpgsql as $$
begin raise exception 'Events are append-only'; end $$;
create trigger immutable_events before update or delete or truncate on events
 for each statement execute function prevent_event_change();

-- Browser roles have read-only access to a subset. Backend uses a private DB connection.
do $$
declare tbl text;
begin
 foreach tbl in array array['profiles','tenants','tenant_members','tenant_settings','tenant_features','tenant_channels','raw_events','events','outbox']
 loop
 execute format('alter table %I enable row level security',tbl);
 execute format('revoke all on %I from public, anon, authenticated',tbl);
 end loop;
end $$;
grant select on profiles,tenants,tenant_members,tenant_settings,tenant_features to authenticated;
create policy self on profiles for select to authenticated using(id=auth.uid());
create policy own_memberships on tenant_members for select to authenticated using(user_id=auth.uid());
create policy member_read on tenants for select to authenticated using(id in (select tenant_id from tenant_members where user_id=auth.uid()));
create policy member_read on tenant_settings for select to authenticated using(tenant_id in (select tenant_id from tenant_members where user_id=auth.uid()));
create policy member_read on tenant_features for select to authenticated using(tenant_id in (select tenant_id from tenant_members where user_id=auth.uid()));
commit;
