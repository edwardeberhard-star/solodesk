-- SoloDesk schema for Supabase Postgres
-- Run this in Supabase SQL Editor.

create extension if not exists "uuid-ossp";

-- Owner (single account)
create table if not exists owner (
  id uuid primary key default uuid_generate_v4(),
  email text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- Settings (single row)
create table if not exists settings (
  id int primary key default 1,
  business_name text not null default 'SoloDesk',
  phone text,
  email text,
  address text,
  tax_rate numeric not null default 0.0,
  invoice_prefix text not null default 'INV-',
  invoice_next int not null default 1000,
  updated_at timestamptz not null default now()
);

insert into settings (id) values (1) on conflict (id) do nothing;

create table if not exists customers (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  phone text,
  email text,
  address text,
  city text,
  state text,
  zip text,
  tags text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists jobs (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id) on delete cascade,
  scheduled_date date not null,
  window_start time,
  window_end time,
  status text not null default 'scheduled', -- scheduled|in_progress|completed|cancelled
  checklist_json jsonb,
  treatment_notes text,
  materials_json jsonb, -- [{name, qty, unit}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists photos (
  id uuid primary key default uuid_generate_v4(),
  job_id uuid not null references jobs(id) on delete cascade,
  storage_path text not null,
  caption text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists invoices (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references customers(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  invoice_number text unique not null,
  status text not null default 'unpaid', -- unpaid|partial|paid|void|sent
  subtotal_cents int not null default 0,
  tax_cents int not null default 0,
  total_cents int not null default 0,
  stripe_checkout_url text,
  stripe_session_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists invoice_items (
  id uuid primary key default uuid_generate_v4(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  description text not null,
  qty numeric not null default 1,
  unit_price_cents int not null default 0,
  line_total_cents int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Simple updated_at trigger
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'customers_updated_at') then
    create trigger customers_updated_at before update on customers
    for each row execute function set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'jobs_updated_at') then
    create trigger jobs_updated_at before update on jobs
    for each row execute function set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'photos_updated_at') then
    create trigger photos_updated_at before update on photos
    for each row execute function set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'invoices_updated_at') then
    create trigger invoices_updated_at before update on invoices
    for each row execute function set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'invoice_items_updated_at') then
    create trigger invoice_items_updated_at before update on invoice_items
    for each row execute function set_updated_at();
  end if;
end $$;

-- RLS: since the app uses a server with service role, we can keep tables private.
-- If you later want direct client access, we'd add RLS policies.
alter table owner enable row level security;
alter table settings enable row level security;
alter table customers enable row level security;
alter table jobs enable row level security;
alter table photos enable row level security;
alter table invoices enable row level security;
alter table invoice_items enable row level security;

-- Minimal policies: deny all (default) - server uses service_role bypass.
