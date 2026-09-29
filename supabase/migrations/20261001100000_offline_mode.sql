-- Offline mode: quotes made while Supabase couldn't be reached.
--
-- Additive only. The app live before this change keeps calling save_quote and
-- never reads the new columns, so this can be applied before the new app ships.
--
-- 1. devices — each browser that signs in online gets a code (D1, D2, …) for
--    its own offline number series, e.g. "PPF /D3-1/2026-27". Codes come from
--    a sequence and are never reused, so two devices can never issue the same
--    offline number. next_quote_number only counts purely numeric middles
--    ("/64/"), so these never disturb the main series.
--
-- 2. quotes.client_ref — an id the browser gives every new quote. It makes
--    saving idempotent: the same quote sent twice (a retry after a lost
--    reply, an upload retried after a dropped connection, two tabs uploading
--    at once) lands as one row. If a save reached the database but its reply
--    never came back, and the rep then saved offline under a device number,
--    the upload finds the earlier row by client_ref and gives it the number
--    that was actually printed — the one that was never printed was never
--    seen by any customer.
--
-- 3. save_quote_v2 — save_quote plus the above. A thin wrapper so the save
--    logic itself stays in one place.

-- ------------------------------------------------------------------ devices

create sequence public.devices_code_seq;

create table public.devices (
  id bigint generated always as identity primary key,
  code text not null unique default ('D' || nextval('public.devices_code_seq')),
  first_rep text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

alter table public.devices enable row level security;

create policy "signed-in read devices" on public.devices
  for select to authenticated using (true);
create policy "signed-in add devices" on public.devices
  for insert to authenticated with check (true);

grant usage on sequence public.devices_code_seq to authenticated;

-- ------------------------------------------------------------------ quotes

alter table public.quotes
  add column client_ref uuid,
  add column made_offline_at timestamptz,
  add column device_code text;

alter table public.quotes
  add constraint quotes_client_ref_key unique (client_ref);

-- ------------------------------------------------------------ save_quote_v2

create or replace function public.save_quote_v2(
  p_id uuid,
  p_quote jsonb,
  p_created_by text,
  p_status text default 'draft',
  p_source_text text default null,
  p_expected_updated_at timestamptz default null,
  p_client_ref uuid default null,
  p_made_at timestamptz default null,
  p_device_code text default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_existing uuid;
  v_result jsonb;
  v_id uuid;
begin
  if p_id is null and p_client_ref is not null then
    -- One save at a time per client_ref, so two tabs uploading the same quote
    -- can't both miss the lookup below and both insert.
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));

    select id into v_existing from public.quotes where client_ref = p_client_ref;
  end if;

  if v_existing is not null then
    -- Already here from an earlier attempt: bring it up to date with what the
    -- rep has now (including the number that was printed). Unconditional —
    -- this row has only ever been written by this same quote.
    v_result := public.save_quote(
      v_existing, p_quote, p_created_by, p_status, p_source_text, null
    );
  else
    v_result := public.save_quote(
      p_id, p_quote, p_created_by, p_status, p_source_text, p_expected_updated_at
    );
  end if;

  if v_result->>'status' <> 'ok' then
    return v_result;
  end if;

  v_id := (v_result->>'id')::uuid;

  -- Only a quote created through this call (or its earlier attempt) is
  -- stamped; an edit of an existing quote keeps its original details.
  if p_id is null then
    update public.quotes set
      client_ref      = coalesce(client_ref, p_client_ref),
      device_code     = coalesce(p_device_code, device_code),
      made_offline_at = coalesce(p_made_at, made_offline_at),
      -- Past quotes files an offline quote at the time it was made, not when
      -- it finally reached the database.
      created_at      = coalesce(p_made_at, created_at)
    where id = v_id;

    v_result := jsonb_set(
      v_result,
      '{updated_at}',
      to_jsonb((select updated_at from public.quotes where id = v_id))
    );
  end if;

  return v_result;
end;
$$;

revoke execute on function public.save_quote_v2(uuid, jsonb, text, text, text, timestamptz, uuid, timestamptz, text) from anon;
grant execute on function public.save_quote_v2(uuid, jsonb, text, text, text, timestamptz, uuid, timestamptz, text) to authenticated;
