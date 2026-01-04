-- Enable Row Level Security (RLS) is recommended, but for simplicity in this clone we will start with basic tables.
-- You can run this entire block in the Supabase SQL Editor.

-- 1. PROFILES (Extends Auth)
create table profiles (
  id uuid references auth.users not null primary key,
  email text,
  full_name text,
  avatar_url text,
  updated_at timestamp with time zone
);

-- Trigger to create profile on signup
create or replace function public.handle_new_user() 
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'avatar_url');
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();


-- 2. GROUPS
create table groups (
  id uuid default uuid_generate_v4() primary key,
  name text not null,
  created_by uuid references profiles(id) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 3. GROUP MEMBERS
create table group_members (
  group_id uuid references groups(id) on delete cascade not null,
  user_id uuid references profiles(id) on delete cascade not null,
  joined_at timestamp with time zone default timezone('utc'::text, now()) not null,
  primary key (group_id, user_id)
);

-- 4. EXPENSES
create table expenses (
  id uuid default uuid_generate_v4() primary key,
  group_id uuid references groups(id) on delete cascade not null,
  paid_by uuid references profiles(id) not null,
  amount numeric(10, 2) not null,
  description text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 5. EXPENSE SPLITS
create table expense_splits (
  id uuid default uuid_generate_v4() primary key,
  expense_id uuid references expenses(id) on delete cascade not null,
  user_id uuid references profiles(id) not null,
  amount_owed numeric(10, 2) not null
);

-- RLS POLICIES (OPTIONAL - OPEN ACCESS FOR NOW TO START QUICKLY)
-- In a real app, you must enable RLS and add policies.
alter table profiles enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table expenses enable row level security;
alter table expense_splits enable row level security;

-- OPEN POLICIES (ALLOW ALL FOR AUTHENTICATED USERS FOR DEMO)
create policy "Public profiles are viewable by everyone." on profiles for select using ( true );
create policy "Users can update own profile." on profiles for update using ( auth.uid() = id );

create policy "Enable read access for all users" on groups for select using ( true );
create policy "Enable insert for authenticated users only" on groups for insert with check ( auth.role() = 'authenticated' );

create policy "Enable read access for all users" on group_members for select using ( true );
create policy "Enable insert for authenticated users only" on group_members for insert with check ( auth.role() = 'authenticated' );

create policy "Enable read access for all users" on expenses for select using ( true );
create policy "Enable insert for authenticated users only" on expenses for insert with check ( auth.role() = 'authenticated' );

create policy "Enable read access for all users" on expense_splits for select using ( true );
create policy "Enable insert for authenticated users only" on expense_splits for insert with check ( auth.role() = 'authenticated' );
