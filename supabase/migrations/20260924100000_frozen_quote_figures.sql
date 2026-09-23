-- Saved quotes become a fixed record of what was issued.
--
-- Until now quote_lines held only the ingredients (list price, discount,
-- markup) and the app worked every Disc. Price, Amount and total out again
-- each time a quote was opened. So any change to the pricing code changed
-- quotes customers already had: the switch to rounding up on 17 Sep 2026
-- made 7 quotes issued earlier that day reopen with different figures
-- (RPPL/301/2026/27 went out at 5,14,480 and reopened at 5,16,840).
--
-- From here on every figure the quote shows is stored — per line
-- disc_price and amount; per quote sub_total, after_discount, cgst, sgst,
-- round_off and grand_total; and the letterhead (company name, addresses,
-- GST/PAN/MSME, bank) it was issued on. The app reads them back as they
-- are and never recomputes them.
--
-- Existing quotes are backfilled with the figures they were issued with,
-- using the rounding they were saved with: nearest (round) before the 17 Sep
-- change went in at 16:41:14 UTC, up (ceil) after — see backfill_rule.
-- Checked beforehand against the original code for every line of
-- every quote (684 lines, 54 quotes, no difference), and checked again
-- below: if any quote's rebuilt totals differ from the sub_total and
-- grand_total it was saved with, the whole migration is rolled back.
--
-- Letterhead details haven't changed since 31 Jul 2026, before the first
-- quote was saved (17 Sep), so today's details are the ones every existing
-- quote was issued on.
--
-- Columns stay nullable: a browser still running the previous build during
-- the deploy saves without them, and the app works those few rows out the
-- way that build did (see quotesRepo.ts).
--
-- Apply BEFORE deploying the app build that reads these columns.

-- Filling in figures isn't an edit: updated_at must stay as each quote's
-- last real save. It's what the backfill uses to pick the rounding that was
-- live at the time, and what an open quote's next save is checked against —
-- bumping it would tell every rep with a quote open that someone else had
-- changed it.
alter table public.quotes disable trigger quotes_touch_updated_at;

alter table public.quote_lines
  add column disc_price numeric,
  add column amount numeric;

alter table public.quotes
  add column after_discount numeric,
  add column cgst numeric,
  add column sgst numeric,
  add column round_off numeric,
  add column letterhead jsonb;

-- Which rounding each quote was saved with. updated_at alone can't say: a
-- status change (Past quotes) also moves it, without re-pricing anything —
-- PPF/426 and PPF/427, issued at 13:04 IST on 17 Sep under "nearest", had
-- their status changed on 23 Sep. So each quote gets whichever rule rebuilds
-- the sub total and grand total it was saved with, the rule live at its
-- updated_at winning a tie. A quote neither rule rebuilds fails the safety
-- check below and rolls the migration back.
create temp table backfill_rule on commit drop as
with raw as (
  select l.quote_id,
         l.qty,
         l.list_price
           * case when l.unit = 'LENGTH' and l.price_unit_basis in ('PER_LENGTH_6M', 'PER_METER')
                  then 6 else 1 end
           * (1 - l.discount_pct / 100)
           * (1 + l.markup_pct / 100) as raw
  from public.quote_lines l
), subs as (
  select q.id,
         q.updated_at < timestamptz '2026-09-17 16:41:14+00' as by_time,
         q.sub_total,
         q.grand_total,
         q.additional_discount_pct as pct,
         coalesce((select sum(round(r.raw) * r.qty) from raw r where r.quote_id = q.id), 0) as sub_n,
         coalesce((select sum(ceil(r.raw) * r.qty) from raw r where r.quote_id = q.id), 0) as sub_u
  from public.quotes q
), ad as (
  select s.*,
         round(sub_n * (1 - pct / 100), 2) as ad_n,
         round(ceil(sub_u * (1 - pct / 100) * 100) / 100, 2) as ad_u
  from subs s
), gst as (
  select a.*,
         round(ad_n * 0.09, 2) as gst_n,
         round(ceil(ad_u * 0.09 * 100) / 100, 2) as gst_u
  from ad a
), fit as (
  select id, by_time,
         sub_n = sub_total and round(ad_n + gst_n + gst_n) = grand_total as fits_n,
         sub_u = sub_total and ceil(ad_u + gst_u + gst_u) = grand_total as fits_u
  from gst
)
select id,
       case when by_time and fits_n then true
            when not by_time and fits_u then false
            when fits_n then true
            when fits_u then false
            else by_time
       end as nearest
