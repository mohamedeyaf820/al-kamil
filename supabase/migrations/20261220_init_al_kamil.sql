-- Al-Kamil · Schema sécurisé Supabase (Auth + RLS + Triggers + RPC atomiques)
-- Note: Toutes les tables utilisent le préfixe public.kamil_* ou les noms dédiés
-- afin de ne pas entrer en conflit avec d'éventuelles tables existantes.

create extension if not exists pgcrypto;

-- 1. Profiles (lié à auth.users)
create table if not exists public.kamil_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  phone text not null default '',
  reminders_muted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Communities (Kamils indépendants)
create table if not exists public.kamil_communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  description text not null default 'Lecture hebdomadaire collective du dimanche au samedi.',
  code text not null unique check (char_length(code) between 4 and 12),
  created_by_user_id uuid not null references public.kamil_profiles (id),
  round_number integer not null default 1 check (round_number >= 1),
  current_week_id text not null check (current_week_id ~ '^\d{4}-\d{2}-\d{2}$'),
  reminders_enabled boolean not null default true,
  wednesday_enabled boolean not null default true,
  thursday_enabled boolean not null default true,
  friday_deadline_enabled boolean not null default true,
  reminder_hour integer not null default 9 check (reminder_hour between 0 and 23),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kamil_communities_code on public.kamil_communities (upper(code));

-- 3. Memberships & rôles (admin / guest)
create table if not exists public.kamil_members (
  community_id uuid not null references public.kamil_communities (id) on delete cascade,
  user_id uuid not null references public.kamil_profiles (id) on delete cascade,
  role text not null check (role in ('admin', 'guest')) default 'guest',
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create index if not exists idx_kamil_members_user on public.kamil_members (user_id);

-- 4. Les 30 Juz par communauté
create table if not exists public.kamil_juz_assignments (
  community_id uuid not null references public.kamil_communities (id) on delete cascade,
  juz_number integer not null check (juz_number between 1 and 30),
  user_id uuid references public.kamil_profiles (id) on delete set null,
  assigned_at timestamptz,
  completed boolean not null default false,
  completed_at timestamptz,
  completed_by_user_id uuid references public.kamil_profiles (id) on delete set null,
  note text not null default '' check (char_length(note) <= 500),
  friday_confirmed boolean,
  released_for_help boolean not null default false,
  released_by_name text,
  updated_at timestamptz not null default now(),
  primary key (community_id, juz_number)
);

create index if not exists idx_kamil_juz_user on public.kamil_juz_assignments (user_id);

-- 5. Journal des rappels & actions de sécurité
create table if not exists public.kamil_logs (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.kamil_communities (id) on delete cascade,
  week_id text not null,
  user_id uuid not null references public.kamil_profiles (id) on delete cascade,
  user_name text not null,
  juz_numbers integer[] not null default '{}',
  sent_at timestamptz not null default now(),
  channel text not null check (channel in ('whatsapp', 'clipboard', 'browser', 'manual', 'release', 'security')),
  stage text not null check (stage in ('wednesday', 'thursday', 'friday', 'saturday', 'general')),
  detail text
);

create index if not exists idx_kamil_logs_comm_week on public.kamil_logs (community_id, week_id, sent_at desc);

-- 6. Historique des clôtures du samedi
create table if not exists public.kamil_archived_rounds (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.kamil_communities (id) on delete cascade,
  round_number integer not null,
  week_id text not null,
  start_date text not null,
  end_date text not null,
  closed_at timestamptz not null default now(),
  completed_count integer not null check (completed_count between 0 and 30),
  assigned_count integer not null check (assigned_count between 0 and 30),
  participants_count integer not null default 0,
  readers_summary jsonb not null default '[]'::jsonb,
  assignments_snapshot jsonb not null default '[]'::jsonb
);

create index if not exists idx_kamil_archived_comm on public.kamil_archived_rounds (community_id, closed_at desc);

-- Helper functions (SECURITY DEFINER + search_path vide pour prévenir toute élévation)
create or replace function public.kamil_is_member(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.kamil_members m
    where m.community_id = p_community_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.kamil_is_admin(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.kamil_members m
    where m.community_id = p_community_id
      and m.user_id = (select auth.uid())
      and m.role = 'admin'
  );
$$;

create or replace function public.kamil_shares_community(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.kamil_members m1
    join public.kamil_members m2 on m1.community_id = m2.community_id
    where m1.user_id = (select auth.uid())
      and m2.user_id = p_other_user_id
  );
$$;

-- Trigger: création automatique du profil lors d'une inscription Supabase Auth
create or replace function public.kamil_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_phone text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(split_part(new.email, '@', 1)), ''),
    'Lecteur'
  );
  v_name := left(v_name, 80);
  if char_length(v_name) < 2 then
    v_name := 'Lecteur';
  end if;
  v_phone := left(coalesce(trim(new.raw_user_meta_data ->> 'phone'), ''), 40);

  insert into public.kamil_profiles (id, name, phone)
  values (new.id, v_name, v_phone)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_kamil on auth.users;
