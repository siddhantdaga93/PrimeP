-- Fold Electrofusion Reducer into HDPE_EF_FITTING, and pair mm with inch on
-- the Saddle outlet spec — a follow-up to 20260829140000, per feedback:
--
-- 1. Electrofusion Reducer no longer needs its own category. It's merged
--    into HDPE_EF_FITTING as another Product type, which now keys its Size
--    dropdown on size_inch rather than size_mm (see the long comment on
--    HDPE_EF_FITTING in categoryConfig.ts) — every row in the category,
--    including the single-size items, needed size_inch rewritten to a
--    self-sufficient "63 MM / 2"" string rather than the bare "2"" it had
--    before, since that pairing used to come from sizeMM's own
--    inch-decoration in LineBuilder and that decoration only fires when
--    sizeMM is itself the active dropdown field.
-- 2. Electrofusion Saddle's outlet spec now states the mm alongside the inch
--    (e.g. "1/2\" (20mm) Outlet"), matching the source table's own paired
--    "1/2\" 20mm" column header — previously only the inch was kept. Tapping
--    Saddle is untouched: its outlet is mm-only in the source, no pairing to
--    add.
--
-- All 71 rows this touches were added by 20260829140000 minutes before this
-- migration and aren't referenced by any quote yet, so replacing them
-- outright (matched by their shared, otherwise-unused `source` tag) is
-- simpler and less error-prone than ~55 individually-matched UPDATEs against
-- spec/size_inch strings that are themselves changing.

delete from public.products
where source = 'Electrofusion Fittings PL 12.06.2026';

insert into public.products (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source) values
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '63 MM / 2"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 150, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '63 MM / 2"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 192, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '63 MM / 2"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 180, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '63 MM / 2"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 222, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '75 MM / 2.5"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 170, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '75 MM / 2.5"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 198, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '75 MM / 2.5"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 200, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '75 MM / 2.5"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 228, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '90 MM / 3"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 190, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '90 MM / 3"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 218, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '90 MM / 3"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 220, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '90 MM / 3"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 248, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '110 MM / 4"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 210, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '110 MM / 4"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 238, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '110 MM / 4"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 240, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '110 MM / 4"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 268, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 63, null, '63 MM / 2"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 440, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 63, null, '63 MM / 2"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 484, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 63, null, '63 MM / 2"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 532, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 75, null, '75 MM / 2.5"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 462, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 75, null, '75 MM / 2.5"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 508, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 75, null, '75 MM / 2.5"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 560, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 90, null, '90 MM / 3"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 484, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 90, null, '90 MM / 3"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 532, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 90, null, '90 MM / 3"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 586, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 110, null, '110 MM / 4"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 518, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 110, null, '110 MM / 4"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 570, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 110, null, '110 MM / 4"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 626, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 20, null, '20 MM / 1/2"', '', '', '', 'NOS', 'PER_PIECE', 50, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 63, null, '63 MM / 2"', '', '', '', 'NOS', 'PER_PIECE', 168, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 75, null, '75 MM / 2.5"', '', '', '', 'NOS', 'PER_PIECE', 220, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 90, null, '90 MM / 3"', '', '', '', 'NOS', 'PER_PIECE', 300, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 110, null, '110 MM / 4"', '', '', '', 'NOS', 'PER_PIECE', 380, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 125, null, '125 MM / 5"', '', '', '', 'NOS', 'PER_PIECE', 620, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 140, null, '140 MM / 5.5"', '', '', '', 'NOS', 'PER_PIECE', 750, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 160, null, '160 MM / 6"', '', '', '', 'NOS', 'PER_PIECE', 912, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 63, null, '63 MM / 2"', '', '', '', 'NOS', 'PER_PIECE', 260, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 75, null, '75 MM / 2.5"', '', '', '', 'NOS', 'PER_PIECE', 408, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 90, null, '90 MM / 3"', '', '', '', 'NOS', 'PER_PIECE', 700, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 110, null, '110 MM / 4"', '', '', '', 'NOS', 'PER_PIECE', 860, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 125, null, '125 MM / 5"', '', '', '', 'NOS', 'PER_PIECE', 1500, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 140, null, '140 MM / 5.5"', '', '', '', 'NOS', 'PER_PIECE', 1750, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 160, null, '160 MM / 6"', '', '', '', 'NOS', 'PER_PIECE', 2900, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 63, null, '63 MM / 2"', '', '', '', 'NOS', 'PER_PIECE', 480, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 75, null, '75 MM / 2.5"', '', '', '', 'NOS', 'PER_PIECE', 580, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 90, null, '90 MM / 3"', '', '', '', 'NOS', 'PER_PIECE', 900, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 110, null, '110 MM / 4"', '', '', '', 'NOS', 'PER_PIECE', 1188, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 63, null, '63 MM / 2"', '', '', '', 'NOS', 'PER_PIECE', 130, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 75, null, '75 MM / 2.5"', '', '', '', 'NOS', 'PER_PIECE', 220, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 90, null, '90 MM / 3"', '', '', '', 'NOS', 'PER_PIECE', 322, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 110, null, '110 MM / 4"', '', '', '', 'NOS', 'PER_PIECE', 492, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 63, null, '63 MM / 2"', '', '', '', 'NOS', 'PER_PIECE', 230, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 75, null, '75 MM / 2.5"', '', '', '', 'NOS', 'PER_PIECE', 310, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 90, null, '90 MM / 3"', '', '', '', 'NOS', 'PER_PIECE', 420, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 110, null, '110 MM / 4"', '', '', '', 'NOS', 'PER_PIECE', 570, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '75 x 63mm', '', '', '', 'NOS', 'PER_PIECE', 454, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '90 x 63mm', '', '', '', 'NOS', 'PER_PIECE', 620, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '90 x 75mm', '', '', '', 'NOS', 'PER_PIECE', 626, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '110 x 63mm', '', '', '', 'NOS', 'PER_PIECE', 766, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '110 x 75mm', '', '', '', 'NOS', 'PER_PIECE', 766, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '110 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 766, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '125 x 75mm', '', '', '', 'NOS', 'PER_PIECE', 1264, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '125 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 1296, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '125 x 110mm', '', '', '', 'NOS', 'PER_PIECE', 1296, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '140 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 1458, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '140 x 110mm', '', '', '', 'NOS', 'PER_PIECE', 1458, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '140 x 125mm', '', '', '', 'NOS', 'PER_PIECE', 1458, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '160 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 1690, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '160 x 110mm', '', '', '', 'NOS', 'PER_PIECE', 1810, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '160 x 125mm', '', '', '', 'NOS', 'PER_PIECE', 1890, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Reducer', 0, null, '160 x 140mm', '', '', '', 'NOS', 'PER_PIECE', 1890, '', '', 'Electrofusion Fittings PL 12.06.2026');
