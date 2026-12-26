-- Posts, and who follows whom.
create table if not exists posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table follows (
  follower_id uuid not null,
  followed_id uuid not null,
  primary key (follower_id, followed_id),
  foreign key (follower_id) references users (id),
  foreign key (followed_id) references users (id)
);
