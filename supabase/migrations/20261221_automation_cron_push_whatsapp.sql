-- Migration 5: Automatisation complète (pg_cron + pg_net + Web Push VAPID + suivi des runs + WhatsApp Cloud ready)

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 1. Table des abonnements Web Push par appareil
create table if not exists public.kamil_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.kamil_profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kamil_push_subscriptions_user_id
  on public.kamil_push_subscriptions (user_id);

alter table public.kamil_push_subscriptions enable row level security;

drop policy if exists "push_subs_select_own" on public.kamil_push_subscriptions;
create policy "push_subs_select_own" on public.kamil_push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "push_subs_insert_own" on public.kamil_push_subscriptions;
create policy "push_subs_insert_own" on public.kamil_push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "push_subs_update_own" on public.kamil_push_subscriptions;
create policy "push_subs_update_own" on public.kamil_push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "push_subs_delete_own" on public.kamil_push_subscriptions;
create policy "push_subs_delete_own" on public.kamil_push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- 2. Journal d'exécution automatique (anti-doublon par communauté / cycle / jour / mode)
create table if not exists public.kamil_cron_runs (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.kamil_communities(id) on delete cascade,
  week_id text not null,
  run_date text not null,
  mode text not null,
  in_app_sent integer not null default 0,
  push_sent integer not null default 0,
  whatsapp_sent integer not null default 0,
  created_at timestamptz not null default now(),
  unique (community_id, week_id, run_date, mode)
);

create index if not exists idx_kamil_cron_runs_community_created
  on public.kamil_cron_runs (community_id, created_at desc);

alter table public.kamil_cron_runs enable row level security;

drop policy if exists "cron_runs_select_member" on public.kamil_cron_runs;
create policy "cron_runs_select_member" on public.kamil_cron_runs
  for select to authenticated
  using (public.kamil_is_member(community_id));

-- 3. Coffre interne inaccessible aux clients (service_role / postgres uniquement)
create table if not exists public.kamil_automation_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.kamil_automation_secrets enable row level security;
revoke all on public.kamil_automation_secrets from public, anon, authenticated;

insert into public.kamil_automation_secrets (key, value)
values ('cron_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- 4. RPC publique (authentifiés) exposant uniquement la clé publique VAPID
create or replace function public.kamil_get_vapid_public_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select value from public.kamil_automation_secrets where key = 'vapid_public_key' limit 1;
$$;

revoke execute on function public.kamil_get_vapid_public_key() from public, anon;
grant execute on function public.kamil_get_vapid_public_key() to authenticated;

-- 5. Planification pg_cron : vérification chaque heure à la minute 0 (UTC / Dakar)
do $$
begin
  perform cron.unschedule(jobid)
  from cron.job
  where jobname = 'al-kamil-hourly-reminders';
exception when others then
  null;
end $$;

select cron.schedule(
  'al-kamil-hourly-reminders',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://mkrsdbklzglbcgxljxiz.supabase.co/functions/v1/auto-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from public.kamil_automation_secrets where key = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
