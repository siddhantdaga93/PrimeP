-- Store two pieces of quote state faithfully rather than approximately, so a
-- reopened quote is byte-identical to the one that was saved.
--
-- signatory is {choice, custom}, not a plain name: `choice` can be a config
-- name, the "{custom}" token, or "" for none. Flattening it to the resolved
-- name would lose which of those it was, and a custom signatory would come back
-- looking like a config one.
alter table public.quotes
  drop column signatory,
  add column signatory jsonb not null default '{"choice":"","custom":""}'::jsonb;

-- discountByCategory distinguishes "no discount set" (key absent — the UI shows
-- an empty box) from "explicitly zero" (key present, shows 0). Rebuilding it
-- from the lines on load would turn every absent key into a present zero, so it
-- is stored as-is.
alter table public.quotes
  add column discount_by_category jsonb not null default '{}'::jsonb;
