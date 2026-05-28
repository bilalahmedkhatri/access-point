-- ============================================================
-- Migration 010: Profile Fields, Payment Methods, Multi-Site
-- Run AFTER 009_check_email.sql
-- ============================================================

-- ============================================================
-- 1. Restructure site_settings for multi-site
-- ============================================================
alter table public.site_settings drop constraint if exists site_settings_id_check;

alter table public.site_settings add column if not exists site_name varchar(100);
alter table public.site_settings add column if not exists domain varchar(200);
alter table public.site_settings add column if not exists is_active boolean not null default true;
alter table public.site_settings add column if not exists allowed_countries jsonb default '[]'::jsonb;
alter table public.site_settings add column if not exists default_currency text default 'USD';
alter table public.site_settings add column if not exists created_at timestamptz not null default now();

update public.site_settings set
  site_name = 'ROI AI Trading',
  domain = 'roiaitrading.com',
  allowed_countries = '[]'::jsonb,
  default_currency = 'USD'
where id = 1;

alter table public.site_settings add constraint site_settings_site_name_unique unique (site_name);
alter table public.site_settings add constraint site_settings_domain_unique unique (domain);

-- ============================================================
-- 2. Add site_id to users (multi-site support)
-- ============================================================
alter table public.users add column if not exists site_id integer references public.site_settings(id);

update public.users set site_id = 1 where site_id is null;

alter table public.users alter column site_id set not null;

alter table public.users drop constraint if exists users_email_key;
alter table public.users add constraint users_email_site_unique unique (email, site_id);

create index if not exists idx_users_site on public.users(site_id);

-- Update signup trigger to include site_id
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  ref_code text;
  ref_by_id integer;
  new_user_id integer;
begin
  ref_code := public.generate_referral_code();
  ref_by_id := null;
  if new.raw_user_meta_data ->> 'ref' is not null then
    select id into ref_by_id from public.users
    where referral_code = new.raw_user_meta_data ->> 'ref';
  end if;

  insert into public.users (auth_id, email, name, phone, city, country, timezone, role, referral_code, referred_by_id, site_id)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'city',
    new.raw_user_meta_data ->> 'country',
    new.raw_user_meta_data ->> 'timezone',
    coalesce(new.raw_user_meta_data ->> 'role', 'client'),
    ref_code,
    ref_by_id,
    coalesce((new.raw_user_meta_data ->> 'site_id')::integer, 1)
  )
  returning id into new_user_id;

  if ref_by_id is not null then
    insert into public.referrals (referrer_id, referred_id, referred_email, referred_name)
    values (ref_by_id, new_user_id, new.email,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)));
  end if;

  return new;
end;
$$;

-- Re-create trigger
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- 3. Add security columns to users
-- ============================================================
alter table public.users add column if not exists security_question_1 text;
alter table public.users add column if not exists security_answer_1 text;
alter table public.users add column if not exists security_question_2 text;
alter table public.users add column if not exists security_answer_2 text;

-- ============================================================
-- 4. Create security_questions table (10 hardcoded defaults)
-- ============================================================
create table if not exists public.security_questions (
  id serial primary key,
  uuid uuid not null unique default gen_random_uuid(),
  question text not null unique,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

insert into public.security_questions (question, sort_order) values
('What was your childhood nickname?', 1),
('What is the name of your favorite pet?', 2),
('What was the name of your first school?', 3),
('What city were you born in?', 4),
('What is your mother''s maiden name?', 5),
('What was the make of your first car?', 6),
('What is your favorite book?', 7),
('What is the name of the street you grew up on?', 8),
('What is your favorite movie?', 9),
('What was your favorite subject in school?', 10)
on conflict (question) do nothing;

alter table public.security_questions enable row level security;

drop policy if exists "security_questions_select" on public.security_questions;
create policy "security_questions_select" on public.security_questions
  for select using (true);

-- ============================================================
-- 5. Create user_payment_methods table
-- ============================================================
create table if not exists public.user_payment_methods (
  id serial primary key,
  uuid uuid not null unique default gen_random_uuid(),
  user_id integer not null references public.users(id) on delete cascade,
  type text not null check (type in ('Easypaisa', 'JazzCash', 'crypto', 'bank')),
  account_number varchar(20),
  account_name varchar(100),
  crypto_currency varchar(20),
  crypto_address text,
  bank_name varchar(100),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at_user_payment_methods on public.user_payment_methods;
create trigger set_updated_at_user_payment_methods before update on public.user_payment_methods
  for each row execute function public.trigger_set_updated_at();

alter table public.user_payment_methods enable row level security;

drop policy if exists "user_payment_methods_select" on public.user_payment_methods;
create policy "user_payment_methods_select" on public.user_payment_methods
  for select using (auth.uid() = (select auth_id from public.users where id = user_id));

drop policy if exists "user_payment_methods_insert" on public.user_payment_methods;
create policy "user_payment_methods_insert" on public.user_payment_methods
  for insert with check (auth.uid() = (select auth_id from public.users where id = user_id));

drop policy if exists "user_payment_methods_update" on public.user_payment_methods;
create policy "user_payment_methods_update" on public.user_payment_methods
  for update using (auth.uid() = (select auth_id from public.users where id = user_id));

drop policy if exists "user_payment_methods_delete" on public.user_payment_methods;
create policy "user_payment_methods_delete" on public.user_payment_methods
  for delete using (auth.uid() = (select auth_id from public.users where id = user_id));

create index if not exists idx_user_payment_methods_user on public.user_payment_methods(user_id);
create index if not exists idx_user_payment_methods_type on public.user_payment_methods(user_id, type);
