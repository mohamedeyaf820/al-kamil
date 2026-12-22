-- Migration 8: Code / lien d'invitation personnalisable et fixe (Admin uniquement)

create or replace function public.set_kamil_custom_code(
  p_community_id uuid,
  p_new_code text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean text := upper(regexp_replace(trim(coalesce(p_new_code, '')), '[^A-Za-z0-9-]', '', 'g'));
begin
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;
  if not public.kamil_is_admin(p_community_id) then
    raise exception 'Action réservée aux admins de ce Khatm.';
  end if;
  if char_length(v_clean) < 3 or char_length(v_clean) > 24 then
    raise exception 'Le code doit contenir entre 3 et 24 caractères (lettres, chiffres ou tirets).';
  end if;
  if exists (
    select 1 from public.kamil_communities
    where upper(code) = v_clean and id <> p_community_id
  ) then
    raise exception 'Ce code / lien est déjà utilisé par un autre Khatm.';
  end if;

  update public.kamil_communities
  set code = v_clean, updated_at = now()
  where id = p_community_id;

  return v_clean;
end;
$$;

revoke execute on function public.set_kamil_custom_code(uuid, text) from public, anon;
grant execute on function public.set_kamil_custom_code(uuid, text) to authenticated;
