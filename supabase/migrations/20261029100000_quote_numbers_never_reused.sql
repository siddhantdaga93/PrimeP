-- Quote numbers: a company's series only counts its own numbers, and a number
-- is never issued twice, even after the quote that held it is deleted.
--
-- Two incidents, both the same mistake. A quote was generated as PPF/557, then
-- saved again with the company changed to RISHI and the number left alone. The
-- next RISHI number was then worked out as "highest RISHI row + 1", saw 557,
-- and RISHI went from 389 to 558. Five days later RISHI/570 was filed under
-- PTEL, and PTEL went from 95 to 571. Separately, deleting the latest quote
-- handed its number to the next one.
--
-- This migration does three things.
--
--   1. next_quote_number only counts a number whose own prefix belongs to the
--      company (PPF; RISHI or the older RPPL; PTEL). A stray number sitting on
--      the wrong company can no longer move that company's series.
--
--   2. quote_number_issued is a permanent record of every sequence issued per
--      company and financial year. next_quote_number reads the highest from it,
--      so deleting a quote never lowers the count. A new quote whose sequence
--      is already recorded is refused, whatever spelling it was typed in
--      ("RISHI/570" and "RISHI /570" are the same number).
--
--   3. A new quote whose number carries another company's prefix is refused.
--
--   4. quote_number_start.resume_from lets a company go back and use numbers a
--      wrong-company row made it jump over. While it is set, the next number is
--      the lowest one at or after it that nothing has used, so the series fills
--      the jump and then carries on after the highest. Rishi resumes at 390
--      (a PPF number filed under it made it jump from 389 to 558) and Prime
--      Tele-Extrusions at 96 (a Rishi number filed under it pushed it to 571).
--
-- Offline numbers ("PPF/D3-1/2026-27") and revisions ("... REVISED") reuse an
-- existing sequence or have none, so they are not recorded. Numbers already
-- issued are never changed. Existing wrong-company rows stay as they are; they
-- just stop counting.

-- ---------------------------------------------------------------- helpers

-- "2026-27" for a moment in India time, April to March.
create or replace function public.quote_fy_label(p_at timestamptz)
returns text
language sql
stable
as $$
  select y || '-' || right((y + 1)::text, 2)
  from (
    select case
      when extract(month from (p_at at time zone 'Asia/Kolkata')) >= 4
        then extract(year from (p_at at time zone 'Asia/Kolkata'))::int
      else extract(year from (p_at at time zone 'Asia/Kolkata'))::int - 1
    end as y
  ) t;
$$;

-- Does this prefix belong to this company? Rishi's older numbers say RPPL.
create or replace function public.quote_prefix_matches(p_company text, p_prefix text)
returns boolean
language sql
immutable
as $$
  select upper(p_prefix) = any (
    case p_company
      when 'PPF'   then array['PPF']
      when 'RISHI' then array['RISHI', 'RPPL']
      when 'PTEL'  then array['PTEL']
      else array[]::text[]
    end
  );
$$;

-- The sequence of a plain number: letters, then spaces or slashes, then digits.
-- Null for an offline number, a revision, or anything without that shape.
create or replace function public.quote_plain_sequence(p_number text)
returns integer
language sql
immutable
as $$
  select case
    when p_number ~ '/\s*D\d+-\d+\s*/' then null
    when p_number ~* '\mREVISED' then null
    else (regexp_match(p_number, '^\s*[A-Za-z]+[\s/]*(\d{1,9})'))[1]::int
  end;
$$;

-- ------------------------------------------------------------------ record

create table if not exists public.quote_number_issued (
  company      text        not null,
  fy           text        not null,
  seq          integer     not null,
  quote_number text        not null,
  issued_at    timestamptz not null default now(),
  primary key (company, fy, seq)
);

-- Only the functions below (security definer) read or write it.
alter table public.quote_number_issued enable row level security;

-- What is already out there. Where two rows share a sequence, the earliest wins.
insert into public.quote_number_issued (company, fy, seq, quote_number, issued_at)
select distinct on (q.company, public.quote_fy_label(q.created_at), public.quote_plain_sequence(q.quote_number))
       q.company,
       public.quote_fy_label(q.created_at),
       public.quote_plain_sequence(q.quote_number),
       q.quote_number,
       q.created_at
