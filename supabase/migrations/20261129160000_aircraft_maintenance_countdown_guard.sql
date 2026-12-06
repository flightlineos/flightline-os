create or replace function public.enforce_aircraft_maintenance_limits()
returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status = 'available' then
    if new.next_100hr_tach is not null and new.current_tach >= new.next_100hr_tach then
      new.status := 'grounded';
      new.grounded_reason := coalesce(
        nullif(btrim(new.grounded_reason), ''),
        format('100-hour inspection due (Tach %s / limit %s)', new.current_tach, new.next_100hr_tach)
      );
    elsif new.annual_due_date is not null and current_date > new.annual_due_date then
      new.status := 'grounded';
      new.grounded_reason := coalesce(
        nullif(btrim(new.grounded_reason), ''),
        format('Annual inspection expired (%s)', new.annual_due_date)
      );
    elsif new.elt_due_date is not null and current_date > new.elt_due_date then
      new.status := 'grounded';
      new.grounded_reason := coalesce(
        nullif(btrim(new.grounded_reason), ''),
        format('ELT inspection expired (%s)', new.elt_due_date)
      );
    elsif new.transponder_due_date is not null and current_date > new.transponder_due_date then
      new.status := 'grounded';
      new.grounded_reason := coalesce(
        nullif(btrim(new.grounded_reason), ''),
        format('Transponder / altimeter check expired (%s)', new.transponder_due_date)
      );
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_aircraft_maintenance_limits on public.aircraft;
create trigger trg_aircraft_maintenance_limits
  before insert or update on public.aircraft
  for each row execute function public.enforce_aircraft_maintenance_limits();
