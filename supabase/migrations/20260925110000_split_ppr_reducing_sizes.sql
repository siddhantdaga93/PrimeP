-- PPR Reducing Fitting: split combined sizes into one row each.
--
-- The source price list ("PPR PL 01.08.2023") prints one row for several
-- outlet sizes that share a price — "75 x 20/25/32mm" means a 75mm Reducing
-- Socket is available reduced to 20mm, 25mm or 32mm, all at the same price —
-- but stored as a single row it let a rep pick only the compound string, so
-- the customer never saw which of the three they'd actually get. Split into
-- one row per real size, same price as the row it came from:
--
--   Reducing Socket 75 x 20/25/32mm (280) -> 75x20mm, 75x25mm, 75x32mm (280 each)
--   Reducing Socket 90 x 40/50mm    (588) -> 90x40mm, 90x50mm          (588 each)
--   Reducing Socket 110 x 40/50mm  (1074) -> 110x40mm, 110x50mm       (1074 each)
--   Reducing Tee    75 x 20/25/32mm(1099) -> 75x20mm, 75x25mm, 75x32mm(1099 each)
--   Reducing Tee    90 x 40/50mm   (1750) -> 90x40mm, 90x50mm         (1750 each)
--   Reducing Tee    90 x 63/75mm   (1750) -> 90x63mm, 90x75mm         (1750 each)
--
-- Every other "x N/Mmm"-looking PPR Reducing Fitting row (e.g. "25 x 20mm")
-- was already a single size; only these six rows combined more than one.
-- Quotes already issued carry their own copy of the description and price
-- (see quotesRepo.ts) — nothing here can change a quote a customer already
-- has, only what a rep can newly pick.

delete from public.products
where category = 'PPR_REDUCING'
  and product_family in ('Reducing Socket', 'Reducing Tee')
  and size_inch in ('75 x 20/25/32mm', '90 x 40/50mm', '110 x 40/50mm', '90 x 63/75mm');

insert into public.products
  (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source)
values
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '75 x 20mm', '', '', '', 'NOS', 'PER_PIECE', 280, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '75 x 25mm', '', '', '', 'NOS', 'PER_PIECE', 280, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '75 x 32mm', '', '', '', 'NOS', 'PER_PIECE', 280, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '90 x 40mm', '', '', '', 'NOS', 'PER_PIECE', 588, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '90 x 50mm', '', '', '', 'NOS', 'PER_PIECE', 588, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '110 x 40mm', '', '', '', 'NOS', 'PER_PIECE', 1074, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '110 x 50mm', '', '', '', 'NOS', 'PER_PIECE', 1074, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Tee', 0, null, '75 x 20mm', '', '', '', 'NOS', 'PER_PIECE', 1099, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Tee', 0, null, '75 x 25mm', '', '', '', 'NOS', 'PER_PIECE', 1099, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Tee', 0, null, '75 x 32mm', '', '', '', 'NOS', 'PER_PIECE', 1099, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Tee', 0, null, '90 x 40mm', '', '', '', 'NOS', 'PER_PIECE', 1750, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Tee', 0, null, '90 x 50mm', '', '', '', 'NOS', 'PER_PIECE', 1750, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Tee', 0, null, '90 x 63mm', '', '', '', 'NOS', 'PER_PIECE', 1750, '', '', 'PPR PL 01.08.2023'),
  ('PPR_REDUCING', 'Reducing Tee', 0, null, '90 x 75mm', '', '', '', 'NOS', 'PER_PIECE', 1750, '', '', 'PPR PL 01.08.2023');
