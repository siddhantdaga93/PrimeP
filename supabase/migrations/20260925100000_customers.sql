-- The customer directory: one shared list of customers that reps pick from in
-- the editor's Customer Name box instead of typing every detail again.
--
-- Until now the only customer memory was per browser (localStorage, see
-- src/lib/customerHistory.ts), so a customer one rep had quoted was unknown on
-- every other machine. This table is the shared list; the owner seeds it from
-- their customer spreadsheet (scripts/import-customers.mjs) and two reps add to
-- it from the app.
--
-- Columns mirror the editor's Customer card field for field, so picking a row
-- fills the card without any translation. Text is stored in capitals because
-- the whole quotation prints that way (the editor forces it too). The Kind Attn
-- title is the exception: it's the editor's select value — "Mr", "Mrs", "Ms"
-- or blank — and has to match one of those options exactly.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind_attn_title text not null default '',
  kind_attn_name text not null default '',
  address text not null default '',
  city text not null default '',
  state text not null default '',
  pincode text not null default '',
  mobile text not null default '',
  gst text not null default '',
  -- The rep who added it from the app, or IMPORT for the owner's upload.
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_name_not_blank check (btrim(name) <> '')
);

-- One customer per name *per city*, ignoring case and stray spaces. Name alone
-- would be too strict — the same trading name genuinely exists in more than
-- one city, and those are different customers with different addresses and
-- GST numbers. The app reports a clash here as "already in the database".
create unique index customers_name_city_key
  on public.customers (upper(btrim(name)), upper(btrim(city)));

create trigger customers_touch_updated_at
  before update on public.customers
  for each row execute function public.touch_updated_at();

-- --------------------------------------------------------------- access
--
-- Same model as every other table (see 20260729115254_initial_schema.sql):
-- one shared team login, so a signed-in user may read and add. There is no
-- update or delete policy yet — rows can only be added from the app, and
-- corrections go through the owner.
--
-- Only VIKAS and MUKESH are offered "Add customer…" in the app. That limit is
-- enforced in the app (CUSTOMER_EDITORS in src/lib/customerRecord.ts), not
-- here: everyone signs in with the same account, so the database has no way to
-- tell one rep from another.

alter table public.customers enable row level security;

create policy "signed-in read customers" on public.customers
  for select to authenticated using (true);
create policy "signed-in add customers" on public.customers
  for insert to authenticated with check (true);
