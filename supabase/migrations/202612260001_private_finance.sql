create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username = lower(username)),
  email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.create_finance_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_username text;
begin
  profile_username := lower(coalesce(
    nullif(new.raw_user_meta_data ->> 'username', ''),
    split_part(new.email, '@', 1)
  ));
  insert into public.profiles (id, username, email)
  values (new.id, profile_username, new.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_finance_profile on auth.users;
create trigger on_auth_user_created_finance_profile
  after insert on auth.users
  for each row execute procedure public.create_finance_profile();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.monthly_income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (length(trim(source)) > 0),
  amount numeric(12, 2) not null check (amount > 0),
  month date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.internet_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  isp_name text not null check (length(trim(isp_name)) > 0),
  amount numeric(12, 2) not null check (amount > 0),
  billing_month date not null,
  paid boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.electricity_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  consumption_kwh numeric(12, 2) not null check (consumption_kwh >= 0),
  amount numeric(12, 2) not null check (amount > 0),
  billing_month date not null,
  paid boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.savings_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  transaction_type text not null check (transaction_type in ('deposit', 'withdrawal')),
  amount numeric(12, 2) not null check (amount > 0),
  occurred_on date not null default current_date,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bank_name text not null check (length(trim(bank_name)) > 0),
  card_name text not null check (length(trim(card_name)) > 0),
  outstanding_balance numeric(12, 2) not null default 0 check (outstanding_balance >= 0),
  statement_amount numeric(12, 2) not null default 0 check (statement_amount >= 0),
  minimum_payment numeric(12, 2) not null default 0 check (minimum_payment >= 0),
  due_date date,
  billing_month date not null,
  is_paid boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint credit_cards_id_user_id_unique unique (id, user_id)
);

create table if not exists public.credit_card_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  credit_card_id uuid not null,
  transaction_type text not null check (transaction_type in ('charge', 'payment')),
  amount numeric(12, 2) not null check (amount > 0),
  occurred_on date not null default current_date,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint credit_card_transactions_card_owner_fk
    foreign key (credit_card_id, user_id)
    references public.credit_cards (id, user_id) on delete cascade
);

create index if not exists monthly_income_user_month_idx on public.monthly_income (user_id, month);
create index if not exists internet_bills_user_month_idx on public.internet_bills (user_id, billing_month);
create index if not exists electricity_bills_user_month_idx on public.electricity_bills (user_id, billing_month);
create index if not exists savings_transactions_user_date_idx on public.savings_transactions (user_id, occurred_on);
create index if not exists credit_cards_user_month_idx on public.credit_cards (user_id, billing_month);
create index if not exists credit_card_transactions_user_date_idx on public.credit_card_transactions (user_id, occurred_on);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'monthly_income', 'internet_bills', 'electricity_bills',
    'savings_transactions', 'credit_cards', 'credit_card_transactions'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('alter table public.%I force row level security', table_name);
  end loop;
end $$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'monthly_income', 'internet_bills', 'electricity_bills',
    'savings_transactions', 'credit_cards', 'credit_card_transactions'
  ]
  loop
    execute format('drop policy if exists "owner can access own %1$s" on public.%1$I', table_name);
    execute format(
      'create policy "owner can access own %1$s" on public.%1$I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
      table_name
    );
    execute format('drop trigger if exists set_updated_at on public.%I', table_name);
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute procedure public.set_updated_at()',
      table_name
    );
  end loop;
end $$;

drop policy if exists "owner can access own profiles" on public.profiles;
create policy "owner can access own profiles" on public.profiles
  for select to authenticated using (id = auth.uid());
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute procedure public.set_updated_at();

grant select on public.profiles to authenticated;
grant select, insert, update, delete on
  public.monthly_income, public.internet_bills, public.electricity_bills,
  public.savings_transactions, public.credit_cards, public.credit_card_transactions
  to authenticated;
revoke all on public.profiles from anon;
revoke all on
  public.monthly_income, public.internet_bills, public.electricity_bills,
  public.savings_transactions, public.credit_cards, public.credit_card_transactions
  from anon;
