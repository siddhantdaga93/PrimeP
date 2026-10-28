-- PPR Female/Male Threaded Union: prices were read one column to the right.
--
-- On the 01.08.2023 PPR price list, both Union rows have six prices, sitting
-- under 20-1/2", 25-3/4", 32-1", 40-1 1/4", 50-1 1/2" and 63-2". The empty cells
-- in between drop out when the sheet is read as plain text, so from the third
-- price on, each one was filed one size too high: 32-1" was missing, 40-1 1/4"
-- carried 32-1"'s price, and so on, with a 75mm x 2-1/2" price that the sheet
-- doesn't have at all (Male: 40-1 1/4" is 3242, not 1884).
--
-- Every other price on the page was re-read by column position and agrees with
-- the catalogue, apart from one stray Reducing Socket: "200 x 160mm" at 2130.
-- That column is empty on the sheet; the 2130 belongs to 160-110, which the
-- catalogue already has.
--
-- Green and Blue quote at the same price, as for every PPR category.

delete from public.products
where category = 'PPR_THREADED'
  and product_family in ('Female Threaded Union', 'Male Threaded Union');

insert into public.products
  (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source)
values
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '20mm x 1/2"', '', 'Green', '', 'NOS', 'PER_PIECE', 855, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '20mm x 1/2"', '', 'Blue', '', 'NOS', 'PER_PIECE', 855, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '25mm x 3/4"', '', 'Green', '', 'NOS', 'PER_PIECE', 1194, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '25mm x 3/4"', '', 'Blue', '', 'NOS', 'PER_PIECE', 1194, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '32mm x 1"', '', 'Green', '', 'NOS', 'PER_PIECE', 1709, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '32mm x 1"', '', 'Blue', '', 'NOS', 'PER_PIECE', 1709, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '40mm x 1-1/4"', '', 'Green', '', 'NOS', 'PER_PIECE', 2757, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '40mm x 1-1/4"', '', 'Blue', '', 'NOS', 'PER_PIECE', 2757, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '50mm x 1-1/2"', '', 'Green', '', 'NOS', 'PER_PIECE', 5128, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '50mm x 1-1/2"', '', 'Blue', '', 'NOS', 'PER_PIECE', 5128, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '63mm x 2"', '', 'Green', '', 'NOS', 'PER_PIECE', 8175, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Female Threaded Union', 0, null, '63mm x 2"', '', 'Blue', '', 'NOS', 'PER_PIECE', 8175, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '20mm x 1/2"', '', 'Green', '', 'NOS', 'PER_PIECE', 868, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '20mm x 1/2"', '', 'Blue', '', 'NOS', 'PER_PIECE', 868, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '25mm x 3/4"', '', 'Green', '', 'NOS', 'PER_PIECE', 1238, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '25mm x 3/4"', '', 'Blue', '', 'NOS', 'PER_PIECE', 1238, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '32mm x 1"', '', 'Green', '', 'NOS', 'PER_PIECE', 1884, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '32mm x 1"', '', 'Blue', '', 'NOS', 'PER_PIECE', 1884, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '40mm x 1-1/4"', '', 'Green', '', 'NOS', 'PER_PIECE', 3242, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '40mm x 1-1/4"', '', 'Blue', '', 'NOS', 'PER_PIECE', 3242, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '50mm x 1-1/2"', '', 'Green', '', 'NOS', 'PER_PIECE', 5392, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '50mm x 1-1/2"', '', 'Blue', '', 'NOS', 'PER_PIECE', 5392, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '63mm x 2"', '', 'Green', '', 'NOS', 'PER_PIECE', 8975, '', '', 'PPR PL 01.08.2023'),
  ('PPR_THREADED', 'Male Threaded Union', 0, null, '63mm x 2"', '', 'Blue', '', 'NOS', 'PER_PIECE', 8975, '', '', 'PPR PL 01.08.2023');

delete from public.products
where category = 'PPR_REDUCING'
  and product_family = 'Reducing Socket'
  and size_inch = '200 x 160mm';
