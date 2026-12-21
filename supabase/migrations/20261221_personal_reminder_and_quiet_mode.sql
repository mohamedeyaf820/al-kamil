-- Migration 7: Heure de rappel personnelle & Mode calme par Khatm

alter table public.kamil_profiles
  add column if not exists preferred_reminder_hour integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'kamil_profiles_preferred_reminder_hour_check'
  ) then
    alter table public.kamil_profiles
      add constraint kamil_profiles_preferred_reminder_hour_check
      check (preferred_reminder_hour is null or (preferred_reminder_hour between 0 and 23));
  end if;
end $$;

alter table public.kamil_members
  add column if not exists reminders_muted boolean not null default false;

-- Politique permettant à un membre de modifier son propre mode calme sur un Khatm
drop policy if exists "members_update_own_mute" on public.kamil_members;
create policy "members_update_own_mute" on public.kamil_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant update (reminders_muted) on public.kamil_members to authenticated;

-- Mettre à jour kamil_get_visible_profiles() pour exposer preferred_reminder_hour au propriétaire
drop function if exists public.kamil_get_visible_profiles();
create or replace function public.kamil_get_visible_profiles()
returns table (
  id uuid,
  name text,
  phone text,
  contact_email text,
  reminders_muted boolean,
  preferred_reminder_hour integer,
  email_opt_in boolean,
  push_opt_in boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.name,
    case
      when p.id = (select auth.uid()) then p.phone
      when exists (
        select 1
        from public.kamil_members ma
        join public.kamil_members mt on ma.community_id = mt.community_id
        where ma.user_id = (select auth.uid())
          and ma.role = 'admin'
          and mt.user_id = p.id
      ) then p.phone
      else ''
    end as phone,
    case
      when p.id = (select auth.uid()) then p.contact_email
      else ''
    end as contact_email,
    p.reminders_muted,
    case
      when p.id = (select auth.uid()) then p.preferred_reminder_hour
      else null
    end as preferred_reminder_hour,
    p.email_opt_in,
    p.push_opt_in,
    p.created_at
  from public.kamil_profiles p
  where p.id = (select auth.uid())
     or public.kamil_shares_community(p.id);
$$;

revoke execute on function public.kamil_get_visible_profiles() from public, anon;
grant execute on function public.kamil_get_visible_profiles() to authenticated;