create trigger on_auth_user_created_kamil
  after insert on auth.users
  for each row execute function public.kamil_handle_new_user();

-- Trigger STRICT de sécurité sur les 30 juz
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
  -- Empêcher tout changement de clé primaire
  if new.community_id <> old.community_id or new.juz_number <> old.juz_number then
    raise exception 'Impossible de modifier l''identifiant du juz.';
  end if;

  new.updated_at := now();

  -- Les RPC atomiques internes (clôture, libération, unlock admin) passent le flag local
  if v_trusted_rpc then
    return new;
  end if;

  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;

  v_is_admin := public.kamil_is_admin(old.community_id);

  -- Empêcher de décocher / libérer / réattribuer un juz déjà validé par quelqu'un d'autre
  if old.completed = true and old.user_id is distinct from v_uid then
    if new.completed = false or new.user_id is distinct from old.user_id then
      raise exception 'Ce juz est déjà validé et verrouillé par son lecteur.';
    end if;
  end if;

  -- Si le juz est libre
  if old.user_id is null then
    if new.user_id is not null and new.user_id <> v_uid and not v_is_admin then
      raise exception 'Tu ne peux prendre un juz libre que pour toi-même.';
    end if;
    return new;
  end if;

  -- Si le juz appartient à un autre utilisateur
  if old.user_id <> v_uid and not v_is_admin then
    raise exception 'Ce juz est réservé à un autre lecteur.';
  end if;

  -- Si l'utilisateur réassigne un juz déjà pris
  if new.user_id is distinct from old.user_id and new.user_id is not null and not v_is_admin then
    raise exception 'Seul un admin peut réattribuer un juz.';
  end if;

  -- Enregistrer automatiquement qui a validé et quand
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

drop trigger if exists trg_kamil_juz_security on public.kamil_juz_assignments;
create trigger trg_kamil_juz_security
  before update on public.kamil_juz_assignments
  for each row execute function public.kamil_enforce_juz_security();

