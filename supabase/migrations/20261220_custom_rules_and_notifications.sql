-- Migration 2: Règles personnalisables par Khatm (durée 1 sem / 2 sem / 1 mois / 2 mois,
-- jours de rappel configurables, suggestion de libération) + notifications in-app sécurisées.

-- 1. Ajouter les colonnes de règles personnalisables sur kamil_communities
alter table public.kamil_communities
  add column if not exists duration_days integer not null default 7 check (duration_days between 3 and 180),
  add column if not exists start_day_of_week integer not null default 0 check (start_day_of_week between 0 and 6),
  add column if not exists reminder_days integer[] not null default array[3, 4],
  add column if not exists remind_all_days integer[] not null default '{}'::integer[],
  add column if not exists release_suggestion_day integer default 5 check (release_suggestion_day is null or release_suggestion_day between 0 and 6),
  add column if not exists email_reminders_enabled boolean not null default false,
  add column if not exists push_reminders_enabled boolean not null default true;

-- 2. Préférences individuelles de notification sur kamil_profiles
alter table public.kamil_profiles
  add column if not exists email_opt_in boolean not null default true,
  add column if not exists push_opt_in boolean not null default true;

-- 3. Table des notifications in-app sécurisées (suggestions de juz libérés, rappels, clôtures)
create table if not exists public.kamil_notifications (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.kamil_communities (id) on delete cascade,
  user_id uuid not null references public.kamil_profiles (id) on delete cascade,
  type text not null check (type in ('reminder', 'release_suggestion', 'juz_available', 'round_closed', 'system')),
  title text not null check (char_length(title) between 1 and 140),
  body text not null check (char_length(body) between 1 and 500),
  juz_number integer check (juz_number is null or juz_number between 1 and 30),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_kamil_notif_user_created on public.kamil_notifications (user_id, created_at desc);
create index if not exists idx_kamil_notif_comm on public.kamil_notifications (community_id);

alter table public.kamil_notifications enable row level security;

revoke all on table public.kamil_notifications from anon;

drop policy if exists "notif_select_own" on public.kamil_notifications;
create policy "notif_select_own" on public.kamil_notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "notif_update_own" on public.kamil_notifications;
create policy "notif_update_own" on public.kamil_notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "notif_delete_own" on public.kamil_notifications;
create policy "notif_delete_own" on public.kamil_notifications
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- 4. Mettre à jour Realtime pour inclure kamil_notifications
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'kamil_notifications'
  ) then
    alter publication supabase_realtime add table public.kamil_notifications;
  end if;
end $$;

-- 5. Helper: date de début du cycle selon le jour choisi (0=Dim .. 6=Sam)
create or replace function public.kamil_cycle_start_for_day(p_start_day integer)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(
    current_date - ((extract(dow from current_date)::int - p_start_day + 7) % 7),
    'YYYY-MM-DD'
  );
$$;

revoke execute on function public.kamil_cycle_start_for_day(integer) from public, anon, authenticated;

