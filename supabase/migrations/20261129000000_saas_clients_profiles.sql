create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  tenant_key text not null unique,
  name text not null,
  home_icao text not null default 'KLSE',
  timezone text not null default 'America/Chicago',
  plan_tier text not null default 'pro' check (plan_tier in ('starter', 'pro', 'fleet')),
  subscription_status text not null default 'trialing' check (subscription_status in ('trialing', 'active', 'past_due', 'canceled')),
  monthly_price_cents integer not null default 19900,
  contact_email text,
  created_at timestamptz not null default now()
);
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  phone_e164 text,
  sms_enabled boolean not null default true,
  calendar_invites_enabled boolean not null default true,
  certificate_number text,
  medical_expires_at date,
  created_at timestamptz not null default now()
);
create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'student' check (role in ('admin', 'dispatcher', 'cfi', 'student')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  unique (organization_id, profile_id)
);
