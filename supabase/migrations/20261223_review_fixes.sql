-- Migration 10 : correctifs de la revue complète (sécurité, logique métier, Super-Admin)

-- ============ 1. Sécurité : droits de colonnes ============

-- FAILLE CRITIQUE : la policy members_update_own_mute + un GRANT UPDATE sur toute la table
-- permettaient à un invité de s'attribuer role = 'admin'.
revoke update on public.kamil_members from anon, authenticated;
revoke update (community_id, user_id, role, joined_at, reminders_muted)
  on public.kamil_members from anon, authenticated;
grant update (reminders_muted) on public.kamil_members to authenticated;

-- Un co-admin ne doit pas pouvoir réécrire le créateur, le code ou le numéro de tour.
revoke update on public.kamil_communities from anon, authenticated;
grant update (
  name, duration_days, start_day_of_week, reminders_enabled, reminder_days,
  wednesday_enabled, thursday_enabled, remind_all_days, release_suggestion_day,
  friday_deadline_enabled, reminder_hour, email_reminders_enabled, push_reminders_enabled,
  auto_release_enabled, auto_release_hour, max_juz_per_user, updated_at
) on public.kamil_communities to authenticated;

-- Code d'invitation : la contrainte (4-12) contredisait la RPC et l'interface (3-24).
alter table public.kamil_communities drop constraint if exists kamil_communities_code_check;
alter table public.kamil_communities
  add constraint kamil_communities_code_check check (char_length(code) between 3 and 24);

-- ============ 2. Trigger des juz ============

create or replace function public.kamil_enforce_juz_security()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_admin boolean;
  v_trusted_rpc boolean := coalesce(current_setting('app.kamil_trusted_rpc', true), '') = 'true';
begin
  if new.community_id <> old.community_id or new.juz_number <> old.juz_number then
    raise exception 'Impossible de modifier l''identifiant du juz.';
  end if;

  new.updated_at := now();

  if v_trusted_rpc then
    return new;
  end if;

  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;

  v_is_admin := public.kamil_is_admin(old.community_id);

  -- Un juz libre ne se prend que par claim_kamil_juz (plafond et atomicité).
  if old.user_id is null then
    raise exception 'Ce juz est libre : prends-le d''abord.';
  end if;

  if old.completed = true and old.user_id is distinct from v_uid then
    if new.completed = false or new.user_id is distinct from old.user_id then
      raise exception 'Ce juz est déjà validé et verrouillé par son lecteur.';
    end if;
  end if;

  if old.user_id <> v_uid and not v_is_admin then
    raise exception 'Ce juz est réservé à un autre lecteur.';
  end if;

  if new.user_id is distinct from old.user_id and new.user_id is not null then
    if not v_is_admin then
      raise exception 'Seul un admin peut réattribuer un juz.';
    end if;
    if not exists (
      select 1 from public.kamil_members
      where community_id = old.community_id and user_id = new.user_id
    ) then
      raise exception 'Ce lecteur ne fait pas partie de ce Khatm.';
    end if;
  end if;

  if new.completed = true and old.completed = false then
    new.completed_at := now();
    new.completed_by_user_id := v_uid;
    new.friday_confirmed := true;
  elsif new.completed = false and old.completed = true then
    new.completed_at := null;
    new.completed_by_user_id := null;
  end if;

  return new;
end;
$$;

-- ============ 3. Prise / libération de juz ============

