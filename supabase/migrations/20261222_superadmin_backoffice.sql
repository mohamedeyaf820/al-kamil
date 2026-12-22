-- Migration 9: Back-office Super-Admin (strictement réservé au compte Amirou Faye)
-- Ne donne AUCUN accès en modification aux règles ou téléphones privés des autres Khatms.

create table if not exists public.kamil_super_admins (
  user_id uuid primary key references public.kamil_profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.kamil_super_admins enable row level security;
revoke all on public.kamil_super_admins from public, anon, authenticated;

insert into public.kamil_super_admins (user_id)
values ('e65bf607-a116-4984-87da-b1bad5d1c0ef')
on conflict (user_id) do nothing;

create or replace function public.kamil_is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.kamil_super_admins
    where user_id = (select auth.uid())
  );
$$;

revoke execute on function public.kamil_is_super_admin() from public, anon;
grant execute on function public.kamil_is_super_admin() to authenticated;

create or replace function public.kamil_superadmin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_total_users integer;
  v_total_communities integer;
  v_total_push integer;
  v_comms jsonb;
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  select count(*) into v_total_users from public.kamil_profiles;
  select count(*) into v_total_communities from public.kamil_communities;
  select count(*) into v_total_push from public.kamil_push_subscriptions;

  select coalesce(jsonb_agg(row_to_json(t) order by t."createdAt" desc), '[]'::jsonb)
  into v_comms
  from (
    select
      c.id,
      c.name,
      c.code,
      c.round_number as "roundNumber",
      c.duration_days as "durationDays",
      c.created_at as "createdAt",
      coalesce(p.name, 'Inconnu') as "creatorName",
      (select count(*)::int from public.kamil_members m where m.community_id = c.id) as "membersCount",
      (select count(*)::int from public.kamil_juz_assignments a where a.community_id = c.id and a.completed = true) as "completedCount"
    from public.kamil_communities c
    left join public.kamil_profiles p on p.id = c.created_by_user_id
  ) t;

  return jsonb_build_object(
    'totalUsers', v_total_users,
    'totalCommunities', v_total_communities,
    'totalPushSubscriptions', v_total_push,
    'communities', v_comms
  );
end;
$$;

revoke execute on function public.kamil_superadmin_overview() from public, anon;
grant execute on function public.kamil_superadmin_overview() to authenticated;

create or replace function public.kamil_superadmin_delete_community(p_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  delete from public.kamil_communities where id = p_community_id;
end;
$$;

revoke execute on function public.kamil_superadmin_delete_community(uuid) from public, anon;
grant execute on function public.kamil_superadmin_delete_community(uuid) to authenticated;
