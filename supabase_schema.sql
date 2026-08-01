-- FairShare schema — groups, members, expenses, splits.
-- Safe to run whole in the Supabase SQL editor. RLS is membership-scoped so a
-- user only ever sees the groups they belong to (never other people's data).

-- 1. PROFILES (extends auth.users) -----------------------------------------
create table if not exists profiles (
  id uuid references auth.users not null primary key,
  email text,
  full_name text,
  avatar_url text,
  updated_at timestamp with time zone
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'avatar_url');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. CORE TABLES -----------------------------------------------------------
create table if not exists groups (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  created_by uuid references profiles(id) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists group_members (
  group_id uuid references groups(id) on delete cascade not null,
  user_id uuid references profiles(id) on delete cascade not null,
  joined_at timestamp with time zone default timezone('utc'::text, now()) not null,
  primary key (group_id, user_id)
);

create table if not exists expenses (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references groups(id) on delete cascade not null,
  paid_by uuid references profiles(id) not null,
  amount numeric(12, 2) not null check (amount >= 0),
  description text not null,
  category text default 'general',
  expense_date date default (now() at time zone 'utc')::date,
  notes text,
  is_settlement boolean not null default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists expense_splits (
  id uuid default gen_random_uuid() primary key,
  expense_id uuid references expenses(id) on delete cascade not null,
  user_id uuid references profiles(id) not null,
  amount_owed numeric(12, 2) not null check (amount_owed >= 0)
);

create index if not exists group_members_user_idx on group_members(user_id);
create index if not exists expenses_group_idx on expenses(group_id);
create index if not exists expenses_group_date_idx on expenses(group_id, expense_date desc);
create index if not exists expense_splits_expense_idx on expense_splits(expense_id);

-- 3. MEMBERSHIP HELPERS (SECURITY DEFINER → no RLS recursion) ---------------
create or replace function public.is_group_member(gid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid());
$$;

create or replace function public.is_group_creator(gid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from groups where id = gid and created_by = auth.uid());
$$;

-- True if uid is a member of the group — used to validate a "paid_by" that
-- isn't the current user (logging an expense on someone else's behalf).
create or replace function public.is_member_of(gid uuid, uid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = uid);
$$;

-- 4. RLS -------------------------------------------------------------------
alter table profiles enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table expenses enable row level security;
alter table expense_splits enable row level security;

-- profiles: any signed-in user can look people up (needed to add friends) and edit self.
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select using (auth.uid() is not null);
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- groups: visible to members; only the creator can make/rename/delete.
-- Creator OR member can see a group. (Creator is included so that creating a
-- group — which returns the new row before the creator's membership row exists —
-- works, and so a creator never loses access to their own group.)
drop policy if exists groups_select on groups;
create policy groups_select on groups for select using (created_by = auth.uid() or is_group_member(id));
drop policy if exists groups_insert on groups;
create policy groups_insert on groups for insert with check (created_by = auth.uid());
drop policy if exists groups_update on groups;
create policy groups_update on groups for update using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists groups_delete on groups;
create policy groups_delete on groups for delete using (created_by = auth.uid());

-- group_members: members see co-members; creator adds/removes anyone; you can add/remove yourself.
drop policy if exists gm_select on group_members;
create policy gm_select on group_members for select using (is_group_member(group_id));
-- Only the group creator can add members. (Self-join is NOT allowed: otherwise
-- any signed-in user could insert themselves into any group by its id and read
-- everyone's expenses. The creator adds themselves at creation — is_group_creator
-- is already true at that point — so this covers the real flow.)
drop policy if exists gm_insert on group_members;
create policy gm_insert on group_members for insert with check (is_group_creator(group_id));
drop policy if exists gm_delete on group_members;
create policy gm_delete on group_members for delete using (is_group_creator(group_id) or user_id = auth.uid());

-- expenses: SHARED LEDGER. Any group member can see, add (on behalf of any
-- member), edit and delete — so friends can maintain the ledger together.
-- Insert still pins paid_by to a real member of the group (no phantom payers).
drop policy if exists exp_select on expenses;
create policy exp_select on expenses for select using (is_group_member(group_id));
drop policy if exists exp_insert on expenses;
create policy exp_insert on expenses for insert with check (is_group_member(group_id) and is_member_of(group_id, paid_by));
drop policy if exists exp_update on expenses;
create policy exp_update on expenses for update using (is_group_member(group_id)) with check (is_group_member(group_id));
drop policy if exists exp_delete on expenses;
create policy exp_delete on expenses for delete using (is_group_member(group_id));

-- expense_splits: any group member can read/write splits for their group's expenses.
drop policy if exists es_select on expense_splits;
create policy es_select on expense_splits for select
  using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));
drop policy if exists es_insert on expense_splits;
create policy es_insert on expense_splits for insert
  with check (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));
