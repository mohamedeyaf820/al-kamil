-- Migration 3: Numéro de téléphone obligatoire, email facultatif & confidentialité des numéros
-- Seuls l'utilisateur lui-même et les Admins d'un Khatm partagé voient le numéro WhatsApp.
-- L'email de contact n'est visible que par son propriétaire.

-- 1. Ajouter contact_email sur kamil_profiles
alter table public.kamil_profiles
  add column if not exists contact_email text not null default '';

-- 2. Unicité du numéro de téléphone non vide
create unique index if not exists idx_kamil_profiles_phone_unique
  on public.kamil_profiles (phone)
  where phone <> '';

-- 3. Mettre à jour le trigger de création de profil (gère phone + contact_email)
create or replace function public.kamil_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_phone text;
  v_contact_email text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(split_part(new.email, '@', 1)), ''),
    'Lecteur'
  );
  v_name := left(v_name, 80);
  if char_length(v_name) < 2 then
    v_name := 'Lecteur';
  end if;

  v_phone := left(coalesce(trim(new.raw_user_meta_data ->> 'phone'), ''), 40);

  v_contact_email := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'contact_email'), ''),
      case
        when new.email is not null and new.email not ilike '%@phone.alkamil.app' then trim(new.email)
        else ''
      end
    ),
    120
  );

  insert into public.kamil_profiles (id, name, phone, contact_email)
  values (new.id, v_name, v_phone, v_contact_email)
  on conflict (id) do update set
    phone = case when public.kamil_profiles.phone = '' then excluded.phone else public.kamil_profiles.phone end,
    contact_email = case when public.kamil_profiles.contact_email = '' then excluded.contact_email else public.kamil_profiles.contact_email end;

  return new;
end;
$$;

revoke execute on function public.kamil_handle_new_user() from public, anon, authenticated;

-- 4. Restreindre la lecture directe de kamil_profiles au propriétaire uniquement
drop policy if exists "profiles_select_self_or_shared" on public.kamil_profiles;
drop policy if exists "profiles_select_own" on public.kamil_profiles;
create policy "profiles_select_own" on public.kamil_profiles
  for select to authenticated
  using (id = (select auth.uid()));

-- 5. RPC sécurisée: renvoie les profils visibles avec masquage strict du téléphone & de l'email
create or replace function public.kamil_get_visible_profiles()
returns table (
  id uuid,
  name text,
  phone text,
  contact_email text,
  reminders_muted boolean,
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
    p.email_opt_in,
    p.push_opt_in,
    p.created_at
  from public.kamil_profiles p
  where p.id = (select auth.uid())
     or public.kamil_shares_community(p.id);
$$;

revoke execute on function public.kamil_get_visible_profiles() from public, anon;
grant execute on function public.kamil_get_visible_profiles() to authenticated;