-- Helper pour générer un code d'invitation unique
create or replace function public.kamil_generate_code(p_name text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_prefix text;
  v_candidate text;
  v_try int := 0;
begin
  v_prefix := upper(regexp_replace(coalesce(p_name, ''), '[^A-Za-z0-9]', '', 'g'));
  v_prefix := left(coalesce(nullif(v_prefix, ''), 'KMIL'), 4);
  loop
    v_try := v_try + 1;
    v_candidate := v_prefix || lpad((floor(random() * 900) + 100)::int::text, 3, '0');
    exit when not exists (select 1 from public.kamil_communities c where upper(c.code) = upper(v_candidate));
    exit when v_try > 30;
  end loop;
  return v_candidate;
end;
$$;

-- Helper pour obtenir le dimanche YYYY-MM-DD d'une date
create or replace function public.kamil_current_week_id()
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(current_date - extract(dow from current_date)::int, 'YYYY-MM-DD');
$$;

-- RPC 1: Créer une communauté (le créateur devient automatiquement Admin + 30 juz libres)
create or replace function public.create_kamil_community(
  p_name text,
  p_description text default ''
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
  v_desc text := coalesce(nullif(trim(p_description), ''), 'Lecture hebdomadaire collective du dimanche au samedi.');
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if char_length(v_name) < 3 then
    raise exception 'Le nom du Kamil doit contenir au moins 3 caractères.';
  end if;

  insert into public.kamil_communities (
    name, description, code, created_by_user_id, round_number, current_week_id
  ) values (
    left(v_name, 100),
    left(v_desc, 300),
    public.kamil_generate_code(v_name),
    v_uid,
    1,
    public.kamil_current_week_id()
  )
  returning id into v_comm_id;

  insert into public.kamil_members (community_id, user_id, role)
  values (v_comm_id, v_uid, 'admin');

  insert into public.kamil_juz_assignments (community_id, juz_number)
  select v_comm_id, g from generate_series(1, 30) as g;

  return v_comm_id;
end;
$$;

-- RPC 2: Rejoindre une communauté via son code exact (en tant qu'Invité)
create or replace function public.join_kamil_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_comm_id uuid;
  v_clean text := upper(trim(coalesce(p_code, '')));
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if v_clean = '' then
    raise exception 'Code d''invitation requis.';
  end if;

  select id into v_comm_id
  from public.kamil_communities
  where upper(code) = v_clean;

  if v_comm_id is null then
    raise exception 'Aucune communauté trouvée avec ce code.';
  end if;

  insert into public.kamil_members (community_id, user_id, role)
  values (v_comm_id, v_uid, 'guest')
  on conflict (community_id, user_id) do nothing;

  return v_comm_id;
end;
$$;

-- RPC 3: Réserver un ou plusieurs juz de façon atomique (anti double-réservation)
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

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set
    user_id = v_target,
    assigned_at = now(),
    completed = false,
    completed_at = null,
    completed_by_user_id = null,
    friday_confirmed = null,
    released_for_help = false,
    released_by_name = null,
    updated_at = now()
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

-- RPC 4: Libérer un juz (propriétaire, ou admin si non validé) + option entraide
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
  select current_week_id into v_week_id from public.kamil_communities where id = p_community_id;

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
  end if;
end;
$$;

-- RPC 5: Déverrouiller la validation d'un autre lecteur (Admin uniquement + audit log)
create or replace function public.admin_undo_juz_validation(
  p_community_id uuid,
  p_juz_number integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.kamil_juz_assignments%rowtype;
  v_admin_name text;
  v_owner_name text;
  v_week_id text;
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_admin(p_community_id) then
    raise exception 'Action strictement réservée à l''admin.';
  end if;

  select * into v_row
  from public.kamil_juz_assignments
  where community_id = p_community_id and juz_number = p_juz_number
  for update;

  if not found or not v_row.completed then
    raise exception 'Ce juz n''est pas validé.';
  end if;

  select name into v_admin_name from public.kamil_profiles where id = v_uid;
  select name into v_owner_name from public.kamil_profiles where id = v_row.user_id;
  select current_week_id into v_week_id from public.kamil_communities where id = p_community_id;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set
    completed = false,
    completed_at = null,
    completed_by_user_id = null,
    updated_at = now()
  where community_id = p_community_id and juz_number = p_juz_number;

  insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
  values (
    p_community_id,
    v_week_id,
    v_uid,
    coalesce(v_admin_name, 'Admin'),
    array[p_juz_number],
    'security',
    'general',
    'déverrouillage admin (part de ' || coalesce(v_owner_name, 'lecteur') || ')'
  );
end;
$$;

-- RPC 6: Promouvoir / retirer un co-admin (le créateur reste protégé)
create or replace function public.toggle_kamil_admin_role(
  p_community_id uuid,
  p_target_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_creator uuid;
  v_current_role text;
  v_next_role text;
  v_target_name text;
  v_week_id text;
begin
  if v_uid is null or not public.kamil_is_admin(p_community_id) then
    raise exception 'Action réservée à l''admin.';
  end if;

  select created_by_user_id, current_week_id
  into v_creator, v_week_id
  from public.kamil_communities where id = p_community_id;

  if p_target_user_id = v_creator then
    raise exception 'Impossible de retirer le rôle admin du créateur.';
  end if;

  select role into v_current_role
  from public.kamil_members
  where community_id = p_community_id and user_id = p_target_user_id;

  if v_current_role is null then
    raise exception 'Ce membre ne fait pas partie de cette communauté.';
  end if;

  v_next_role := case when v_current_role = 'admin' then 'guest' else 'admin' end;

  update public.kamil_members
  set role = v_next_role
  where community_id = p_community_id and user_id = p_target_user_id;

  select name into v_target_name from public.kamil_profiles where id = p_target_user_id;

  insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
  values (
    p_community_id,
    v_week_id,
    v_uid,
    coalesce(v_target_name, 'Membre'),
    '{}',
    'security',
    'general',
    case when v_next_role = 'admin' then 'promu admin' else 'rôle retiré (invité)' end
  );

  return v_next_role;
end;
$$;

-- RPC 7: Clôturer la semaine atomiquement + démarrer le tour suivant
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
    to_char((v_comm.current_week_id::date + 6), 'YYYY-MM-DD'),
    v_completed_count,
    v_assigned_count,
    v_participants_count,
    v_summary,
    v_snapshot
  );

  v_next_week_id := to_char((v_comm.current_week_id::date + 7), 'YYYY-MM-DD');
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
    -- Rotation atomique +1 juz (30 -> 1) via table temporaire en mémoire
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

  return v_next_round;
end;
$$;

-- RLS strict sur toutes les tables
alter table public.kamil_profiles enable row level security;
alter table public.kamil_communities enable row level security;
alter table public.kamil_members enable row level security;
alter table public.kamil_juz_assignments enable row level security;
alter table public.kamil_logs enable row level security;
alter table public.kamil_archived_rounds enable row level security;

-- Policies: kamil_profiles
drop policy if exists "profiles_select_self_or_shared" on public.kamil_profiles;
create policy "profiles_select_self_or_shared" on public.kamil_profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.kamil_shares_community(id));

drop policy if exists "profiles_update_self" on public.kamil_profiles;
create policy "profiles_update_self" on public.kamil_profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Policies: kamil_communities
drop policy if exists "communities_select_member" on public.kamil_communities;
create policy "communities_select_member" on public.kamil_communities
  for select to authenticated
  using (public.kamil_is_member(id));

drop policy if exists "communities_update_admin" on public.kamil_communities;
create policy "communities_update_admin" on public.kamil_communities
  for update to authenticated
  using (public.kamil_is_admin(id))
  with check (public.kamil_is_admin(id));

-- Policies: kamil_members
drop policy if exists "members_select_same_community" on public.kamil_members;
create policy "members_select_same_community" on public.kamil_members
  for select to authenticated
  using (public.kamil_is_member(community_id));

-- Policies: kamil_juz_assignments (lecture membres, update filtré + trigger strict)
drop policy if exists "juz_select_member" on public.kamil_juz_assignments;
create policy "juz_select_member" on public.kamil_juz_assignments
  for select to authenticated
  using (public.kamil_is_member(community_id));

drop policy if exists "juz_update_owner_or_admin" on public.kamil_juz_assignments;
create policy "juz_update_owner_or_admin" on public.kamil_juz_assignments
  for update to authenticated
  using (
    public.kamil_is_member(community_id)
    and (user_id = (select auth.uid()) or user_id is null or public.kamil_is_admin(community_id))
  )
  with check (public.kamil_is_member(community_id));

-- Policies: kamil_logs
drop policy if exists "logs_select_member" on public.kamil_logs;
create policy "logs_select_member" on public.kamil_logs
  for select to authenticated
  using (public.kamil_is_member(community_id));

drop policy if exists "logs_insert_member" on public.kamil_logs;
create policy "logs_insert_member" on public.kamil_logs
  for insert to authenticated
  with check (
    public.kamil_is_member(community_id)
    and channel in ('whatsapp', 'clipboard', 'browser', 'manual')
    and (user_id = (select auth.uid()) or public.kamil_is_admin(community_id))
  );

-- Policies: kamil_archived_rounds
drop policy if exists "archived_select_member" on public.kamil_archived_rounds;
create policy "archived_select_member" on public.kamil_archived_rounds
  for select to authenticated
  using (public.kamil_is_member(community_id));

-- Realtime publication (idempotent)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'kamil_juz_assignments'
  ) then
    alter publication supabase_realtime add table public.kamil_juz_assignments;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'kamil_communities'
  ) then
    alter publication supabase_realtime add table public.kamil_communities;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'kamil_members'
  ) then
    alter publication supabase_realtime add table public.kamil_members;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'kamil_logs'
  ) then
    alter publication supabase_realtime add table public.kamil_logs;
  end if;