create or replace function public.claim_kamil_juz(
  p_community_id uuid,
  p_juz_numbers integer[],
  p_target_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target uuid := coalesce(p_target_user_id, v_uid);
  v_is_admin boolean;
  v_max integer;
  v_week_id text;
  v_duration integer;
  v_days_left integer;
  v_cnt integer;
  v_updated integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_member(p_community_id) then
    raise exception 'Tu dois rejoindre cette communauté.';
  end if;

  v_is_admin := public.kamil_is_admin(p_community_id);
  if v_target <> v_uid and not v_is_admin then
    raise exception 'Seul un admin peut attribuer des juz à un autre membre.';
  end if;
  if not exists (
    select 1 from public.kamil_members
    where community_id = p_community_id and user_id = v_target
  ) then
    raise exception 'Ce lecteur ne fait pas partie de ce Khatm.';
  end if;

  -- Verrou sur le Khatm : deux demandes simultanées ne peuvent pas dépasser le plafond.
  select max_juz_per_user, current_week_id, duration_days
  into v_max, v_week_id, v_duration
  from public.kamil_communities
  where id = p_community_id
  for update;

  if v_max is not null and not v_is_admin then
    v_days_left := ((v_week_id::date + greatest(0, coalesce(v_duration, 7) - 1)) - current_date);
    if v_days_left >= 2 then
      select count(*) into v_cnt
      from public.kamil_juz_assignments
      where community_id = p_community_id and user_id = v_target;
      if v_cnt + coalesce(array_length(p_juz_numbers, 1), 0) > v_max then
        raise exception 'Plafond atteint : maximum % juz par lecteur en début de tour (levé les 2 derniers jours).', v_max;
      end if;
    end if;
  end if;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set user_id = v_target, assigned_at = now(), completed = false, completed_at = null,
      completed_by_user_id = null, half_done = false, friday_confirmed = null,
      released_for_help = false, released_by_name = null, updated_at = now()
  where community_id = p_community_id
    and juz_number = any(p_juz_numbers)
    and user_id is null;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'Ces juz ne sont plus disponibles.';
  end if;

  return v_updated;
end;
$$;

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
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_member(p_community_id) then
    raise exception 'Tu dois rejoindre cette communauté.';
  end if;

  select * into v_row
  from public.kamil_juz_assignments
  where community_id = p_community_id and juz_number = p_juz_number
  for update;

  if not found or v_row.user_id is null then
    raise exception 'Ce juz est déjà libre.';
  end if;
  if v_row.completed and v_row.user_id <> v_uid then
    raise exception 'Un juz déjà validé ne peut pas être libéré par un autre membre.';
  end if;
  if v_row.user_id <> v_uid and not public.kamil_is_admin(p_community_id) then
    raise exception 'Tu ne peux libérer que tes propres juz.';
  end if;

  select name into v_owner_name from public.kamil_profiles where id = v_row.user_id;
  select name, current_week_id into v_comm_name, v_week_id
  from public.kamil_communities where id = p_community_id;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set user_id = null, assigned_at = null, completed = false, completed_at = null,
      completed_by_user_id = null, half_done = false, note = '', friday_confirmed = null,
      released_for_help = p_mark_for_help,
      released_by_name = case when p_mark_for_help then v_owner_name else null end,
      updated_at = now()
  where community_id = p_community_id and juz_number = p_juz_number;

  if p_mark_for_help then
    insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
    values (p_community_id, v_week_id, v_uid, coalesce(v_owner_name, 'Lecteur'), array[p_juz_number], 'release', 'friday', 'libéré pour entraide');

    insert into public.kamil_notifications (community_id, user_id, type, title, body, juz_number)
    select p_community_id, m.user_id, 'juz_available',
      left('Juz ' || p_juz_number || ' disponible · ' || coalesce(v_comm_name, 'Al-Kamil'), 140),
      coalesce(v_owner_name, 'Un lecteur') || ' a libéré le juz ' || p_juz_number || '. Tu peux le reprendre pour aider à compléter le Khatm.',
      p_juz_number
    from public.kamil_members m
    where m.community_id = p_community_id and m.user_id <> v_row.user_id;
  end if;
end;
$$;

-- Auto-libération : réservée au serveur (service_role). L'ancienne version ne libérait jamais rien.
create or replace function public.kamil_auto_release(p_community_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_comm public.kamil_communities%rowtype;
  v_close date;
  v_deadline timestamptz;
  v_row record;
  v_count integer := 0;
begin
  select * into v_comm from public.kamil_communities where id = p_community_id for update;
  if not found or not v_comm.auto_release_enabled or v_comm.release_suggestion_day is null then
    return 0;
  end if;

  v_close := v_comm.current_week_id::date + greatest(v_comm.duration_days - 1, 0);
  -- Uniquement le jour choisi, dans la DERNIÈRE semaine du cycle (cycles de 30/60 jours).
  if extract(dow from (now() at time zone 'utc'))::int <> v_comm.release_suggestion_day
     or (now() at time zone 'utc')::date >= v_close
     or (now() at time zone 'utc')::date < v_close - 6 then
    return 0;
  end if;

  v_deadline := (((now() at time zone 'utc')::date + make_interval(hours => v_comm.auto_release_hour)) at time zone 'utc');
  if now() < v_deadline then
    return 0;
  end if;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  -- Un juz repris après l'échéance n'est pas re-libéré à l'heure suivante.
  for v_row in
    select a.juz_number, a.user_id, p.name
    from public.kamil_juz_assignments a
    join public.kamil_profiles p on p.id = a.user_id
    where a.community_id = p_community_id
      and not a.completed
      and a.friday_confirmed is distinct from true
      and (a.assigned_at is null or a.assigned_at < v_deadline)
    for update of a
  loop
    update public.kamil_juz_assignments
    set user_id = null, assigned_at = null, half_done = false, note = '', friday_confirmed = null,
        released_for_help = true, released_by_name = v_row.name
    where community_id = p_community_id and juz_number = v_row.juz_number;

    insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
    values (p_community_id, v_comm.current_week_id, v_row.user_id, v_row.name, array[v_row.juz_number], 'release', 'friday', 'auto-libéré (non confirmé)');

    insert into public.kamil_notifications (community_id, user_id, type, title, body, juz_number)
    select p_community_id, m.user_id, 'juz_available',
      left('Juz ' || v_row.juz_number || ' disponible · ' || v_comm.name, 140),
      'Le juz ' || v_row.juz_number || ' a été libéré automatiquement. Tu peux le reprendre.',
      v_row.juz_number
    from public.kamil_members m
    where m.community_id = p_community_id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke execute on function public.kamil_auto_release(uuid) from public, anon, authenticated;
grant execute on function public.kamil_auto_release(uuid) to service_role;

-- ============ 4. Clôture de tour ============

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
  v_next_start date;
  v_next_round integer;
  v_kept jsonb;
begin
  if v_uid is null or not public.kamil_is_admin(p_community_id) then
    raise exception 'Seul un admin peut clôturer le tour.';
  end if;
  if p_strategy not in ('reset', 'keep', 'rotate') then
    raise exception 'Stratégie invalide.';
  end if;

  select * into v_comm from public.kamil_communities where id = p_community_id for update;

  select count(*) filter (where completed),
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
    jsonb_build_object('juzNumber', a.juz_number, 'userName', p.name, 'completed', a.completed)
    order by a.juz_number), '[]'::jsonb)
  into v_snapshot
  from public.kamil_juz_assignments a
  left join public.kamil_profiles p on p.id = a.user_id
  where a.community_id = p_community_id;

  insert into public.kamil_archived_rounds (
    community_id, round_number, week_id, start_date, end_date,
    completed_count, assigned_count, participants_count, readers_summary, assignments_snapshot
  ) values (
    p_community_id, v_comm.round_number, v_comm.current_week_id, v_comm.current_week_id,
    to_char(v_comm.current_week_id::date + greatest(v_comm.duration_days - 1, 0), 'YYYY-MM-DD'),
    v_completed_count, v_assigned_count, v_participants_count, v_summary, v_snapshot
  );

  -- Clôture tardive : avancer jusqu'à un cycle qui n'est pas déjà expiré.
  v_next_start := v_comm.current_week_id::date + v_comm.duration_days;
  while v_next_start + v_comm.duration_days - 1 < current_date loop
    v_next_start := v_next_start + v_comm.duration_days;
  end loop;
  v_next_round := v_comm.round_number + 1;

  -- Attributions reportées : uniquement pour les personnes encore membres.
  select coalesce(jsonb_agg(jsonb_build_object(
    'juz', case when p_strategy = 'rotate' then (a.juz_number % 30) + 1 else a.juz_number end,
    'uid', a.user_id)), '[]'::jsonb)
  into v_kept
  from public.kamil_juz_assignments a
  join public.kamil_members m on m.community_id = a.community_id and m.user_id = a.user_id
  where a.community_id = p_community_id and p_strategy <> 'reset';

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set user_id = null, assigned_at = null, completed = false, completed_at = null,
      completed_by_user_id = null, half_done = false, note = '', friday_confirmed = null,
      released_for_help = false, released_by_name = null, updated_at = now()
  where community_id = p_community_id;

  update public.kamil_juz_assignments a
  set user_id = (k ->> 'uid')::uuid, assigned_at = now()
  from jsonb_array_elements(v_kept) k
  where a.community_id = p_community_id and a.juz_number = (k ->> 'juz')::int;

  update public.kamil_communities
  set round_number = v_next_round,
      current_week_id = to_char(v_next_start, 'YYYY-MM-DD'),
      updated_at = now()
  where id = p_community_id;

  insert into public.kamil_notifications (community_id, user_id, type, title, body)
  select p_community_id, m.user_id, 'round_closed',
    left('Tour #' || v_next_round || ' ouvert · ' || v_comm.name, 140),
    'Le tour #' || v_comm.round_number || ' est clôturé (' || v_completed_count || '/30 juz validés). Le nouveau cycle est ouvert.'
  from public.kamil_members m
  where m.community_id = p_community_id;

  return v_next_round;
