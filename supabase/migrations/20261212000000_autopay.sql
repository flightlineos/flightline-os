-- Auto-pay: a student's saved card on the school's Stripe account, charged after each check-in.
-- Card details stay at Stripe; we keep only ids and a "Visa ••4242" label.
alter table public.people add column if not exists stripe_customer_id text;
alter table public.people add column if not exists autopay_account_id text;      -- the school Stripe account the card was saved on
alter table public.people add column if not exists autopay_pm_id text;           -- null = auto-pay off
alter table public.people add column if not exists autopay_card_label text;
alter table public.people add column if not exists autopay_failed_at timestamptz; -- last decline; cleared by a success or a new card

notify pgrst, 'reload schema';

-- One auto-pay attempt per flight, claimed before Stripe is called (like reminder_sent_at).
alter table public.reservations add column if not exists autopay_attempted_at timestamptz;

notify pgrst, 'reload schema';
