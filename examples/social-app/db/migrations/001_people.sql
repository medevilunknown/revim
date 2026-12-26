-- People who can sign in.
create table public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null check (length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
