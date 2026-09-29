-- MDPE Pipe PE80: full re-price and re-class from a new source sheet
-- ("RISHI MDPE PIPES - PE 80", ISO 4427-2, w.e.f. 01.09.2026).
--
-- The old rows only ever covered 20/25/32mm at PN12.5/PN16 (spec stored as
-- just "PN12.5"/"PN16"). The new sheet adds 40/50/63mm and a PN10/SDR13.6
-- class, and gives every class its SDR alongside the PN rating — spec is
-- now "PN10/SDR13.6" / "PN12.5/SDR11" / "PN16/SDR9", matching the
-- "PNxx/SDRyy" convention PPR pipe already uses. 20mm has no PN10 option
-- (the source marks that cell "**"). Every old row is replaced outright, not
-- merged, per the owner's instruction.

delete from public.products where category = 'MDPE_PIPE';

insert into public.products
  (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source)
values
  ('MDPE_PIPE', 'MDPE Pipe PE80', 20, null, '', 'PN12.5/SDR11', '', 'ISO 4427-2', 'MTR', 'PER_METER', 30, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 20, null, '', 'PN16/SDR9', '', 'ISO 4427-2', 'MTR', 'PER_METER', 34, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 25, null, '', 'PN10/SDR13.6', '', 'ISO 4427-2', 'MTR', 'PER_METER', 38, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 25, null, '', 'PN12.5/SDR11', '', 'ISO 4427-2', 'MTR', 'PER_METER', 44, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 25, null, '', 'PN16/SDR9', '', 'ISO 4427-2', 'MTR', 'PER_METER', 55, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 32, null, '', 'PN10/SDR13.6', '', 'ISO 4427-2', 'MTR', 'PER_METER', 60, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 32, null, '', 'PN12.5/SDR11', '', 'ISO 4427-2', 'MTR', 'PER_METER', 72, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 32, null, '', 'PN16/SDR9', '', 'ISO 4427-2', 'MTR', 'PER_METER', 84, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 40, null, '', 'PN10/SDR13.6', '', 'ISO 4427-2', 'MTR', 'PER_METER', 93, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 40, null, '', 'PN12.5/SDR11', '', 'ISO 4427-2', 'MTR', 'PER_METER', 111, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 40, null, '', 'PN16/SDR9', '', 'ISO 4427-2', 'MTR', 'PER_METER', 131, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 50, null, '', 'PN10/SDR13.6', '', 'ISO 4427-2', 'MTR', 'PER_METER', 141, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 50, null, '', 'PN12.5/SDR11', '', 'ISO 4427-2', 'MTR', 'PER_METER', 171, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 50, null, '', 'PN16/SDR9', '', 'ISO 4427-2', 'MTR', 'PER_METER', 203, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 63, null, '', 'PN10/SDR13.6', '', 'ISO 4427-2', 'MTR', 'PER_METER', 225, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 63, null, '', 'PN12.5/SDR11', '', 'ISO 4427-2', 'MTR', 'PER_METER', 271, '', '', 'RISHI MDPE PE80 PL 01.09.2026'),
  ('MDPE_PIPE', 'MDPE Pipe PE80', 63, null, '', 'PN16/SDR9', '', 'ISO 4427-2', 'MTR', 'PER_METER', 325, '', '', 'RISHI MDPE PE80 PL 01.09.2026');
