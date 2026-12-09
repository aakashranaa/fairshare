-- FairShare trip upgrade — run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run more than once (everything is "if not exists" / "or replace"). Adds nothing that
-- changes existing rows. The app works without it, but then:
--   • invite links won't work (needs group_invites + the two functions), and
--   • NPR/USD amounts are converted to ₹ but the original amount is only kept in the notes.

-- 1. Original currency on each expense (balances always stay in INR)
alter table expenses add column if not exists currency text default 'INR';
alter table expenses add column if not exists original_amount numeric;
alter table expenses add column if not exists fx_rate numeric;          -- units of `currency` per 1 INR
alter table expenses add column if not exists settle_method text;       -- cash | upi | bank

-- 2. Invite links: any member can create one; joining needs a valid token
create table if not exists group_invites (
  token uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz default now(),
  expires_at timestamptz default (now() + interval '30 days')
);
alter table group_invites enable row level security;
drop policy if exists inv_select on group_invites;
create policy inv_select on group_invites for select using (is_group_member(group_id));
drop policy if exists inv_insert on group_invites;
create policy inv_insert on group_invites for insert with check (is_group_member(group_id) and created_by = auth.uid());
drop policy if exists inv_delete on group_invites;
create policy inv_delete on group_invites for delete using (is_group_member(group_id));

create or replace function public.join_group_via_invite(invite_token uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare gid uuid; exp timestamptz;
begin
  if auth.uid() is null then return null; end if;
  select group_id, expires_at into gid, exp from group_invites where token = invite_token;
  if gid is null then return null; end if;
  if exp is not null and exp < now() then return null; end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid())
    on conflict (group_id, user_id) do nothing;
  begin
    insert into activity (group_id, actor_id, type, summary)
      values (gid, auth.uid(), 'member_added', 'joined via invite link');
  exception when others then null;   -- the activity feed is optional
  end;
  return gid;
end;
$$;
revoke execute on function public.join_group_via_invite(uuid) from public, anon;
grant execute on function public.join_group_via_invite(uuid) to authenticated;

create or replace function public.invite_group_name(invite_token uuid)
returns text language plpgsql security definer stable set search_path = public as $$
declare nm text; exp timestamptz;
begin
  select g.name, gi.expires_at into nm, exp
    from group_invites gi join groups g on g.id = gi.group_id where gi.token = invite_token;
  if nm is null or (exp is not null and exp < now()) then return null; end if;
  return nm;
end;
$$;
revoke execute on function public.invite_group_name(uuid) from public, anon;
grant execute on function public.invite_group_name(uuid) to authenticated;

-- 3. Edits replace an expense's splits; members need UPDATE on splits for upserts too.
drop policy if exists es_update on expense_splits;
create policy es_update on expense_splits for update
  using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)))
  with check (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));

-- Ask PostgREST to pick up the new columns/functions straight away.
notify pgrst, 'reload schema';
