-- The Customers screen: every rep can view, add, edit, remove and restore a
-- customer, with a record of who changed what.
--
-- All additive for the app already live: it never reads the new columns and
-- never updates or deletes a customer, so this can go in before the screen
-- ships.

-- ---------------------------------------------------------------- columns
--
-- Email and notes are for the team's own record — never copied into a quote.
-- removed_at is a soft delete: a removed customer drops out of the list and
-- the editor's suggestions but can be restored, until the purge job below
-- clears it out six months later.

alter table public.customers
  add column email text not null default '',
  add column notes text not null default '',
  add column updated_by text not null default '',
  add column removed_at timestamptz,
  add column removed_by text not null default '';

-- A permanent customer number, for keeping track ("customer 42"). Assigned
-- by the database in the order customers are added — existing rows are
-- numbered as this runs — and never reused: a removed customer keeps its
-- number, and one purged after six months leaves a gap rather than handing
-- its number to someone new.
alter table public.customers
  add column customer_no bigint generated always as identity;
alter table public.customers
  add constraint customers_customer_no_key unique (customer_no);

-- Nothing is mandatory any more, not even the name (owner's decision — a rep
-- may only have a mobile number to begin with). The app still refuses a
-- completely empty entry.
alter table public.customers drop constraint customers_name_not_blank;

-- Still one customer per name per city — but only among customers that have
-- a name (nameless ones would otherwise all collide with each other) and that
-- haven't been removed (so a removed customer doesn't block adding the same
-- firm again).
drop index public.customers_name_city_key;
create unique index customers_name_city_key
  on public.customers (upper(btrim(name)), upper(btrim(city)))
  where btrim(name) <> '' and removed_at is null;

-- ---------------------------------------------------------------- access
--
-- Same open model as every other table: one shared team login, so the
-- database can't tell reps apart and every signed-in user may do everything.
-- Removing and restoring are updates (removed_at), so the delete policy is
-- only there for completeness; the app never hard-deletes.

create policy "signed-in edit customers" on public.customers
  for update to authenticated using (true) with check (true);
create policy "signed-in delete customers" on public.customers
  for delete to authenticated using (true);

-- ---------------------------------------------------------------- history
--
-- One row per add / edit / remove / restore, written by a trigger rather
-- than the app so no code path can forget to log. The rep comes from the
-- row's own created_by / updated_by / removed_by, which the app sets on
-- every write. An edit stores only the fields that changed, as
-- {"gst": {"from": "", "to": "29ABCDE1234F1Z5"}}.

create table public.customer_history (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.customers (id) on delete cascade,
  action text not null check (action in ('added', 'edited', 'removed', 'restored')),
  changed_by text not null default '',
  changed_at timestamptz not null default now(),
  changes jsonb not null default '{}'::jsonb
);

create index customer_history_customer_idx
  on public.customer_history (customer_id, changed_at desc);

create function public.log_customer_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tracked constant text[] := array[
    'name', 'kind_attn_title', 'kind_attn_name', 'address', 'city', 'state',
    'pincode', 'mobile', 'gst', 'email', 'notes'
  ];
  before_row jsonb;
  after_row jsonb;
  col text;
  diff jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.customer_history (customer_id, action, changed_by)
    values (new.id, 'added', new.created_by);
    return new;
  end if;

  if old.removed_at is null and new.removed_at is not null then
    insert into public.customer_history (customer_id, action, changed_by)
    values (new.id, 'removed', new.removed_by);
    return new;
  end if;

  if old.removed_at is not null and new.removed_at is null then
    insert into public.customer_history (customer_id, action, changed_by)
    values (new.id, 'restored', new.updated_by);
    return new;
  end if;

  before_row := to_jsonb(old);
  after_row := to_jsonb(new);
  foreach col in array tracked loop
    if before_row -> col is distinct from after_row -> col then
      diff := diff || jsonb_build_object(
        col, jsonb_build_object('from', before_row ->> col, 'to', after_row ->> col)
      );
    end if;
  end loop;

  -- A save that changed nothing the rep can see isn't worth a line.
  if diff <> '{}'::jsonb then
    insert into public.customer_history (customer_id, action, changed_by, changes)
    values (new.id, 'edited', new.updated_by, diff);
  end if;
  return new;
end;
$$;

create trigger customers_log_change
  after insert or update on public.customers
  for each row execute function public.log_customer_change();

-- Read only from the app: rows only ever arrive through the trigger above
-- (security definer, so it writes past RLS), and history isn't editable.
alter table public.customer_history enable row level security;

create policy "signed-in read customer history" on public.customer_history
  for select to authenticated using (true);

-- ---------------------------------------------------------------- purge
--
-- A removed customer is kept six months so it can be restored, then deleted
-- for good (its history goes with it, on delete cascade). Nightly at 03:30
-- UTC; past quotes are untouched, since each keeps its own copy of the
-- customer's details.

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'purge-removed-customers',
  '30 3 * * *',
  $$delete from public.customers where removed_at < now() - interval '6 months'$$
);
