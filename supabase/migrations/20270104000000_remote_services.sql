-- Private tables accessed only through authenticated Edge Functions.
create table if not exists public.remote_service_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  label text not null check (char_length(label) between 1 and 100),
  enabled boolean not null default true,
  views bigint not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.remote_service_requests (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.remote_service_links(id),
  brand text not null check (char_length(brand) between 1 and 80),
  model text not null check (char_length(model) between 1 and 120),
  details text not null check (char_length(details) between 1 and 1200),
  status text not null default 'Awaiting review' check (status in ('Awaiting review','Approved','Declined','Completed')),
  response text not null default '' check (char_length(response) <= 1200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.remote_service_links enable row level security;
alter table public.remote_service_requests enable row level security;
revoke all on public.remote_service_links, public.remote_service_requests from anon, authenticated;
grant all on public.remote_service_links, public.remote_service_requests to service_role;
create index if not exists remote_service_requests_link_idx on public.remote_service_requests(link_id, created_at desc);
