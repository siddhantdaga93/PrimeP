-- A saved quote keeps its number and its company.
--
-- Once a quote is generated its number is on a printout the customer may hold.
-- The app now stops an edit from changing either (it offers a copy under the
-- other company instead), but an older copy of the app left open in a browser
-- still could, and a person with the SQL editor could. This makes the database
-- refuse, so it can't happen however the change is attempted.
--
-- Apply this AFTER 20261029100000 and after the app change has been live for a
-- few days, so open tabs running the old code have been refreshed; until then
-- one of those would see an error on a save instead of silently changing a
-- number.
--
-- Two cases are deliberately still allowed:
--   - a quote saved with no number at all being given its first;
--   - an offline quote's upload, which gives a row the device number
--     ("PPF/D3-1/2026-27") that was actually printed (see save_quote_v2).

create or replace function public.quotes_identity_lock()
returns trigger
language plpgsql
as $$
begin
  if NEW.company is distinct from OLD.company
     or NEW.quote_number is distinct from OLD.quote_number then

    if btrim(coalesce(OLD.quote_number, '')) = '' and NEW.company = OLD.company then
      return NEW;
    end if;
    if NEW.company = OLD.company and NEW.quote_number ~ '/\s*D\d+-\d+\s*/' then
      return NEW;
    end if;

    raise exception 'QUOTE_NUMBER_LOCKED: the number and company of a saved quote cannot change (% / %)',
      OLD.quote_number, OLD.company
      using errcode = 'check_violation';
  end if;
  return NEW;
end;
$$;

drop trigger if exists quotes_identity_lock on public.quotes;
create trigger quotes_identity_lock
  before update on public.quotes
  for each row execute function public.quotes_identity_lock();