from public.quotes q
where public.quote_plain_sequence(q.quote_number) is not null
  and public.quote_prefix_matches(
        q.company,
        (regexp_match(q.quote_number, '^\s*([A-Za-z]+)'))[1]
      )
order by q.company,
         public.quote_fy_label(q.created_at),
         public.quote_plain_sequence(q.quote_number),
         q.created_at
on conflict do nothing;

-- ------------------------------------------------------------------- guard

create or replace function public.quotes_number_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_seq integer;
begin
  if NEW.quote_number is null or btrim(NEW.quote_number) = '' then
    return NEW;
  end if;

  v_prefix := (regexp_match(NEW.quote_number, '^\s*([A-Za-z]+)'))[1];
  if v_prefix is not null and not public.quote_prefix_matches(NEW.company, v_prefix) then
    raise exception 'NUMBER_COMPANY_MISMATCH: % does not belong to %', NEW.quote_number, NEW.company
      using errcode = 'check_violation';
  end if;

  v_seq := public.quote_plain_sequence(NEW.quote_number);
  if v_seq is not null then
    -- A repeat is refused by the primary key (23505), which the app already
    -- reads as "that number is taken".
    insert into public.quote_number_issued (company, fy, seq, quote_number)
    values (NEW.company, public.quote_fy_label(coalesce(NEW.created_at, now())), v_seq, NEW.quote_number);
  end if;

  return NEW;
end;
$$;

drop trigger if exists quotes_number_guard on public.quotes;
create trigger quotes_number_guard
  before insert on public.quotes
  for each row execute function public.quotes_number_guard();

-- ------------------------------------------------------------- next number

-- Where a company's numbers should pick up again, when that is lower than the
-- highest already issued. Null means: carry on after the highest.
alter table public.quote_number_start add column if not exists resume_from integer;
update public.quote_number_start set resume_from = 390 where company = 'RISHI' and fy = '2026-27';
update public.quote_number_start set resume_from = 96  where company = 'PTEL'  and fy = '2026-27';

create or replace function public.next_quote_number(p_company text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_label text;
  v_issued int;
  v_rows int;
  v_start int;
  v_resume int;
  v_next int;
begin
  v_label := public.quote_fy_label(now());

  -- The highest sequence ever issued: deleting a quote does not lower it.
  select coalesce(max(seq), 0) into v_issued
  from public.quote_number_issued
  where company = p_company and fy = v_label;

  -- And the highest still on a quote of this company this year, counting only
  -- numbers that are the company's own. Normally the same; this covers a
  -- number that got in some way the record above didn't see.
  select coalesce(max(public.quote_plain_sequence(q.quote_number)), 0) into v_rows
  from public.quotes q
  where q.company = p_company
    and public.quote_fy_label(q.created_at) = v_label
    and public.quote_prefix_matches(p_company, (regexp_match(q.quote_number, '^\s*([A-Za-z]+)'))[1]);

  -- The last number used outside the app, for a company's first months here.
  select coalesce(
    (select last_used from public.quote_number_start where company = p_company and fy = v_label),
    0
  ) into v_start;

  v_next := greatest(v_issued, v_rows, v_start) + 1;

  -- A company that is going back to fill a jump starts looking from there.
  select resume_from into v_resume
  from public.quote_number_start
  where company = p_company and fy = v_label;
  if v_resume is not null and v_resume < v_next then
    v_next := v_resume;
  end if;

  -- Never offer a number whose text already exists on any quote, under any
  -- company, in any spelling. A wrong-company row such as "PPF/557/2026-27"
  -- filed under RISHI still holds that text, and a save would be refused for
  -- ever if the next number kept pointing at it.
  while exists (
    select 1 from public.quotes q
    where regexp_replace(q.quote_number, '\s+', '', 'g') ilike p_company || '/' || v_next || '/%'
  ) or exists (
    select 1 from public.quote_number_issued i
    where i.company = p_company and i.fy = v_label and i.seq = v_next
  ) loop
    v_next := v_next + 1;
  end loop;

  return p_company || '/' || v_next || '/' || v_label;
end;
$$;
