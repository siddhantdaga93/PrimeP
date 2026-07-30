-- Atomic quote save, with optimistic-concurrency detection.
--
-- Replaces a client-side sequence that could not be made safe. Saving used to be:
--
--   update quotes ... ; delete quote_sections ... ; delete quote_lines ... ;
--   insert quote_sections ... ; insert quote_lines ...
--
-- as separate PostgREST requests. A connection dropped between the deletes and
-- the inserts left a quote row with a valid grand_total and ZERO line items —
-- silent, unrecoverable corruption, and the failure mode is a flaky connection,
-- which is exactly when a rep is most likely to be saving from a phone hotspot.
-- PostgREST cannot span a transaction across HTTP requests, so no client-side
-- arrangement of those calls fixes it. A function body is one transaction: the
-- whole replace either lands or none of it does.
--
-- It also collapses 3-5 round trips into one, which reduces how often the
-- failure happens as well as what it costs when it does.
--
-- SECURITY INVOKER (the default) on purpose. Unlike next_quote_number — which
-- needs definer to aggregate across every rep's quotes — this only writes rows
-- the caller is already permitted to write under the "signed-in write" policies,
-- so leaving RLS in force costs nothing and keeps an unauthenticated caller from
-- writing anything.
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
      sub_total, grand_total, created_by, source_text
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
      coalesce((p_quote->>'grand_total')::numeric, 0),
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
    qty, unit, list_price, discount_pct, price_unit_basis, od_mm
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
    coalesce(l->>'price_unit_basis', 'PER_PIECE'),
    nullif(l->>'od_mm', '')::numeric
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