end;
$$;

-- ============ 5. Rappels manuels : respecter le mode calme du Khatm ============

create or replace function public.send_kamil_reminder_notifications(
  p_community_id uuid,
  p_mode text default 'pending',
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
  v_note text := left(trim(coalesce(p_custom_note, '')), 500);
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
    select p_community_id, m.user_id, 'reminder', left('Rappel · ' || v_comm.name, 140),
      coalesce(nullif(v_note, ''), 'N''oubliez pas votre lecture du Khatm avant la clôture ! Pensez à cocher votre juz une fois terminé.')
    from public.kamil_members m
    join public.kamil_profiles p on p.id = m.user_id
    where m.community_id = p_community_id and not p.reminders_muted and not m.reminders_muted;
    get diagnostics v_count = row_count;

  elsif p_mode in ('pending', 'release_suggestion') then
    insert into public.kamil_notifications (community_id, user_id, type, title, body)
    select p_community_id, a.user_id,
      case when p_mode = 'release_suggestion' then 'release_suggestion' else 'reminder' end,
      left(case when p_mode = 'release_suggestion'
        then 'Peux-tu terminer avant la clôture ? · ' || v_comm.name
        else 'Rappel de lecture · ' || v_comm.name end, 140),
      left('Il te reste ' || string_agg('Juz ' || a.juz_number, ', ' order by a.juz_number) ||
        case when p_mode = 'release_suggestion'
          then '. Si tu ne peux pas finir avant la clôture, libère-le pour le proposer à d''autres lecteurs.'
          else ' à lire et valider avant la clôture.' end, 500)
    from public.kamil_juz_assignments a
    join public.kamil_profiles p on p.id = a.user_id
    join public.kamil_members m on m.community_id = a.community_id and m.user_id = a.user_id
    where a.community_id = p_community_id
      and not a.completed
      and not p.reminders_muted
      and not m.reminders_muted
      and (p_mode <> 'release_suggestion' or a.friday_confirmed is distinct from true)
    group by a.user_id;
    get diagnostics v_count = row_count;

  else
    select count(*) into v_free_count
    from public.kamil_juz_assignments
    where community_id = p_community_id and user_id is null;
    if v_free_count = 0 then
      return 0;
    end if;

    insert into public.kamil_notifications (community_id, user_id, type, title, body)
    select p_community_id, m.user_id, 'juz_available',
      left(v_free_count || ' juz disponible(s) · ' || v_comm.name, 140),
      coalesce(nullif(v_note, ''), 'Il reste ' || v_free_count || ' juz libre(s) pour compléter le Khatm. Ouvre le tableau pour en reprendre un si tu as terminé.')
    from public.kamil_members m
    where m.community_id = p_community_id;
    get diagnostics v_count = row_count;
  end if;

  if v_count > 0 then
    insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
    values (p_community_id, v_comm.current_week_id, v_uid, coalesce(v_admin_name, 'Admin'), '{}', 'browser', 'general',
      v_count || ' notification(s) envoyée(s) (' || p_mode || ')');
  end if;

  return v_count;
end;
$$;

-- ============ 6. Codes de réinitialisation ============

alter table public.kamil_password_resets
  add column if not exists attempts integer not null default 0;
alter table public.kamil_password_resets
  alter column community_id drop not null;

create or replace function public.kamil_new_reset_code(
  p_target_user_id uuid,
  p_community_id uuid,
  p_created_by uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  update public.kamil_password_resets set used_at = now()
  where user_id = p_target_user_id and used_at is null;

  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 900000) + 100000)::text, 6, '0');

  insert into public.kamil_password_resets (user_id, community_id, code_hash, expires_at, created_by)
  values (p_target_user_id, p_community_id,
    encode(extensions.digest(v_code, 'sha256'), 'hex'), now() + interval '15 minutes', p_created_by);

  return v_code;
