-- Migration 6: Sécurité & fiabilité + Logique métier avancée
-- 1. Codes temporaires de réinitialisation de mot de passe (Admin, 15 min)
-- 2. Table de rate limiting anti-spam pour phone-signup
-- 3. Rotation du code d'invitation & expulsion propre de membre
-- 4. Auto-libération optionnelle (deadline configurable)
-- 5. Plafond optionnel de juz par lecteur (levé les 2 derniers jours pour entraide)
-- 6. Suivi d'avancement partiel (1er Hizb lu : half_done)

-- Colonnes sur kamil_communities
alter table public.kamil_communities
  add column if not exists auto_release_enabled boolean not null default false,
  add column if not exists auto_release_hour integer not null default 20,
  add column if not exists max_juz_per_user integer;

-- Contraintes idempotentes
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'kamil_communities_auto_release_hour_check'
  ) then
    alter table public.kamil_communities
      add constraint kamil_communities_auto_release_hour_check
      check (auto_release_hour between 0 and 23);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'kamil_communities_max_juz_per_user_check'
  ) then
    alter table public.kamil_communities
      add constraint kamil_communities_max_juz_per_user_check
      check (max_juz_per_user is null or (max_juz_per_user between 1 and 30));
  end if;
end $$;

-- Colonne half_done sur kamil_juz_assignments
alter table public.kamil_juz_assignments
  add column if not exists half_done boolean not null default false;

-- Table des codes de réinitialisation (Admin -> WhatsApp)
create table if not exists public.kamil_password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.kamil_profiles(id) on delete cascade,
  community_id uuid not null references public.kamil_communities(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references public.kamil_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_kamil_password_resets_user_exp
  on public.kamil_password_resets (user_id, expires_at desc);

alter table public.kamil_password_resets enable row level security;
revoke all on public.kamil_password_resets from public, anon, authenticated;

-- Table de rate limiting anti-spam (phone-signup)
create table if not exists public.kamil_signup_attempts (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null,
  phone text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_kamil_signup_attempts_ip_created
  on public.kamil_signup_attempts (ip_hash, created_at desc);

create index if not exists idx_kamil_signup_attempts_phone_created
  on public.kamil_signup_attempts (phone, created_at desc);

alter table public.kamil_signup_attempts enable row level security;
revoke all on public.kamil_signup_attempts from public, anon, authenticated;

-- RPC 1: Générer un code temporaire de réinitialisation (15 min, Admin uniquement)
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
  v_code text;
  v_expires timestamptz := now() + interval '15 minutes';
  v_name text;
  v_phone text;
  v_is_target_member boolean;
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_admin(p_community_id) then
    raise exception 'Action réservée aux admins de ce Khatm.';
  end if;

  select exists (
    select 1 from public.kamil_members
    where community_id = p_community_id and user_id = p_target_user_id
  ) into v_is_target_member;

  if not v_is_target_member then
    raise exception 'Ce lecteur ne fait pas partie de ce Khatm.';
  end if;

  select name, phone into v_name, v_phone
  from public.kamil_profiles
  where id = p_target_user_id;

  update public.kamil_password_resets
  set used_at = now()
  where user_id = p_target_user_id and used_at is null;

  v_code := lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');

  insert into public.kamil_password_resets (user_id, community_id, code_hash, expires_at, created_by)
  values (
    p_target_user_id,
    p_community_id,
    encode(extensions.digest(v_code, 'sha256'), 'hex'),
    v_expires,
    v_uid
  );

  return jsonb_build_object(
    'code', v_code,
    'expiresAt', v_expires,
    'targetName', coalesce(v_name, 'Lecteur'),
    'targetPhone', coalesce(v_phone, '')
  );
end;
$$;

revoke execute on function public.kamil_admin_generate_reset_code(uuid, uuid) from public, anon;
grant execute on function public.kamil_admin_generate_reset_code(uuid, uuid) to authenticated;

-- RPC 2: Régénérer le code d'invitation du Khatm (Admin uniquement)
create or replace function public.rotate_kamil_invite_code(p_community_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_new_code text;
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_admin(p_community_id) then
    raise exception 'Action réservée aux admins de ce Khatm.';
  end if;

  select name into v_name from public.kamil_communities where id = p_community_id;
  v_new_code := public.kamil_generate_code(coalesce(v_name, 'KATM'));

  update public.kamil_communities
  set code = v_new_code, updated_at = now()
  where id = p_community_id;

  return v_new_code;
end;
$$;

revoke execute on function public.rotate_kamil_invite_code(uuid) from public, anon;
grant execute on function public.rotate_kamil_invite_code(uuid) to authenticated;

-- RPC 3: Retirer un membre inactif (libère proprement ses juz non validés)
create or replace function public.remove_kamil_member(
  p_community_id uuid,
  p_target_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_creator uuid;
  v_week_id text;
  v_target_name text;
  v_released integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_admin(p_community_id) then
    raise exception 'Action réservée aux admins de ce Khatm.';
  end if;

  select created_by_user_id, current_week_id into v_creator, v_week_id
  from public.kamil_communities where id = p_community_id;

  if p_target_user_id = v_creator then
    raise exception 'Impossible de retirer l’admin créateur du Khatm.';
  end if;
  if p_target_user_id = v_uid then
    raise exception 'Tu ne peux pas te retirer toi-même.';
  end if;

  select name into v_target_name from public.kamil_profiles where id = p_target_user_id;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set
    user_id = null,
    assigned_at = null,
    completed = false,
    completed_at = null,
    completed_by_user_id = null,
    half_done = false,
    note = '',
    friday_confirmed = null,
    released_for_help = true,
    released_by_name = v_target_name,
    updated_at = now()
  where community_id = p_community_id
    and user_id = p_target_user_id
    and completed = false;

  get diagnostics v_released = row_count;

  delete from public.kamil_members
  where community_id = p_community_id and user_id = p_target_user_id;

  insert into public.kamil_logs (community_id, week_id, user_id, user_name, juz_numbers, channel, stage, detail)
  values (p_community_id, v_week_id, v_uid, coalesce(v_target_name, 'Membre'), '{}'::integer[], 'security', 'general', 'membre retiré (' || v_released || ' juz libérés)');

  return v_released;
end;
$$;

revoke execute on function public.remove_kamil_member(uuid, uuid) from public, anon;
grant execute on function public.remove_kamil_member(uuid, uuid) to authenticated;

-- RPC 4: Mise à jour de claim_kamil_juz pour respecter max_juz_per_user (levé les 2 derniers jours)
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
  v_current_count integer;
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

  select max_juz_per_user, current_week_id, duration_days
  into v_max, v_week_id, v_duration
  from public.kamil_communities
  where id = p_community_id;

  if v_max is not null and not v_is_admin then
    v_days_left := ((v_week_id::date + greatest(0, coalesce(v_duration, 7) - 1)) - current_date);
    -- Plafond levé les 2 derniers jours pour l'entraide
    if v_days_left >= 2 then
      select count(*) into v_current_count
      from public.kamil_juz_assignments
      where community_id = p_community_id and user_id = v_target;

      if v_current_count + coalesce(array_length(p_juz_numbers, 1), 0) > v_max then
        raise exception 'Plafond atteint : maximum % juz par lecteur en début de tour (levé les 2 derniers jours).', v_max;
      end if;
    end if;
  end if;

  perform set_config('app.kamil_trusted_rpc', 'true', true);

  update public.kamil_juz_assignments
  set
    user_id = v_target,
    assigned_at = now(),
    completed = false,
    completed_at = null,
    completed_by_user_id = null,
    half_done = false,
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
