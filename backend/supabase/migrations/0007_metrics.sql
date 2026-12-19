begin;
create table baselines (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 fee numeric not null check(fee>=0),minutes numeric not null default 0,baseline jsonb not null,unique(tenant_id)
);
alter table baselines enable row level security;
revoke all on baselines from public,anon,authenticated;
create table daily_metrics (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 day date not null,report jsonb not null,unique(tenant_id,day)
);
alter table daily_metrics enable row level security;
revoke all on daily_metrics from public,anon,authenticated;
create table weekly_reports (
 id uuid default gen_random_uuid() primary key, tenant_id uuid not null references tenants(id), created_at timestamptz not null default now(), unique(tenant_id,id),
 week date not null,report jsonb not null,unique(tenant_id,week)
);
alter table weekly_reports enable row level security;
revoke all on weekly_reports from public,anon,authenticated;

create unique index revenue_reference on events(tenant_id,(data->>'reference')) where type='deal.won';
commit;
