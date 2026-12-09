-- Each school's connected Stripe account (Stripe Connect, Standard): payments go straight to the school.
alter table public.organizations
  add column if not exists stripe_account_id text,
  add column if not exists stripe_charges_enabled boolean not null default false,
  add column if not exists stripe_details_submitted boolean not null default false;
create unique index if not exists organizations_stripe_account_uq on public.organizations (stripe_account_id) where stripe_account_id is not null;

-- Links a ledger line to the Stripe object that created it, so a payment/refund is never recorded twice.
alter table public.ledger_entries add column if not exists external_ref text;
create unique index if not exists ledger_external_ref_uq on public.ledger_entries (external_ref) where external_ref is not null;

notify pgrst, 'reload schema';
