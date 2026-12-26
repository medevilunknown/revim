-- Only authors may change their posts.
alter table posts add column edited_at timestamptz;
alter table posts enable row level security;
create policy "authors change their own posts" on posts for update using (author_id = auth.uid());
