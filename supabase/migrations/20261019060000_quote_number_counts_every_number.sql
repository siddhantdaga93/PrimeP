-- next_quote_number: count a number by its sequence, not by how it was typed.
--
-- RISHI/380 went to two reps. Lalitha's quote 380 was re-labelled
-- "RISHI/380/2026-27 REVISED"; three days later the series handed 380 to
-- Rizwan. Nothing raced -- the number had simply stopped counting.
--
-- The old scan took a quote into the series only if its number *ended* with
-- the financial year exactly ("...2026-27"):
--
--     where quote_number like '%' || v_label
--
-- Anything after the year hid the number: "REVISED", "REVISED 2", "Revised",
-- "PI", a trailing space or tab. So every revision freed its own number.
--
-- Typed years hid numbers just as easily, and reps type a dozen shapes --
-- "2026/27", "26/27", "202627", "2026", "2026 - 27", "2025/26". None of those
-- ended with "2026-27" either, so those numbers were free to be issued again
-- too. Revisions were only the most frequent way in.
--
-- Two changes:
--
--   1. The sequence is the first number after the company prefix, whatever the
--      rep typed around it. "PPF/468/2026-27", "PPF /468/2026/27",
--      "PPF 468/26-27" and "PPF/468/2026-27 REVISED" all count as 468.
--
--   2. The financial year comes from created_at, which the database controls,
--      instead of from the text, which nobody controls.
--
-- Offline numbers ("PPF/D3-1/2026-27") still never match: a letter stands where
-- the sequence goes, so the pattern fails and that series stays separate.
--
-- Nothing already issued is renumbered. This only decides the *next* number,
-- and it can only move it up: the second half of the union keeps whatever the
-- old rule already counted, so no number this function has handed out before
-- can come back. Expect the next number to jump where previously hidden
-- numbers now count -- that jump is the fix working.

create or replace function public.next_quote_number(p_company text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year int;
  v_label text;
  v_stored int;
  v_start int;
begin
  v_year := case
    when extract(month from now() at time zone 'Asia/Kolkata') >= 4
      then extract(year from now() at time zone 'Asia/Kolkata')
    else extract(year from now() at time zone 'Asia/Kolkata') - 1
  end;
  v_label := v_year || '-' || right((v_year + 1)::text, 2);

  select coalesce(max(seq), 0) into v_stored
  from (
    -- Every quote this company made this financial year, by its own date.
    select (regexp_match(quote_number, '^\s*[A-Za-z]+[\s/]*(\d+)'))[1]::int as seq
    from public.quotes
    where company = p_company
      and (created_at at time zone 'Asia/Kolkata')::date >= make_date(v_year, 4, 1)
      and (created_at at time zone 'Asia/Kolkata')::date < make_date(v_year + 1, 4, 1)

    union all

    -- Belt and braces: never fall below what the old rule already counted, so
    -- a number shape the pattern above happens to miss can't be re-issued.
    select (regexp_match(quote_number, '/\s*(\d+)\s*/'))[1]::int
    from public.quotes
    where company = p_company
      and quote_number like '%' || v_label
      and quote_number ~ '/\s*\d+\s*/'
  ) s;

  select coalesce(
    (select last_used from public.quote_number_start
      where company = p_company and fy = v_label),
    0
  ) into v_start;

  return p_company || '/' || (greatest(v_stored, v_start) + 1) || '/' || v_label;
end;
$$;
