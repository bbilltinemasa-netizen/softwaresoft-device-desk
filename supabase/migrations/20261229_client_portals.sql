create table if not exists public.client_portals (
  token_hash text primary key check (length(token_hash) = 64),
  enabled boolean not null default true,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  view_count bigint not null default 0 check (view_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.client_portals enable row level security;
revoke all on table public.client_portals from anon, authenticated;

comment on table public.client_portals is 'Private per-job client progress payloads, accessed only by the client-portal Edge Function.';

create or replace function public.sync_client_portal(p_token_hash text, p_enabled boolean, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  was_enabled boolean;
  active_count bigint;
  views bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(73610429);
  select enabled into was_enabled from public.client_portals where token_hash = p_token_hash;
  select count(*) into active_count from public.client_portals where enabled;
  if p_enabled and not coalesce(was_enabled, false) and active_count >= 10 then
    raise exception 'All 10 client view places are in use.' using errcode = 'P0001';
  end if;
  insert into public.client_portals(token_hash, enabled, payload)
    values (p_token_hash, p_enabled, p_payload)
    on conflict (token_hash) do update set enabled = excluded.enabled, payload = excluded.payload, updated_at = now()
    returning view_count into views;
  return jsonb_build_object('enabled', p_enabled, 'viewCount', views, 'activeCount', active_count + case when p_enabled and not coalesce(was_enabled, false) then 1 when not p_enabled and coalesce(was_enabled, false) then -1 else 0 end);
end;
$$;

create or replace function public.read_client_portal(p_token_hash text, p_count_view boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare portal public.client_portals;
begin
  if p_count_view then
    update public.client_portals set view_count = view_count + 1
      where token_hash = p_token_hash and enabled returning * into portal;
    if not found then
      select * into portal from public.client_portals where token_hash = p_token_hash;
    end if;
  else
    select * into portal from public.client_portals where token_hash = p_token_hash;
  end if;
  if portal.token_hash is null then return null; end if;
  if not portal.enabled then return jsonb_build_object('enabled', false, 'viewCount', portal.view_count); end if;
  return jsonb_build_object('enabled', true, 'job', portal.payload, 'viewCount', portal.view_count);
end;
$$;

revoke all on function public.sync_client_portal(text, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.read_client_portal(text, boolean) from public, anon, authenticated;
grant execute on function public.sync_client_portal(text, boolean, jsonb) to service_role;
grant execute on function public.read_client_portal(text, boolean) to service_role;
