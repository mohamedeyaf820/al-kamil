-- Migration 11 : la réinitialisation de mot de passe passe uniquement par le Super-Admin,
-- à la demande de l'utilisateur.

-- Les admins de Khatm ne peuvent plus générer de code (prise de contrôle d'un compte).
drop function if exists public.kamil_admin_generate_reset_code(uuid, uuid);
update public.kamil_password_resets set used_at = now()
where used_at is null and community_id is not null;

create table if not exists public.kamil_reset_requests (
  user_id uuid primary key references public.kamil_profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.kamil_reset_requests enable row level security;
revoke all on public.kamil_reset_requests from public, anon, authenticated;
grant select, insert, update, delete on public.kamil_reset_requests to service_role;

-- Code valable 30 min : il est envoyé par WhatsApp, la personne ne le lit pas forcément tout de suite.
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
    encode(extensions.digest(v_code, 'sha256'), 'hex'), now() + interval '30 minutes', p_created_by);

  return v_code;
end;
$$;
revoke execute on function public.kamil_new_reset_code(uuid, uuid, uuid) from public, anon, authenticated;

-- Le numéro n'est exposé que pour les personnes qui ont demandé un code.
create or replace function public.kamil_superadmin_reset_requests()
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
    select coalesce(jsonb_agg(row_to_json(t) order by t."createdAt" desc), '[]'::jsonb)
    from (
      select p.id as "userId", p.name, p.phone, r.created_at as "createdAt"
      from public.kamil_reset_requests r
      join public.kamil_profiles p on p.id = r.user_id
      where r.created_at > now() - interval '7 days'
    ) t
  );
end;
$$;
revoke execute on function public.kamil_superadmin_reset_requests() from public, anon;
grant execute on function public.kamil_superadmin_reset_requests() to authenticated;

create or replace function public.kamil_superadmin_reset_code(p_target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_phone text;
  v_code text;
begin
  if not public.kamil_is_super_admin() then
    raise exception 'Accès réservé au Super-Admin.';
  end if;

  select name, phone into v_name, v_phone from public.kamil_profiles where id = p_target_user_id;
  if v_name is null then
    raise exception 'Compte introuvable.';
  end if;

  v_code := public.kamil_new_reset_code(p_target_user_id, null, v_uid);
  delete from public.kamil_reset_requests where user_id = p_target_user_id;
  insert into public.kamil_superadmin_audit (actor_id, action, target_label)
  values (v_uid, 'code de réinitialisation', v_name);

  return jsonb_build_object('code', v_code, 'targetName', v_name, 'targetPhone', coalesce(v_phone, ''));
end;
$$;

-- Vue d'ensemble : ajoute le créateur (nom + numéro) pour pouvoir le contacter.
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
    'isPrimary', (select user_id from public.kamil_super_admins order by created_at, user_id limit 1) = (select auth.uid()),
    'communities', (
      select coalesce(jsonb_agg(row_to_json(t) order by t."createdAt" desc), '[]'::jsonb)
      from (
        select c.id, c.name, c.code,
          c.round_number as "roundNumber",
          c.duration_days as "durationDays",
          c.created_at as "createdAt",
          to_char(c.current_week_id::date + greatest(c.duration_days - 1, 0), 'YYYY-MM-DD') as "endDate",
          coalesce(p.name, 'Inconnu') as "creatorName",
          coalesce(p.phone, '') as "creatorPhone",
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
        exists (select 1 from public.kamil_push_subscriptions s where s.user_id = p.id) as "hasPush",
        exists (select 1 from public.kamil_super_admins x where x.user_id = p.id) as "isSuperAdmin"
      from public.kamil_profiles p
      left join auth.users u on u.id = p.id
    ) t
  );
end;
$$;

-- Super-Admin de secours : seul le Super-Admin principal (le plus ancien) peut le nommer ou le retirer,
-- et il ne peut pas se retirer lui-même (il reste donc toujours au moins un Super-Admin).
create or replace function public.kamil_superadmin_set_backup(p_target_user_id uuid, p_grant boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_primary uuid;
  v_name text;
begin
  select user_id into v_primary from public.kamil_super_admins order by created_at, user_id limit 1;
  if v_uid is null or v_uid is distinct from v_primary then
    raise exception 'Seul le Super-Admin principal peut gérer les Super-Admins de secours.';
  end if;
  if p_target_user_id = v_primary then
    raise exception 'Le Super-Admin principal ne peut pas être retiré.';
  end if;
  select name into v_name from public.kamil_profiles where id = p_target_user_id;
  if v_name is null then
    raise exception 'Compte introuvable.';
  end if;

  if p_grant then
    insert into public.kamil_super_admins (user_id) values (p_target_user_id)
    on conflict (user_id) do nothing;
  else
    delete from public.kamil_super_admins where user_id = p_target_user_id;
  end if;

  insert into public.kamil_superadmin_audit (actor_id, action, target_label)
  values (v_uid, case when p_grant then 'Super-Admin de secours nommé' else 'Super-Admin de secours retiré' end, v_name);
end;
$$;
revoke execute on function public.kamil_superadmin_set_backup(uuid, boolean) from public, anon;
grant execute on function public.kamil_superadmin_set_backup(uuid, boolean) to authenticated;
