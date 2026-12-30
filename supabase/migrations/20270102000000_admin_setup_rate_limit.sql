create table if not exists public.admin_setup_limits (
  bucket text primary key,
  hits integer not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_setup_limits enable row level security;
revoke all on public.admin_setup_limits from public, anon, authenticated;
grant all on public.admin_setup_limits to service_role;

create or replace function public.allow_admin_setup(p_client text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  minute_bucket text := floor(extract(epoch from now()) / 60)::bigint::text;
  global_hits integer;
  client_hits integer;
begin
  delete from public.admin_setup_limits where updated_at < now() - interval '1 day';
  insert into public.admin_setup_limits(bucket,hits)
    values ('global:' || minute_bucket,1)
    on conflict (bucket) do update set hits=public.admin_setup_limits.hits+1, updated_at=now()
    returning hits into global_hits;
  if global_hits > 60 then return false; end if;
  insert into public.admin_setup_limits(bucket,hits)
    values ('client:' || p_client || ':' || minute_bucket,1)
    on conflict (bucket) do update set hits=public.admin_setup_limits.hits+1, updated_at=now()
    returning hits into client_hits;
  return client_hits <= 8;
end;
$$;
revoke all on function public.allow_admin_setup(text) from public, anon, authenticated;
grant execute on function public.allow_admin_setup(text) to service_role;
