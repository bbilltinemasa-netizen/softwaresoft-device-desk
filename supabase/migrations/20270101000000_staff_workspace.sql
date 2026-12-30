create table if not exists public.staff_workspaces (
  id text primary key check (id = 'main'),
  version bigint not null check (version > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.staff_workspaces enable row level security;
revoke all on table public.staff_workspaces from public, anon, authenticated;
grant select, insert, update on table public.staff_workspaces to service_role;

create table if not exists public.staff_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz not null default now()
);
create unique index if not exists staff_one_owner on public.staff_members(role) where role = 'owner';
create table if not exists public.staff_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.staff_members(user_id) on delete cascade,
  token_hash text not null unique,
  name text not null,
  status text not null check (status in ('pending','approved','revoked')),
  approval_code text unique,
  expires_at timestamptz,
  permissions text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table public.staff_members enable row level security;
alter table public.staff_devices enable row level security;
revoke all on public.staff_members, public.staff_devices from public, anon, authenticated;
grant all on public.staff_members, public.staff_devices to service_role;

create or replace function public.claim_device_desk_owner(p_user uuid, p_hash text, p_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(731904281);
  if exists (select 1 from public.staff_members where role = 'owner') then return false; end if;
  insert into public.staff_members(user_id, username, role) values(p_user, 'main-admin', 'owner');
  insert into public.staff_devices(user_id, token_hash, name, status, permissions)
    values(p_user, p_hash, p_name, 'approved', array['jobs','invoices','promotions','business','inventory','backup']);
  return true;
end;
$$;
revoke all on function public.claim_device_desk_owner(uuid,text,text) from public, anon, authenticated;
grant execute on function public.claim_device_desk_owner(uuid,text,text) to service_role;
