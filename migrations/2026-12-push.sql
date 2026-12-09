-- FairShare: phone notifications. Run once in the Supabase SQL Editor. Safe to re-run.
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on push_subscriptions(user_id);
alter table push_subscriptions enable row level security;

-- Each person can only see and manage their own phones. The server reads
-- everyone's with the service role key to send notifications.
drop policy if exists push_select on push_subscriptions;
create policy push_select on push_subscriptions for select using (user_id = auth.uid());
drop policy if exists push_insert on push_subscriptions;
create policy push_insert on push_subscriptions for insert with check (user_id = auth.uid());
drop policy if exists push_update on push_subscriptions;
create policy push_update on push_subscriptions for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists push_delete on push_subscriptions;
create policy push_delete on push_subscriptions for delete using (user_id = auth.uid());

revoke all on push_subscriptions from anon;
grant select, insert, update, delete on push_subscriptions to authenticated;

notify pgrst, 'reload schema';
