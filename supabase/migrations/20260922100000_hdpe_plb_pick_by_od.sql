-- HDPE PLB Pipe is bought and specified by outer diameter, same industry
-- convention as plain HDPE pipe (where size_mm already means OD — od_mm is
-- null there) — not by the inner diameter this category had been keyed on.
-- A rep picking "50MM" from the size dropdown, and a printed line reading
-- just "50MM" with no ID/OD label at all, both meant the ID: real, priced
-- data, just never labelled, and easy to mistake for the OD a buyer actually
-- asked for.
--
-- size_mm and od_mm swap values for this category only. This makes size_mm
-- the pick (as it already is structurally — dropdowns stays ["sizeMM", ...]
-- in categoryConfig.ts, nothing about *how* the field is chosen changes) and
-- od_mm the reference-only companion, exactly the pattern DWC_DRAIN,
-- DWC_ELEC and CASING already use — those three all pick by one dimension
-- and carry a second as reference. HDPE_PLB just had the two dimensions in
-- the wrong column for what a rep needs to pick by. Application-side,
-- categoryConfig.ts's HDPE_PLB entry, LineBuilder's field-label override and
-- defaultDescription's HDPE_PLB case change together with this migration.
--
-- Every current row has both columns populated (verified: no HDPE_PLB row
-- has a null size_mm or od_mm), so the swap is total, not partial — nothing
-- is left half-migrated.
--
-- Two phases, not one `set size_mm = od_mm, od_mm = size_mm` — that reads
-- fine (Postgres evaluates a whole SET list against each row's pre-update
-- values), but products_identity_unique indexes size_mm, and Postgres checks
-- a non-deferrable unique index as each row is written, not once at the end
-- of the statement. Two ID/OD pairs among this category's own rows can
-- legitimately land on each other's *old* size_mm mid-statement even though
-- the fully-swapped table never collides — so size_mm is parked at a
-- +1,000,000 offset nothing in this catalogue is remotely near (the largest
-- real size anywhere is in the hundreds) before being written back, while
-- od_mm — not part of that index — gets its final value straight away.
update public.products
set size_mm = od_mm + 1000000,
    od_mm = size_mm
where category = 'HDPE_PLB';

update public.products
set size_mm = size_mm - 1000000
where category = 'HDPE_PLB';
