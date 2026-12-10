-- The school's Stripe customer for its FlightLine subscription (opens Stripe's billing portal: card, invoices, cancel).
alter table public.organizations add column if not exists stripe_customer_id text;
notify pgrst, 'reload schema';