-- 6. Remplacer create_kamil_community pour accepter toutes les règles personnalisées
create or replace function public.create_kamil_community(
  p_name text,
  p_description text default '',
  p_duration_days integer default 7,
  p_start_day_of_week integer default 0,
  p_reminder_days integer[] default array[3, 4],
  p_remind_all_days integer[] default '{}'::integer[],
  p_release_suggestion_day integer default 5,
  p_reminder_hour integer default 9,
  p_email_reminders_enabled boolean default false,
  p_push_reminders_enabled boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_comm_id uuid;
  v_name text := trim(coalesce(p_name, ''));
  v_desc text := coalesce(nullif(trim(p_description), ''), 'Lecture hebdomadaire collective.');
  v_duration integer := greatest(3, least(180, coalesce(p_duration_days, 7)));
  v_start_day integer := greatest(0, least(6, coalesce(p_start_day_of_week, 0)));
  v_hour integer := greatest(0, least(23, coalesce(p_reminder_hour, 9)));
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if char_length(v_name) < 3 then
    raise exception 'Le nom du Khatm doit contenir au moins 3 caractères.';
  end if;

  insert into public.kamil_communities (
    name,
    description,
    code,
    created_by_user_id,
    round_number,
    current_week_id,
    duration_days,
    start_day_of_week,
    reminder_days,
    remind_all_days,
    release_suggestion_day,
    reminder_hour,
    reminders_enabled,
    wednesday_enabled,
    thursday_enabled,
    friday_deadline_enabled,
    email_reminders_enabled,
    push_reminders_enabled
  ) values (
    left(v_name, 100),
    left(v_desc, 300),
    public.kamil_generate_code(v_name),
    v_uid,
    1,
    public.kamil_cycle_start_for_day(v_start_day),
    v_duration,
    v_start_day,
    coalesce(p_reminder_days, '{}'::integer[]),
    coalesce(p_remind_all_days, '{}'::integer[]),
    p_release_suggestion_day,
    v_hour,
    true,
    3 = any(coalesce(p_reminder_days, '{}'::integer[])),
    4 = any(coalesce(p_reminder_days, '{}'::integer[])),
    p_release_suggestion_day is not null,
    coalesce(p_email_reminders_enabled, false),
    coalesce(p_push_reminders_enabled, true)
  )
  returning id into v_comm_id;

  insert into public.kamil_members (community_id, user_id, role)
  values (v_comm_id, v_uid, 'admin');

  insert into public.kamil_juz_assignments (community_id, juz_number)
  select v_comm_id, g from generate_series(1, 30) as g;

  return v_comm_id;
end;
$$;

revoke execute on function public.create_kamil_community(text, text, integer, integer, integer[], integer[], integer, integer, boolean, boolean) from public, anon;
grant execute on function public.create_kamil_community(text, text, integer, integer, integer[], integer[], integer, integer, boolean, boolean) to authenticated;

-- 7. Mettre à jour release_kamil_juz pour notifier automatiquement les autres membres
create or replace function public.release_kamil_juz(
  p_community_id uuid,
  p_juz_number integer,
  p_mark_for_help boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.kamil_juz_assignments%rowtype;
  v_owner_name text;
  v_comm_name text;
  v_week_id text;
  v_is_admin boolean;
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;

  select * into v_row
  from public.kamil_juz_assignments
  where community_id = p_community_id and juz_number = p_juz_number
  for update;

  if not found or v_row.user_id is null then
    raise exception 'Ce juz est déjà libre.';
  end if;

  v_is_admin := public.kamil_is_admin(p_community_id);

  if v_row.completed and v_row.user_id <> v_uid then
    raise exception 'Un juz déjà validé ne peut pas être libéré par un autre membre.';
  end if;

  if v_row.user_id <> v_uid and not v_is_admin then
    raise exception 'Tu ne peux libérer que tes propres juz.';
  end if;

  select name into v_owner_name from public.kamil_profiles where id = v_row.user_id;
  select name, current_week_id into v_comm_name, v_week_id from public.kamil_communities where id = p_community_id;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set
    user_id = null,
    assigned_at = null,
    completed = false,
    completed_at = null,
    completed_by_user_id = null,
    note = '',
    friday_confirmed = null,
    released_for_help = p_mark_for_help,
    released_by_name = case when p_mark_for_help then v_owner_name else null end,
    updated_at = now()
  where community_id = p_community_id and juz_number = p_juz_number;

  if p_mark_for_help then
    insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
    values (p_community_id, v_week_id, v_uid, coalesce(v_owner_name, 'Lecteur'), array[p_juz_number], 'release', 'friday', 'libéré pour entraide');

    -- Notifier tous les autres membres du Khatm qu'un juz est disponible !
    insert into public.kamil_notifications (community_id, user_id, type, title, body, juz_number)
    select
      p_community_id,
      m.user_id,
      'juz_available',
      'Juz ' || p_juz_number || ' disponible · ' || coalesce(v_comm_name, 'Al-Kamil'),
      coalesce(v_owner_name, 'Un lecteur') || ' a libéré le juz ' || p_juz_number || '. Tu peux le reprendre pour aider à compléter le Khatm.',
      p_juz_number
    from public.kamil_members m
    where m.community_id = p_community_id
      and m.user_id <> v_row.user_id;
  end if;
end;
$$;

-- 8. Nouvelle RPC Admin : envoyer de vraies notifications in-app aux participants
create or replace function public.send_kamil_reminder_notifications(
  p_community_id uuid,
  p_mode text default 'pending', -- 'pending' | 'all' | 'release_suggestion' | 'available_juz'
  p_custom_note text default ''
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_comm public.kamil_communities%rowtype;
  v_admin_name text;
  v_count integer := 0;
  v_free_count integer := 0;
begin
  if v_uid is null or not public.kamil_is_admin(p_community_id) then
    raise exception 'Action réservée à l''admin.';
  end if;

  if p_mode not in ('pending', 'all', 'release_suggestion', 'available_juz') then
    raise exception 'Mode de notification invalide.';
  end if;

  select * into v_comm from public.kamil_communities where id = p_community_id;
  select name into v_admin_name from public.kamil_profiles where id = v_uid;

  if p_mode = 'all' then
    insert into public.kamil_notifications (community_id, user_id, type, title, body)
    select
      p_community_id,
      m.user_id,
      'reminder',
      'Rappel · ' || v_comm.name,
      coalesce(nullif(trim(p_custom_note), ''), 'N''oubliez pas votre lecture du Khatm avant la clôture ! Pensez à cocher votre juz une fois terminé.')
    from public.kamil_members m
    join public.kamil_profiles p on p.id = m.user_id
    where m.community_id = p_community_id
      and not p.reminders_muted;
    get diagnostics v_count = row_count;

  elsif p_mode = 'pending' or p_mode = 'release_suggestion' then
    insert into public.kamil_notifications (community_id, user_id, type, title, body)
    select
      p_community_id,
      a.user_id,
      case when p_mode = 'release_suggestion' then 'release_suggestion' else 'reminder' end,
      case
        when p_mode = 'release_suggestion' then 'Peux-tu terminer avant la clôture ? · ' || v_comm.name
        else 'Rappel de lecture · ' || v_comm.name
      end,
      case
        when p_mode = 'release_suggestion' then
          'Il te reste ' || string_agg('Juz ' || a.juz_number, ', ' order by a.juz_number) ||
          '. Si tu ne peux pas finir avant la clôture, libère-le pour le proposer à d''autres lecteurs.'
        else
          'Il te reste ' || string_agg('Juz ' || a.juz_number, ', ' order by a.juz_number) ||
          ' à lire et valider avant la clôture.'
      end
    from public.kamil_juz_assignments a
    join public.kamil_profiles p on p.id = a.user_id
    where a.community_id = p_community_id
      and a.user_id is not null
      and a.completed = false
      and not p.reminders_muted
    group by a.user_id;
    get diagnostics v_count = row_count;

  elsif p_mode = 'available_juz' then
    select count(*) into v_free_count
    from public.kamil_juz_assignments
    where community_id = p_community_id and user_id is null;

    if v_free_count = 0 then
      return 0;
    end if;

    insert into public.kamil_notifications (community_id, user_id, type, title, body)
    select
      p_community_id,
      m.user_id,
      'juz_available',
      v_free_count || ' juz disponible(s) · ' || v_comm.name,
      coalesce(nullif(trim(p_custom_note), ''), 'Il reste ' || v_free_count || ' juz libre(s) pour compléter le Khatm. Ouvre le tableau pour en reprendre un si tu as terminé.')
    from public.kamil_members m
    where m.community_id = p_community_id;
    get diagnostics v_count = row_count;
  end if;

  if v_count > 0 then
    insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
    values (
      p_community_id,
      v_comm.current_week_id,
      v_uid,
      coalesce(v_admin_name, 'Admin'),
      '{}',
      'browser',
      'general',
      v_count || ' notification(s) envoyée(s) (' || p_mode || ')'
    );
  end if;

  return v_count;
end;
$$;

revoke execute on function public.send_kamil_reminder_notifications(uuid, text, text) from public, anon;
grant execute on function public.send_kamil_reminder_notifications(uuid, text, text) to authenticated;

-- 9. Mettre à jour close_kamil_round pour utiliser duration_days (1 sem / 2 sem / 1 mois / 2 mois)
create or replace function public.close_kamil_round(
  p_community_id uuid,
  p_strategy text default 'rotate'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_comm public.kamil_communities%rowtype;
  v_completed_count integer;
  v_assigned_count integer;
  v_participants_count integer;
  v_summary jsonb;
  v_snapshot jsonb;
  v_next_week_id text;
  v_next_round integer;
begin
  if v_uid is null or not public.kamil_is_admin(p_community_id) then
    raise exception 'Seul un admin peut clôturer le tour.';
  end if;
  if p_strategy not in ('reset', 'keep', 'rotate') then
    raise exception 'Stratégie invalide.';
  end if;

  select * into v_comm from public.kamil_communities where id = p_community_id for update;

  select
    count(*) filter (where completed),
    count(*) filter (where user_id is not null),
    count(distinct user_id) filter (where user_id is not null)
  into v_completed_count, v_assigned_count, v_participants_count
  from public.kamil_juz_assignments
  where community_id = p_community_id;

  select coalesce(jsonb_agg(row_obj order by row_obj->>'name'), '[]'::jsonb)
  into v_summary
  from (
    select jsonb_build_object(
      'name', p.name,
      'juzNumbers', array_agg(a.juz_number order by a.juz_number),
      'completedCount', count(*) filter (where a.completed)
    ) as row_obj
    from public.kamil_juz_assignments a
    join public.kamil_profiles p on p.id = a.user_id
    where a.community_id = p_community_id
    group by p.id, p.name
  ) s;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'juzNumber', a.juz_number,
      'userName', p.name,
      'completed', a.completed
    ) order by a.juz_number
  ), '[]'::jsonb)
  into v_snapshot
  from public.kamil_juz_assignments a
  left join public.kamil_profiles p on p.id = a.user_id
  where a.community_id = p_community_id;

  insert into public.kamil_archived_rounds (
    community_id, round_number, week_id, start_date, end_date,
    completed_count, assigned_count, participants_count,
    readers_summary, assignments_snapshot
  ) values (
    p_community_id,
    v_comm.round_number,
    v_comm.current_week_id,
    v_comm.current_week_id,
    to_char((v_comm.current_week_id::date + greatest(v_comm.duration_days - 1, 0)), 'YYYY-MM-DD'),
    v_completed_count,
    v_assigned_count,
    v_participants_count,
    v_summary,
    v_snapshot
  );

  v_next_week_id := to_char((v_comm.current_week_id::date + v_comm.duration_days), 'YYYY-MM-DD');
  v_next_round := v_comm.round_number + 1;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  if p_strategy = 'reset' then
    update public.kamil_juz_assignments
    set
      user_id = null,
      assigned_at = null,
      completed = false,
      completed_at = null,
      completed_by_user_id = null,
      note = '',
      friday_confirmed = null,
      released_for_help = false,
      released_by_name = null,
      updated_at = now()
    where community_id = p_community_id;
  elsif p_strategy = 'keep' then
    update public.kamil_juz_assignments
    set
      assigned_at = case when user_id is not null then now() else null end,
      completed = false,
      completed_at = null,
      completed_by_user_id = null,
      note = '',
      friday_confirmed = null,
      released_for_help = false,
      released_by_name = null,
      updated_at = now()
    where community_id = p_community_id;
  elsif p_strategy = 'rotate' then
    create temporary table _rot_map on commit drop as
    select
      case when juz_number = 30 then 1 else juz_number + 1 end as next_juz,
      user_id
    from public.kamil_juz_assignments
    where community_id = p_community_id and user_id is not null;

    update public.kamil_juz_assignments
    set
      user_id = null,
      assigned_at = null,
      completed = false,
      completed_at = null,
      completed_by_user_id = null,
      note = '',
      friday_confirmed = null,
      released_for_help = false,
      released_by_name = null,
      updated_at = now()
    where community_id = p_community_id;

    update public.kamil_juz_assignments a
    set
      user_id = r.user_id,
      assigned_at = now(),
      updated_at = now()
    from _rot_map r
    where a.community_id = p_community_id and a.juz_number = r.next_juz;
  end if;

  update public.kamil_communities
  set
    round_number = v_next_round,
    current_week_id = v_next_week_id,
    updated_at = now()
  where id = p_community_id;

  -- Notifier tous les membres de l'ouverture du nouveau tour
  insert into public.kamil_notifications (community_id, user_id, type, title, body)
  select
    p_community_id,
    m.user_id,
    'round_closed',
    'Tour #' || v_next_round || ' ouvert · ' || v_comm.name,
    'Le tour #' || v_comm.round_number || ' est clôturé (' || v_completed_count || '/30 juz validés). Le nouveau cycle est ouvert.'
  from public.kamil_members m
  where m.community_id = p_community_id;

  return v_next_round;
end;
$$;
