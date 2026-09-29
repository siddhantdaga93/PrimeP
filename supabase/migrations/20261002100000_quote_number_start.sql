-- Automatic quote numbers, continuing each company's own series.
--
-- next_quote_number used to count only the quotes stored in this app, so it
-- would have started again from 1 — while the companies' real series was
-- already at 467 (Prime), 337 (Rishi) and 62 (PTEL) for 2026-27. This adds a
-- starting point per company and financial year: the last number already used
-- outside the app. The next number is one more than the higher of that and the
-- highest stored here, so once the app has issued past the starting point the
-- stored quotes take over and this row simply stops mattering.
--
-- A new financial year has no row, so it starts again from 1, as before.
--
-- The printed shape drops the stray space: "PPF/468/2026-27", not
-- "PPF /468/2026-27". Existing numbers in the old shape still count towards
-- the highest (the match below allows the space either way).

create table public.quote_number_start (
  company text not null,
  fy text not null,
  last_used integer not null check (last_used >= 0),
  primary key (company, fy)
);

-- Only next_quote_number (security definer) reads it; nobody else needs to.
alter table public.quote_number_start enable row level security;

insert into public.quote_number_start (company, fy, last_used) values
  ('PPF',   '2026-27', 467),
  ('RISHI', '2026-27', 337),
  ('PTEL',  '2026-27', 62)
on conflict (company, fy) do update set last_used = excluded.last_used;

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

  -- Highest sequence already used for this company and financial year. Offline
  -- numbers ("PPF/D3-1/2026-27") have a letter after the slash, so never match.
  select coalesce(max(seq), 0) into v_stored
  from (
    select (regexp_match(quote_number, '/\s*(\d+)\s*/'))[1]::int as seq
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
