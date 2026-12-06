-- Step 3 migration: run AFTER schema.sql.
-- METAR/TAF wind direction is TRUE north; runway headings are MAGNETIC. The evaluator converts
-- using this per-airport value (degrees, positive EAST, negative WEST; e.g. 3.5W => -3.5).
-- Default 0 keeps behavior identical to the plain spec formula until you set real values.
alter table public.airports
  add column if not exists magnetic_variation_deg numeric(4,1) not null default 0
  check (magnetic_variation_deg between -30 and 30);