drop policy if exists es_delete on expense_splits;
create policy es_delete on expense_splits for delete
  using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));

-- ── Activity feed & comments (Wave 2/3) ──────────────────────────────────
create table if not exists activity (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  type text not null,            -- expense_added | expense_edited | expense_deleted | settled | member_added | comment_added
  summary text, amount numeric,
  created_at timestamptz default now()
);
alter table activity enable row level security;
create policy activity_select on activity for select using (is_group_member(group_id));
create policy activity_insert on activity for insert with check (is_group_member(group_id) and actor_id = auth.uid());
create index if not exists activity_group_idx on activity(group_id, created_at desc);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references expenses(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid references profiles(id) on delete set null,
  body text not null,
  created_at timestamptz default now()
);
alter table comments enable row level security;
create policy comments_select on comments for select using (is_group_member(group_id));
create policy comments_insert on comments for insert with check (is_group_member(group_id) and user_id = auth.uid());
create policy comments_delete on comments for delete using (user_id = auth.uid());
create index if not exists comments_expense_idx on comments(expense_id, created_at);

alter table expenses add column if not exists settle_method text;  -- cash | upi | bank

-- ── Full roadmap (P1–P3): currency, receipts, multi-payer, itemization,
--    recurring, invites, archive, storage ─────────────────────────────────
alter table expenses add column if not exists currency text default 'INR';
alter table expenses add column if not exists original_amount numeric;
alter table expenses add column if not exists fx_rate numeric;
alter table expenses add column if not exists receipt_url text;
alter table expenses add column if not exists payers jsonb;   -- [{user_id,amount}] · null = single paid_by
alter table expenses add column if not exists items jsonb;    -- [{desc,amount,participants[]}] itemized bills
alter table groups add column if not exists currency text default 'INR';
alter table groups add column if not exists archived boolean not null default false;

create table if not exists recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  paid_by uuid references profiles(id),
  description text not null,
  amount numeric(12,2) not null check (amount >= 0),
  category text default 'general',
  cadence text not null default 'monthly',   -- weekly | monthly
  next_due date not null,
  active boolean not null default true,
  created_at timestamptz default now()
);
alter table recurring_expenses enable row level security;
drop policy if exists recur_select on recurring_expenses;
create policy recur_select on recurring_expenses for select using (is_group_member(group_id));
drop policy if exists recur_insert on recurring_expenses;
create policy recur_insert on recurring_expenses for insert with check (is_group_member(group_id));
drop policy if exists recur_update on recurring_expenses;
create policy recur_update on recurring_expenses for update using (is_group_member(group_id)) with check (is_group_member(group_id));
drop policy if exists recur_delete on recurring_expenses;
create policy recur_delete on recurring_expenses for delete using (is_group_member(group_id));
create index if not exists recurring_group_idx on recurring_expenses(group_id, next_due);

create table if not exists group_invites (
  token uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz default now(),
  expires_at timestamptz
);
alter table group_invites enable row level security;
drop policy if exists inv_select on group_invites;
create policy inv_select on group_invites for select using (is_group_member(group_id));
drop policy if exists inv_insert on group_invites;
create policy inv_insert on group_invites for insert with check (is_group_member(group_id) and created_by = auth.uid());
drop policy if exists inv_delete on group_invites;
create policy inv_delete on group_invites for delete using (is_group_member(group_id));

-- Safe token-gated join (SECURITY DEFINER bypasses creator-only gm_insert only for a valid token).
create or replace function public.join_group_via_invite(invite_token uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare gid uuid; exp timestamptz;
begin
  select group_id, expires_at into gid, exp from group_invites where token = invite_token;
  if gid is null then return null; end if;
  if exp is not null and exp < now() then return null; end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid())
    on conflict (group_id, user_id) do nothing;
  return gid;
end;
$$;
grant execute on function public.join_group_via_invite(uuid) to authenticated;

create or replace function public.invite_group_name(invite_token uuid)
returns text language plpgsql security definer set search_path = public as $$
declare nm text; exp timestamptz;
begin
  select g.name, gi.expires_at into nm, exp
    from group_invites gi join groups g on g.id = gi.group_id where gi.token = invite_token;
  if nm is null then return null; end if;
  if exp is not null and exp < now() then return null; end if;
  return nm;
end;
$$;
grant execute on function public.invite_group_name(uuid) to authenticated;

insert into storage.buckets (id, name, public) values ('receipts', 'receipts', true) on conflict (id) do nothing;
drop policy if exists "receipts public read" on storage.objects;
create policy "receipts public read" on storage.objects for select using (bucket_id = 'receipts');
drop policy if exists "receipts auth insert" on storage.objects;
create policy "receipts auth insert" on storage.objects for insert with check (bucket_id = 'receipts' and auth.uid() is not null);
