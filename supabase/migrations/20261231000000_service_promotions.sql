create table if not exists public.service_promotions (
  id uuid primary key,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.service_promotions enable row level security;
revoke all on table public.service_promotions from anon, authenticated;
grant all on table public.service_promotions to service_role;