from fit;

-- Lines: Disc. Price = list x length factor x (1 - discount) x (1 + markup),
-- to a whole rupee; Amount = Disc. Price x qty. Length factor: a LENGTH line
-- priced per 6m length or per metre is 6 metres; everything else is 1.
with priced as (
  select l.id,
         l.qty,
         br.nearest,
         l.list_price
           * case when l.unit = 'LENGTH' and l.price_unit_basis in ('PER_LENGTH_6M', 'PER_METER')
                  then 6 else 1 end
           * (1 - l.discount_pct / 100)
           * (1 + l.markup_pct / 100) as raw
  from public.quote_lines l
  join backfill_rule br on br.id = l.quote_id
)
update public.quote_lines l
set disc_price = case when p.nearest then round(p.raw) else ceil(p.raw) end,
    amount     = case when p.nearest then round(p.raw) else ceil(p.raw) end * p.qty
from priced p
where p.id = l.id;

-- Quote totals, the same chain the app used: sub total, less the
-- additional discount, 9% + 9% GST on that, then to a whole rupee.
with t1 as (
  select q.id,
         br.nearest,
         coalesce((select sum(l.amount) from public.quote_lines l where l.quote_id = q.id), 0) as sub,
         q.additional_discount_pct as pct
  from public.quotes q
  join backfill_rule br on br.id = q.id
), t2 as (
  select id, nearest, sub,
         case when nearest then round(sub * (1 - pct / 100), 2)
              else round(ceil(sub * (1 - pct / 100) * 100) / 100, 2) end as after_discount
  from t1
), t3 as (
  select id, nearest, sub, after_discount,
         case when nearest then round(after_discount * 0.09, 2)
              else round(ceil(after_discount * 0.09 * 100) / 100, 2) end as gst
  from t2
), t4 as (
  select id, nearest, sub, after_discount, gst,
         after_discount + gst + gst as before_rounding
  from t3
), t5 as (
  select id, sub, after_discount, gst, before_rounding,
         case when nearest then round(before_rounding) else ceil(before_rounding) end as grand
  from t4
)
update public.quotes q
set after_discount = t5.after_discount,
    cgst           = t5.gst,
    sgst           = t5.gst,
    round_off      = t5.grand - t5.before_rounding
from t5
where t5.id = q.id;

-- Safety check: every quote's rebuilt figures must equal what it was saved
-- with. Any difference aborts the migration and nothing above is kept.
do $$
declare
  bad text;
begin
  select string_agg(q.quote_number, ', ')
    into bad
  from public.quotes q
  where q.sub_total <> coalesce((select sum(l.amount) from public.quote_lines l where l.quote_id = q.id), 0)
     or q.grand_total <> q.after_discount + q.cgst + q.sgst + q.round_off
     or exists (select 1 from public.quote_lines l where l.quote_id = q.id and (l.disc_price is null or l.amount is null))
     or q.cgst is null;
  if bad is not null then
    raise exception 'Backfill does not reproduce the saved totals for: %', bad;
  end if;
end
$$;

