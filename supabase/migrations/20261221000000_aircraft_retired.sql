-- Removing an airplane from the fleet keeps its history: retired airplanes stay in the table (past flights,
-- bills and squawks still point at them) but drop off the schedule, the Fleet page and the plan's airplane count.
alter table public.aircraft add column if not exists retired_at timestamptz;