end $$;

-- Verrouillage explicite des droits EXECUTE (refuser anon, autoriser authenticated uniquement)
revoke execute on function public.kamil_is_member(uuid) from public, anon;
revoke execute on function public.kamil_is_admin(uuid) from public, anon;
revoke execute on function public.kamil_shares_community(uuid) from public, anon;
revoke execute on function public.kamil_generate_code(text) from public, anon;
revoke execute on function public.kamil_current_week_id() from public, anon;
revoke execute on function public.create_kamil_community(text, text) from public, anon;
revoke execute on function public.join_kamil_by_code(text) from public, anon;
revoke execute on function public.claim_kamil_juz(uuid, integer[], uuid) from public, anon;
revoke execute on function public.release_kamil_juz(uuid, integer, boolean) from public, anon;
revoke execute on function public.admin_undo_juz_validation(uuid, integer) from public, anon;
revoke execute on function public.toggle_kamil_admin_role(uuid, uuid) from public, anon;
revoke execute on function public.close_kamil_round(uuid, text) from public, anon;

grant execute on function public.kamil_is_member(uuid) to authenticated;
grant execute on function public.kamil_is_admin(uuid) to authenticated;
grant execute on function public.kamil_shares_community(uuid) to authenticated;
grant execute on function public.create_kamil_community(text, text) to authenticated;
grant execute on function public.join_kamil_by_code(text) to authenticated;
grant execute on function public.claim_kamil_juz(uuid, integer[], uuid) to authenticated;
grant execute on function public.release_kamil_juz(uuid, integer, boolean) to authenticated;
grant execute on function public.admin_undo_juz_validation(uuid, integer) to authenticated;
grant execute on function public.toggle_kamil_admin_role(uuid, uuid) to authenticated;
grant execute on function public.close_kamil_round(uuid, text) to authenticated;