update public.quotes
set letterhead = case company
    when 'PPF' then '{"key":"PPF","logoSrc":"/prime_logo.png","logoFallback":"PRIME","name":"PRIME PIPES & FITTINGS PRIVATE LIMITED","addressLines":["REG OFF : C-2, DAGA ICON, 1ST FLOOR, KUDREMUKH COLONY, KORMANGALA 2ND BLOCK,","SARJAPURA ROAD, BANGALORE - 560034. TEL - 080 25534026/27  E-MAIL: info@primepipes.com","UNIT-1 : SURVEY NO. 5, SRINGARAPURAM, MANDUR POST, BANGALORE-560049.","UNIT-2 : 263B, INTERNAL ROAD, HAROHALLI INDUSTRIAL AREA PHASE 2, RAMANAGARA, KARNATAKA - 562112"],"titleLine":"QUOTATION / PROFORMA INVOICE.","gstNo":"29AAHCP5527H1Z4","panNo":"AAHCP5527H","msmeNo":"UDYAM- KR-03-0057449","bank":{"name":"PRIME PIPES & FITTINGS PRIVATE LIMITED","bank":"HDFC BANK LIMITED","branch":"4TH B BLOCK, KORAMANGALA, BANGALORE","acc":"50200029685246","ifsc":"HDFC0003780"},"footerCompanyLine":"FOR PRIME PIPES & FITTINGS PRIVATE LIMITED","footerNote":["PRIME PIPES - THE NAME THAT SPELLS QUALITY"]}'::jsonb
    when 'RISHI' then '{"key":"RISHI","logoSrc":"/rishi_logo.png","logoFallback":"RISHI","name":"RISHI POLYMACH PRIVATE LIMITED","addressLines":["REG OFF : C-2, DAGA ICON, KUDREMUKH COLONY, KORMANGALA 2ND BLOCK, SAJAPURA ROAD, BANGALORE - 560034.","FACTORY : PLOT NO. 39 & 40, HAROHALLI 1ST PHASE, INDUSTRIAL AREA, KANAKAPURA TQ, RAMANAGARA DIST-562112","E-MAIL : info@rishipipes.com / sales@primepipes.com / info@primepipes.com  TEL - 080 25522365/66"],"titleLine":"QUOTATION / PROFORMA INVOICE.","gstNo":"29AAACR8789A1Z1","panNo":"AAACR8789A","msmeNo":"UDYAM- KR-03-0054211","bank":{"name":"RISHI POLYMACH PRIVATE LIMITED","bank":"STATE BANK OF INDIA","branch":"BANGALORE CITY, BANGALORE","acc":"52075185341","ifsc":"SBIN0000814"},"footerCompanyLine":"FOR RISHI POLYMACH PRIVATE LIMITED","footerNote":["RISHI PIPES - THE NAME THAT SPELLS QUALITY","ISO CLAUSE 8.2.2 OF ISO 9001:2015  DOC NO : F - CRP - 02 & ISSUE DATE: 01.01.2018"]}'::jsonb
    when 'PTEL' then '{"key":"PTEL","logoSrc":"/prime_logo.png","logoFallback":"PTEL","name":"PRIME TELE-EXTRUSIONS LIMITED","addressLines":["REG OFF : C-2, DAGA ICON, 1ST FLOOR, KUDREMUKH COLONY, KORMANGALA 2ND BLOCK,","SAJAPURA ROAD, BANGALORE - 560034. TEL - 080 25534026/2553402666  E-MAIL: info@primepipes.com","FACTORY : #143C-1, BOMMASANDRA INDL.AREA, HOSUR ROAD, BANGALORE-560099.","TEL: 080 41658995, www.primepipes.com"],"titleLine":"QUOTATION / PROFORMA INVOICE.","gstNo":"29AACCP0375N1Z0","panNo":"AACCP0375N","msmeNo":"UDYAM- KR-03-0048302","bank":{"name":"PRIME TELE-EXTRUSIONS LIMITED","bank":"STATE BANK OF INDIA","branch":"NCC BASAVANGUDI, BANGALORE","acc":"40887509860","ifsc":"SBIN0040014"},"footerCompanyLine":"FOR PRIME TELE EXTRUSIONS LIMITED"}'::jsonb
  end;

