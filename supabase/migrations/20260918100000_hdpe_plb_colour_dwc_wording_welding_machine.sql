-- HDPE PLB colour dropdown, DWC wording/fields, PPR Fitting Welding Machine.
--
-- 1. HDPE_PLB: colour was a fixed reference note ("Orange/Blue/Green" on
--    every row); it's now a real pick, one row per colour at the same price
--    (the source prices all colours the same) -- delete-and-replace, same
--    reason as every other "a field moved from reference to pick" change so
--    far: the row count itself changes.
-- 2. DWC_DRAIN: product_family "DWC Drainage Pipe" -> "DWC Pipe" (categoryConfig.ts
--    label matches) so the printed description reads "DWC Pipe ID 170MM ..."
--    instead of repeating "Drainage" that was never on the quote wording.
-- 3. DWC_ELEC: standard set to "IS 16025 PT 24" (previously blank) -- ID and
--    OD both now print on the line too (defaultDescription change, no data
--    change needed for that part).
-- 4. PPR_FITTING: new item "Welding Machine", no real price in the source --
--    list_price must be > 0 or the row is dropped entirely (parsePriceCsv,
--    spec 4.3), so 1 is a placeholder; a rep fills in the real figure on the
--    line before quoting it.

delete from public.products where category = 'HDPE_PLB';

update public.products set product_family = 'DWC Pipe'
  where category = 'DWC_DRAIN' and product_family = 'DWC Drainage Pipe';

update public.products set standard = 'IS 16025 PT 24'
  where category = 'DWC_ELEC';

insert into public.products (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source) values
('HDPE_PLB', 'HDPE PLB Pipe', 26, 32, '', 'Without Rope', 'Orange', '', 'MTR', 'PER_METER', 56, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 26, 32, '', 'Without Rope', 'Blue', '', 'MTR', 'PER_METER', 56, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 26, 32, '', 'Without Rope', 'Green', '', 'MTR', 'PER_METER', 56, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 26, 32, '', 'With Rope', 'Orange', '', 'MTR', 'PER_METER', 60, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 26, 32, '', 'With Rope', 'Blue', '', 'MTR', 'PER_METER', 60, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 26, 32, '', 'With Rope', 'Green', '', 'MTR', 'PER_METER', 60, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 33, 40, '', 'Without Rope', 'Orange', '', 'MTR', 'PER_METER', 76, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 33, 40, '', 'Without Rope', 'Blue', '', 'MTR', 'PER_METER', 76, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 33, 40, '', 'Without Rope', 'Green', '', 'MTR', 'PER_METER', 76, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 33, 40, '', 'With Rope', 'Orange', '', 'MTR', 'PER_METER', 80, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 33, 40, '', 'With Rope', 'Blue', '', 'MTR', 'PER_METER', 80, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 33, 40, '', 'With Rope', 'Green', '', 'MTR', 'PER_METER', 80, '500 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 42, 50, '', 'Without Rope', 'Orange', '', 'MTR', 'PER_METER', 110, '300 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 42, 50, '', 'Without Rope', 'Blue', '', 'MTR', 'PER_METER', 110, '300 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 42, 50, '', 'Without Rope', 'Green', '', 'MTR', 'PER_METER', 110, '300 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 42, 50, '', 'With Rope', 'Orange', '', 'MTR', 'PER_METER', 114, '300 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 42, 50, '', 'With Rope', 'Blue', '', 'MTR', 'PER_METER', 114, '300 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 42, 50, '', 'With Rope', 'Green', '', 'MTR', 'PER_METER', 114, '300 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 50, 63, '', 'Without Rope', 'Orange', '', 'MTR', 'PER_METER', 150, '200 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 50, 63, '', 'Without Rope', 'Blue', '', 'MTR', 'PER_METER', 150, '200 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 50, 63, '', 'Without Rope', 'Green', '', 'MTR', 'PER_METER', 150, '200 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 50, 63, '', 'With Rope', 'Orange', '', 'MTR', 'PER_METER', 154, '200 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 50, 63, '', 'With Rope', 'Blue', '', 'MTR', 'PER_METER', 154, '200 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('HDPE_PLB', 'HDPE PLB Pipe', 50, 63, '', 'With Rope', 'Green', '', 'MTR', 'PER_METER', 154, '200 MTR/Roll', '', 'HDPE PLB Pipes PL 14.04.2022'),
('PPR_FITTING', 'Welding Machine', 0, null, '', '', '', '', 'NOS', 'PER_PIECE', 1, '', '', 'PPR PL 01.08.2023');
