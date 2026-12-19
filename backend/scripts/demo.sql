-- Only for a new disposable PostgreSQL instance, never a Supabase instance.
create role authenticated;
create role anon;
create schema auth;
create table auth.demo_only(id int);
create table auth.users(id uuid primary key);
insert into auth.users values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
create function auth.uid() returns uuid language sql as $$select null::uuid$$;