alter table public.quotes enable trigger quotes_touch_updated_at;

-- save_quote now writes the stored figures and letterhead too — full
-- function body reproduced from 20260919090000_line_markup_pct.sql with only
-- those additions, since create or replace needs the whole thing.
create or replace function public.save_quote(
  p_id uuid,
  p_quote jsonb,
  p_created_by text,
  p_status text default 'draft',
  p_source_text text default null,
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_rows int;
  v_current_updated_at timestamptz;
  v_current_created_by text;
begin
  if p_id is null then
    insert into public.quotes (
      quote_number, company, status, quote_date,
      customer_name, customer_kind_attn_title, customer_kind_attn_name,
      customer_address, customer_city, customer_state, customer_pincode,
      customer_mobile, customer_gst,
      terms, signatory, discount_by_category, additional_discount_pct, notes,
      sub_total, after_discount, cgst, sgst, round_off, grand_total, letterhead,
      created_by, source_text
    )
    values (
      p_quote->>'quote_number',
      p_quote->>'company',
      p_status,
      coalesce(p_quote->>'quote_date', ''),
      coalesce(p_quote->>'customer_name', ''),
      coalesce(p_quote->>'customer_kind_attn_title', ''),
      coalesce(p_quote->>'customer_kind_attn_name', ''),
      coalesce(p_quote->>'customer_address', ''),
      coalesce(p_quote->>'customer_city', ''),
      coalesce(p_quote->>'customer_state', ''),
      coalesce(p_quote->>'customer_pincode', ''),
      coalesce(p_quote->>'customer_mobile', ''),
      coalesce(p_quote->>'customer_gst', ''),
      coalesce(p_quote->'terms', '{}'::jsonb),
      coalesce(p_quote->'signatory', '{"choice":"","custom":""}'::jsonb),
      coalesce(p_quote->'discount_by_category', '{}'::jsonb),
      coalesce((p_quote->>'additional_discount_pct')::numeric, 0),
      coalesce(p_quote->>'notes', ''),
      coalesce((p_quote->>'sub_total')::numeric, 0),
      (p_quote->>'after_discount')::numeric,
      (p_quote->>'cgst')::numeric,
      (p_quote->>'sgst')::numeric,
      (p_quote->>'round_off')::numeric,
      coalesce((p_quote->>'grand_total')::numeric, 0),
      p_quote->'letterhead',
      coalesce(p_created_by, ''),
      p_source_text
    )
    returning id into v_id;
  else
    v_id := p_id;

    -- `status` is deliberately not in the update set: a rep who marked a quote
    -- "won" and then tweaked a line shouldn't have it revert to draft. Matches
    -- the contract documented on SaveQuoteInput in quotesRepo.ts.
    update public.quotes set
      quote_number             = p_quote->>'quote_number',
      company                  = p_quote->>'company',
      quote_date               = coalesce(p_quote->>'quote_date', ''),
      customer_name            = coalesce(p_quote->>'customer_name', ''),
      customer_kind_attn_title = coalesce(p_quote->>'customer_kind_attn_title', ''),
      customer_kind_attn_name  = coalesce(p_quote->>'customer_kind_attn_name', ''),
      customer_address         = coalesce(p_quote->>'customer_address', ''),
      customer_city            = coalesce(p_quote->>'customer_city', ''),
      customer_state           = coalesce(p_quote->>'customer_state', ''),
      customer_pincode         = coalesce(p_quote->>'customer_pincode', ''),
      customer_mobile          = coalesce(p_quote->>'customer_mobile', ''),
      customer_gst             = coalesce(p_quote->>'customer_gst', ''),
      terms                    = coalesce(p_quote->'terms', '{}'::jsonb),
      signatory                = coalesce(p_quote->'signatory', '{"choice":"","custom":""}'::jsonb),
      discount_by_category     = coalesce(p_quote->'discount_by_category', '{}'::jsonb),
      additional_discount_pct  = coalesce((p_quote->>'additional_discount_pct')::numeric, 0),
      notes                    = coalesce(p_quote->>'notes', ''),
      sub_total                = coalesce((p_quote->>'sub_total')::numeric, 0),
      grand_total              = coalesce((p_quote->>'grand_total')::numeric, 0),
      after_discount           = (p_quote->>'after_discount')::numeric,
      cgst                     = (p_quote->>'cgst')::numeric,
      sgst                     = (p_quote->>'sgst')::numeric,
      round_off                = (p_quote->>'round_off')::numeric,
      -- A browser still on the previous build sends no letterhead; keep the
      -- one the quote already has rather than wiping it.
      letterhead               = coalesce(p_quote->'letterhead', letterhead),
      created_by               = coalesce(p_created_by, ''),
      source_text              = coalesce(p_source_text, source_text)
    where id = v_id
      and (p_expected_updated_at is null or updated_at = p_expected_updated_at);

    get diagnostics v_rows = row_count;

    if v_rows = 0 then
      select updated_at, created_by
        into v_current_updated_at, v_current_created_by
        from public.quotes where id = v_id;

      if not found then
        raise exception 'Quote % no longer exists', v_id
          using errcode = 'no_data_found';
      end if;

      -- Someone else saved while this rep had the quote open. Returned rather
      -- than raised so the client can name them and say when, without a second
      -- query — and so the caller's own edits are never overwritten.
      return jsonb_build_object(
        'status', 'conflict',
        'id', v_id,
        'updated_at', v_current_updated_at,
        'created_by', coalesce(v_current_created_by, '')
      );
    end if;
  end if;

  -- Wholly-owned children: replaced rather than diffed, which keeps ordering
  -- exact after a rep has dragged rows around or deleted some. Safe here in a
  -- way it never was over HTTP, because a failure below rolls the deletes back.
  delete from public.quote_sections where quote_id = v_id;
  delete from public.quote_lines where quote_id = v_id;

  insert into public.quote_sections (quote_id, section_key, letter, header, sort_order)
  select
    v_id,
    coalesce(s->>'section_key', ''),
    coalesce(s->>'letter', ''),
    coalesce(s->>'header', ''),
    (idx - 1)::int
  from jsonb_array_elements(coalesce(p_quote->'sections', '[]'::jsonb))
       with ordinality as t(s, idx);

  insert into public.quote_lines (
    quote_id, section_key, sort_order, is_custom, category, description,
    qty, unit, list_price, discount_pct, markup_pct, price_unit_basis, od_mm,
    disc_price, amount
  )
  select
    v_id,
    coalesce(l->>'section_key', ''),
    (idx - 1)::int,
    coalesce((l->>'is_custom')::boolean, false),
    coalesce(l->>'category', ''),
    coalesce(l->>'description', ''),
    coalesce((l->>'qty')::numeric, 1),
    l->>'unit',
    coalesce((l->>'list_price')::numeric, 0),
    coalesce((l->>'discount_pct')::numeric, 0),
    coalesce((l->>'markup_pct')::numeric, 0),
    coalesce(l->>'price_unit_basis', 'PER_PIECE'),
    nullif(l->>'od_mm', '')::numeric,
    (l->>'disc_price')::numeric,
    (l->>'amount')::numeric
  from jsonb_array_elements(coalesce(p_quote->'lines', '[]'::jsonb))
       with ordinality as t(l, idx);

  select updated_at into v_current_updated_at from public.quotes where id = v_id;

  return jsonb_build_object(
    'status', 'ok',
    'id', v_id,
    'updated_at', v_current_updated_at
  );
end;
$$;

revoke execute on function public.save_quote(uuid, jsonb, text, text, text, timestamptz) from anon;
grant execute on function public.save_quote(uuid, jsonb, text, text, text, timestamptz) to authenticated;
