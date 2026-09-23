-- 1. The unit word a line prints, stored with it like its figures: "1 NO",
--    "2 NOS" (see printedUnit in src/lib/units.ts). Existing lines stay null
--    and keep printing their unit as issued ("NOS").
--
-- 2. Version history. Edit saves over the same quote; before it does, the
--    quote as it stood (row, sections, lines) is kept here. Nothing in the app
--    reads it yet — it's a record, so no earlier save is ever lost. Rows are
--    only ever added: there is no update or delete policy.

alter table public.quote_lines add column unit_label text;

create table public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  saved_at timestamptz not null default now(),
  -- The rep whose save replaced this version.
  saved_by text not null default '',
  snapshot jsonb not null
);
create index quote_versions_quote_id_idx on public.quote_versions (quote_id, saved_at);

alter table public.quote_versions enable row level security;
create policy "signed-in read versions" on public.quote_versions
  for select to authenticated using (true);
create policy "signed-in add versions" on public.quote_versions
  for insert to authenticated with check (true);

-- save_quote: as in 20260924100000, plus unit_label and the version kept above.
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

    -- Keep the quote as it stood before this save (see quote_versions). Only
    -- when the save will go ahead — a refused save (conflict) changes nothing.
    insert into public.quote_versions (quote_id, saved_by, snapshot)
    select
      q.id,
      coalesce(p_created_by, ''),
      jsonb_build_object(
        'quote', to_jsonb(q),
        'sections', coalesce((
          select jsonb_agg(to_jsonb(s) order by s.sort_order)
          from public.quote_sections s where s.quote_id = q.id
        ), '[]'::jsonb),
        'lines', coalesce((
          select jsonb_agg(to_jsonb(l) order by l.sort_order)
          from public.quote_lines l where l.quote_id = q.id
        ), '[]'::jsonb)
      )
    from public.quotes q
    where q.id = v_id
      and (p_expected_updated_at is null or q.updated_at = p_expected_updated_at);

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
    disc_price, amount, unit_label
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
    (l->>'amount')::numeric,
    l->>'unit_label'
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
