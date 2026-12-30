alter table public.client_portals add column if not exists legacy_id_hash text;
create unique index if not exists client_portals_legacy_id_hash_idx
  on public.client_portals(legacy_id_hash) where legacy_id_hash is not null;

create or replace function public.bind_client_portal_alias(p_token_hash text, p_legacy_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if length(p_legacy_hash) <> 64 then return false; end if;
  update public.client_portals set legacy_id_hash = p_legacy_hash
    where token_hash = p_token_hash and (legacy_id_hash is null or legacy_id_hash = p_legacy_hash);
  return found;
end;
$$;

create or replace function public.read_legacy_client_portal(p_legacy_hash text, p_count_view boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare linked_token text;
begin
  select token_hash into linked_token from public.client_portals where legacy_id_hash = p_legacy_hash;
  if linked_token is null then return null; end if;
  return public.read_client_portal(linked_token, p_count_view);
end;
$$;

revoke all on function public.bind_client_portal_alias(text, text) from public, anon, authenticated;
revoke all on function public.read_legacy_client_portal(text, boolean) from public, anon, authenticated;
grant execute on function public.bind_client_portal_alias(text, text) to service_role;
grant execute on function public.read_legacy_client_portal(text, boolean) to service_role;
