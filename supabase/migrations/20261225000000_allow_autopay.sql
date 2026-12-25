-- Schools choose whether students may turn on auto-pay (charging a saved card after each flight).
-- Off by default: the school decides how it gets paid.
alter table public.organizations add column if not exists allow_autopay boolean not null default false;
