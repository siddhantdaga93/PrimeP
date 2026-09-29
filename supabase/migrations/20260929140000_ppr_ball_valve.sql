-- PPR Ball Valve — never in the catalogue before, added from a photographed
-- price sheet (20/25/32/40/50mm at Rs 197/287/424/640/785 per piece). The
-- sheet's own size column reads "...50, 53" at Rs 1565, but every other PPR
-- size list in this catalogue runs 20/25/32/40/50/63mm and 53mm appears
-- nowhere else -- treated as a misread of 63mm (confirmed with the owner).
--
-- A new standalone category, not folded into PPR Fitting: PPR Fitting's own
-- Colour (Green/Blue) dropdown applies across its whole range, but this
-- sheet has no colour column for Ball Valve -- same as how the Spectra
-- ranges' own plain "Ball Valve" items carry no colour either.

insert into public.products
  (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source)
values
  ('PPR_BALL_VALVE', 'Ball Valve', 20, null, '', '', '', '', 'NOS', 'PER_PIECE', 197, '', '', 'PPR PL 01.08.2023'),
  ('PPR_BALL_VALVE', 'Ball Valve', 25, null, '', '', '', '', 'NOS', 'PER_PIECE', 287, '', '', 'PPR PL 01.08.2023'),
  ('PPR_BALL_VALVE', 'Ball Valve', 32, null, '', '', '', '', 'NOS', 'PER_PIECE', 424, '', '', 'PPR PL 01.08.2023'),
  ('PPR_BALL_VALVE', 'Ball Valve', 40, null, '', '', '', '', 'NOS', 'PER_PIECE', 640, '', '', 'PPR PL 01.08.2023'),
  ('PPR_BALL_VALVE', 'Ball Valve', 50, null, '', '', '', '', 'NOS', 'PER_PIECE', 785, '', '', 'PPR PL 01.08.2023'),
  ('PPR_BALL_VALVE', 'Ball Valve', 63, null, '', '', '', '', 'NOS', 'PER_PIECE', 1565, '', '', 'PPR PL 01.08.2023');
