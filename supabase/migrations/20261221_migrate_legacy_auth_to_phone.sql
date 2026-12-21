-- Migration 4: Migrer les anciens comptes email vers la connexion par numéro WhatsApp
-- et synchroniser automatiquement auth.users / auth.identities lors d'un changement de numéro.

-- 1. Conserver l'ancien email réel dans kamil_profiles.contact_email s'il n'est pas encore renseigné
update public.kamil_profiles p
set contact_email = left(trim(u.email), 120)
from auth.users u
where u.id = p.id
  and p.contact_email = ''
  and u.email is not null
  and u.email not ilike '%@phone.alkamil.app';

-- 2. Migrer auth.users vers l'email interne p<digits>@phone.alkamil.app pour les anciens comptes ayant un téléphone valide
update auth.users u
set
  email = 'p' || regexp_replace(p.phone, '[^0-9]', '', 'g') || '@phone.alkamil.app',
  email_confirmed_at = coalesce(u.email_confirmed_at, now()),
  raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
    'phone', p.phone,
    'contact_email', case when u.email not ilike '%@phone.alkamil.app' then u.email else p.contact_email end
  ),
  updated_at = now()
from public.kamil_profiles p
where p.id = u.id
  and p.phone <> ''
  and length(regexp_replace(p.phone, '[^0-9]', '', 'g')) between 8 and 15
  and (u.email is null or u.email not ilike '%@phone.alkamil.app');

-- 3. Synchroniser auth.identities (provider = 'email') avec le nouvel email interne
update auth.identities i
set
  identity_data = jsonb_set(coalesce(i.identity_data, '{}'::jsonb), '{email}', to_jsonb(u.email)),
  updated_at = now()
from auth.users u
where i.user_id = u.id
  and i.provider = 'email'
  and u.email ilike '%@phone.alkamil.app'
  and coalesce(i.identity_data ->> 'email', '') <> u.email;

-- 4. Trigger: synchroniser auth.users & auth.identities quand un utilisateur modifie son numéro WhatsApp
create or replace function public.kamil_sync_auth_email_on_phone_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_digits text;
  v_auth_email text;
begin
  if new.phone is distinct from old.phone and new.phone <> '' then
    v_digits := regexp_replace(new.phone, '[^0-9]', '', 'g');
    if length(v_digits) between 8 and 15 then
      v_auth_email := 'p' || v_digits || '@phone.alkamil.app';

      update auth.users
      set
        email = v_auth_email,
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('phone', new.phone),
        updated_at = now()
      where id = new.id
        and coalesce(email, '') <> v_auth_email;

      update auth.identities
      set
        identity_data = jsonb_set(coalesce(identity_data, '{}'::jsonb), '{email}', to_jsonb(v_auth_email)),
        updated_at = now()
      where user_id = new.id
        and provider = 'email'
        and coalesce(identity_data ->> 'email', '') <> v_auth_email;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.kamil_sync_auth_email_on_phone_change() from public, anon, authenticated;

drop trigger if exists trg_kamil_sync_auth_email_on_phone_change on public.kamil_profiles;
create trigger trg_kamil_sync_auth_email_on_phone_change
  after update of phone on public.kamil_profiles
  for each row
  execute function public.kamil_sync_auth_email_on_phone_change();