end;
$$;

revoke execute on function public.kamil_new_reset_code(uuid, uuid, uuid) from public, anon, authenticated;

-- Un admin de Khatm ne peut plus prendre le contrôle du Super-Admin ni d'un autre admin.
create or replace function public.kamil_admin_generate_reset_code(
  p_community_id uuid,
  p_target_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_creator uuid;
  v_week_id text;
  v_name text;
  v_phone text;
  v_code text;
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_admin(p_community_id) then
    raise exception 'Action réservée aux admins de ce Khatm.';
  end if;
  if not exists (
    select 1 from public.kamil_members
    where community_id = p_community_id and user_id = p_target_user_id
  ) then
    raise exception 'Ce lecteur ne fait pas partie de ce Khatm.';
  end if;

  select created_by_user_id, current_week_id into v_creator, v_week_id
  from public.kamil_communities where id = p_community_id;

  if p_target_user_id <> v_uid and (
    exists (select 1 from public.kamil_super_admins where user_id = p_target_user_id)
    or exists (
      select 1 from public.kamil_members m
      where m.user_id = p_target_user_id and m.role = 'admin'
        and (m.community_id <> p_community_id or v_uid <> v_creator)
    )
  ) then
    raise exception 'Ce compte est admin : seul le Super-Admin peut réinitialiser son mot de passe.';
  end if;

  select name, phone into v_name, v_phone from public.kamil_profiles where id = p_target_user_id;
  v_code := public.kamil_new_reset_code(p_target_user_id, p_community_id, v_uid);

  insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
  values (p_community_id, v_week_id, v_uid, coalesce(v_name, 'Membre'), '{}', 'security', 'general', 'code de réinitialisation généré');

  return jsonb_build_object('code', v_code, 'expiresAt', now() + interval '15 minutes',
    'targetName', coalesce(v_name, 'Lecteur'), 'targetPhone', coalesce(v_phone, ''));
end;
$$;

-- Vérification atomique avec 5 essais maximum (appelée par la fonction phone-reset).
create or replace function public.kamil_consume_reset_code(p_user_id uuid, p_code_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_hash text;
begin
  update public.kamil_password_resets r
  set attempts = r.attempts + 1
  where r.id = (
      select id from public.kamil_password_resets
      where user_id = p_user_id and used_at is null and expires_at > now()
      order by created_at desc limit 1
    )
    and r.used_at is null
    and r.attempts < 5
  returning r.id, r.code_hash into v_id, v_hash;

  if v_id is null or v_hash <> p_code_hash then
    return false;
  end if;

  update public.kamil_password_resets set used_at = now() where id = v_id;
  return true;
end;
$$;

revoke execute on function public.kamil_consume_reset_code(uuid, text) from public, anon, authenticated;
grant execute on function public.kamil_consume_reset_code(uuid, text) to service_role;

-- ============ 7. Super-Admin ============

create table if not exists public.kamil_superadmin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  action text not null,
  target_label text not null,
  created_at timestamptz not null default now()
);

alter table public.kamil_superadmin_audit enable row level security;
revoke all on public.kamil_superadmin_audit from public, anon, authenticated;

create or replace function public.kamil_superadmin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  return jsonb_build_object(
    'totalUsers', (select count(*) from public.kamil_profiles),
    'totalCommunities', (select count(*) from public.kamil_communities),
    'totalPushSubscriptions', (select count(*) from public.kamil_push_subscriptions),
    'lastCronAt', (select max(created_at) from public.kamil_cron_runs),
    'communities', (
      select coalesce(jsonb_agg(row_to_json(t) order by t."createdAt" desc), '[]'::jsonb)
      from (
        select c.id, c.name, c.code,
          c.round_number as "roundNumber",
          c.duration_days as "durationDays",
          c.created_at as "createdAt",
          to_char(c.current_week_id::date + greatest(c.duration_days - 1, 0), 'YYYY-MM-DD') as "endDate",
          coalesce(p.name, 'Inconnu') as "creatorName",
          (select count(*)::int from public.kamil_members m where m.community_id = c.id) as "membersCount",
          (select count(*)::int from public.kamil_juz_assignments a where a.community_id = c.id and a.completed) as "completedCount",
          (select count(*)::int from public.kamil_juz_assignments a where a.community_id = c.id and a.user_id is not null) as "assignedCount",
          greatest(
            c.updated_at,
            (select max(a.updated_at) from public.kamil_juz_assignments a where a.community_id = c.id)
          ) as "lastActivityAt"
        from public.kamil_communities c
        left join public.kamil_profiles p on p.id = c.created_by_user_id
      ) t
    ),
    'audit', (
      select coalesce(jsonb_agg(jsonb_build_object('action', x.action, 'label', x.target_label, 'at', x.created_at) order by x.created_at desc), '[]'::jsonb)
      from (select * from public.kamil_superadmin_audit order by created_at desc limit 10) x
    )
  );
end;
$$;

-- Noms et rôles uniquement : aucun numéro ni email.
create or replace function public.kamil_superadmin_members(p_community_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  return (
    select coalesce(jsonb_agg(row_to_json(t) order by t.role, t.name), '[]'::jsonb)
    from (
      select p.id as "userId", p.name, m.role,
        (select count(*)::int from public.kamil_juz_assignments a where a.community_id = m.community_id and a.user_id = m.user_id) as "assignedCount",
        (select count(*)::int from public.kamil_juz_assignments a where a.community_id = m.community_id and a.user_id = m.user_id and a.completed) as "completedCount"
      from public.kamil_members m
      join public.kamil_profiles p on p.id = m.user_id
      where m.community_id = p_community_id
    ) t
  );
end;
$$;

create or replace function public.kamil_superadmin_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  return (
    select coalesce(jsonb_agg(row_to_json(t) order by t.name), '[]'::jsonb)
    from (
      select p.id, p.name, p.created_at as "createdAt", u.last_sign_in_at as "lastSignInAt",
        (select count(*)::int from public.kamil_members m where m.user_id = p.id) as "khatmCount",
        (select count(*)::int from public.kamil_members m where m.user_id = p.id and m.role = 'admin') as "adminCount",
        exists (select 1 from public.kamil_push_subscriptions s where s.user_id = p.id) as "hasPush"
      from public.kamil_profiles p
      left join auth.users u on u.id = p.id
    ) t
  );
end;
$$;

create or replace function public.kamil_superadmin_reset_code(p_target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_code text;
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  select name into v_name from public.kamil_profiles where id = p_target_user_id;
  if v_name is null then
    raise exception 'Compte introuvable.';
  end if;

  v_code := public.kamil_new_reset_code(p_target_user_id, null, v_uid);
  insert into public.kamil_superadmin_audit (actor_id, action, target_label)
  values (v_uid, 'code de réinitialisation', v_name);

  return jsonb_build_object('code', v_code, 'targetName', v_name);
end;
$$;

create or replace function public.kamil_superadmin_delete_community(p_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  delete from public.kamil_communities where id = p_community_id returning name into v_name;
  if v_name is null then
    raise exception 'Khatm introuvable.';
  end if;

  insert into public.kamil_superadmin_audit (actor_id, action, target_label)
  values ((select auth.uid()), 'suppression du Khatm', v_name);
end;
$$;

revoke execute on function public.kamil_superadmin_members(uuid) from public, anon;
revoke execute on function public.kamil_superadmin_users() from public, anon;
revoke execute on function public.kamil_superadmin_reset_code(uuid) from public, anon;
grant execute on function public.kamil_superadmin_members(uuid) to authenticated;
grant execute on function public.kamil_superadmin_users() to authenticated;
grant execute on function public.kamil_superadmin_reset_code(uuid) to authenticated;
