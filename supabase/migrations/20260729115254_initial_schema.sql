-- Prime Pipes quotation system — initial schema.
--
-- Five tables: the catalogue (products, app_config) and the quote archive
-- (quotes, quote_sections, quote_lines).
--
-- Two decisions worth stating up front, because both are easy to get wrong later:
--
-- 1. ONE products table, with `category` as a column — not a table per category.
--    All 1,766 rows share identical columns; what differs per category is how the
--    UI presents them (pick order, unit options, reference fields), and that lives
--    in categoryConfig.ts where it belongs. A table per category would turn
--    "add a product range" into a schema migration, and would break the resolver's
--    whole-catalogue search (used when the AI can't tell which material a customer
--    means) into a 26-way UNION.
--
-- 2. quote_lines FREEZE their prices. They deliberately carry no foreign key to
--    products. Category discounts move with oil prices, so a line pointing at the
--    live product row would make a re-opened quote silently show today's price
--    instead of what was actually quoted. The app already works this way — every
--    LineItem carries its own listPrice and basis.

-- ---------------------------------------------------------------- catalogue

create table public.products (
  id bigint generated always as identity primary key,
  category text not null,
  product_family text not null,
  size_mm numeric not null default 0,
  od_mm numeric,
  size_inch text not null default '',
  spec text not null default '',
  joint text not null default '',
  standard text not null default '',
  unit text not null check (unit in ('MTR', 'NOS', 'LTR')),
  price_unit_basis text not null check (
    price_unit_basis in ('PER_METER', 'PER_LENGTH_6M', 'PER_LENGTH_10FT', 'PER_PIECE')
  ),
  list_price numeric not null check (list_price >= 0),
  packet text not null default '',
  box text not null default '',
  source text not null default '',
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  -- Verified against the current 1,766-row price list: every row is unique on
  -- these six fields. The resolver relies on narrowing to exactly one row, so a
  -- duplicate would silently become an "ambiguous" line the rep has to
  -- disambiguate between two identical options. This makes that impossible, and
  -- makes re-importing a price list idempotent.
  constraint products_identity_unique
    unique (category, product_family, size_mm, size_inch, spec, joint)
);

create index products_category_idx on public.products (category);
create index products_active_idx on public.products (is_active) where is_active;

comment on column public.products.price_unit_basis is
  'How list_price maps to a sellable unit. PER_LENGTH_10FT already covers a whole '
  'length and must never be re-multiplied — see lengthFactor() in pricing.ts.';

-- Signatories, freight/payment dropdown options, and default Terms wording.
-- Key/value with repeats (there are six signatory rows), mirroring config.seed.csv.
create table public.app_config (
  id bigint generated always as identity primary key,
  key text not null,
  value text not null,
  sort_order int not null default 0
);

create index app_config_key_idx on public.app_config (key, sort_order);

-- ------------------------------------------------------------ quote archive

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number text not null,
  company text not null check (company in ('PPF', 'RISHI', 'PTEL')),
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'won', 'lost')),
  quote_date text not null default '',

  -- Customer is snapshotted onto the quote (not a foreign key) because the
  -- quote must always show the details it was actually issued with. Kept as
  -- columns rather than jsonb since the quotes list searches on them.
  customer_name text not null default '',
  customer_kind_attn_title text not null default '',
  customer_kind_attn_name text not null default '',
  customer_address text not null default '',
  customer_city text not null default '',
  customer_state text not null default '',
  customer_pincode text not null default '',
  customer_mobile text not null default '',
  customer_gst text not null default '',

  -- Terms are never queried individually, only rendered as a block.
  terms jsonb not null default '{}'::jsonb,
  signatory text not null default '',
  additional_discount_pct numeric not null default 0,
  notes text not null default '',

  -- Stored so the quotes list can show totals without re-reading every line.
  sub_total numeric not null default 0,
  grand_total numeric not null default 0,

  -- Which rep built it (picked in-app; there is one shared login, so auth can't
  -- tell us) plus the original enquiry, kept for tuning the AI prompt later.
  created_by text not null default '',
  source_text text,
  parsed_json jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint quotes_number_unique unique (quote_number)
);

create index quotes_created_at_idx on public.quotes (created_at desc);
create index quotes_customer_idx on public.quotes (customer_name);

-- The lettered A/B/C groups printed above runs of lines.
create table public.quote_sections (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  -- The app's own section id ("category|standard|joint"), so a loaded quote
  -- rebuilds its grouping exactly as it was saved.
  section_key text not null,
  letter text not null default '',
  header text not null default '',
  sort_order int not null default 0
);

create index quote_sections_quote_idx on public.quote_sections (quote_id, sort_order);

create table public.quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  section_key text not null,
  sort_order int not null default 0,
  is_custom boolean not null default false,
  category text not null default '',
  description text not null default '',
  qty numeric not null default 1,
  unit text not null check (unit in ('MTR', 'LENGTH', 'NOS', 'LTR')),

  -- Frozen at the moment of quoting. Not a reference to products.list_price.
  list_price numeric not null default 0,
  discount_pct numeric not null default 0,
  price_unit_basis text not null default 'PER_PIECE',
  od_mm numeric
);

create index quote_lines_quote_idx on public.quote_lines (quote_id, sort_order);

-- --------------------------------------------------------- quote numbering

-- Next sequential number for a company within an Indian financial year
-- (April–March), e.g. "PPF /64/2026-27". Derived from what's actually stored
-- rather than a client-side counter — the old localStorage counter was
-- per-browser, so two laptops both issued quote 1, 2, 3.
create or replace function public.next_quote_number(p_company text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year int;
  v_label text;
  v_next int;
begin
  v_year := case
    when extract(month from now() at time zone 'Asia/Kolkata') >= 4
      then extract(year from now() at time zone 'Asia/Kolkata')
    else extract(year from now() at time zone 'Asia/Kolkata') - 1
  end;
  v_label := v_year || '-' || right((v_year + 1)::text, 2);

  -- Highest sequence already used for this company and financial year.
  select coalesce(max(seq), 0) + 1 into v_next
  from (
    select (regexp_match(quote_number, '/\s*(\d+)\s*/'))[1]::int as seq
    from public.quotes
    where company = p_company
      and quote_number like '%' || v_label
      and quote_number ~ '/\s*\d+\s*/'
  ) s;

  return p_company || ' /' || v_next || '/' || v_label;
end;
$$;

-- ------------------------------------------------------------------- access

alter table public.products enable row level security;
alter table public.app_config enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_sections enable row level security;
alter table public.quote_lines enable row level security;

-- One shared team login: everyone signs in as the same user, and every signed-in
-- user can read and write everything. The point is not to separate reps from each
-- other (they're expected to see and edit each other's quotes) — it's to keep the
-- price book and customer history off the open internet, since the anon key ships
-- in the browser bundle.
create policy "signed-in read products" on public.products
  for select to authenticated using (true);
create policy "signed-in write products" on public.products
  for all to authenticated using (true) with check (true);

create policy "signed-in read config" on public.app_config
  for select to authenticated using (true);
create policy "signed-in write config" on public.app_config
  for all to authenticated using (true) with check (true);

create policy "signed-in read quotes" on public.quotes
  for select to authenticated using (true);
create policy "signed-in write quotes" on public.quotes
  for all to authenticated using (true) with check (true);

create policy "signed-in read sections" on public.quote_sections
  for select to authenticated using (true);
create policy "signed-in write sections" on public.quote_sections
  for all to authenticated using (true) with check (true);

create policy "signed-in read lines" on public.quote_lines
  for select to authenticated using (true);
create policy "signed-in write lines" on public.quote_lines
  for all to authenticated using (true) with check (true);

-- Keep updated_at honest on edits.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger quotes_touch_updated_at
  before update on public.quotes
  for each row execute function public.touch_updated_at();

create trigger products_touch_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();
