-- Fix a self-inflicted regression from 20260829150000: storing the fully
-- decorated "63 MM / 2"" string in size_inch (instead of the bare "2"")
-- double-printed the size on a generated quote line — defaultDescription
-- already prints size_mm separately, so the line read "Electrofusion Saddle
-- 63MM (63 MM / 2") ...". Caught live in the browser before this reached
-- the CSV's committed state, not just imagined.
--
-- size_inch goes back to the bare inch alias. The "63 MM / ..." framing in
-- the Size dropdown is now synthesized by LineBuilder's optionLabel from
-- size_mm + this bare value at render time — the same mechanism every other
-- sizeMM-keyed category already relies on, extended to also cover a
-- sizeInch-keyed category whose rows still carry a real size_mm (see the
-- comment on optionLabel in LineBuilder.tsx). Electrofusion Reducer's rows
-- are untouched by this — size_mm is 0 there, so the decoration correctly
-- doesn't apply and the compound two-size string prints exactly as it did.

delete from public.products
where source = 'Electrofusion Fittings PL 12.06.2026';

insert into public.products (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source) values
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 150, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 192, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 180, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 222, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 170, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 198, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 200, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 228, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 190, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 218, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 220, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 248, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'Without Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 210, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'Without Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 238, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'With Bottom Clamp 1/2" (20mm) Outlet', '', '', 'NOS', 'PER_PIECE', 240, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'With Bottom Clamp 3/4" (25mm) Outlet', '', '', 'NOS', 'PER_PIECE', 268, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 63, null, '2"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 440, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 63, null, '2"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 484, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 63, null, '2"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 532, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 75, null, '2.5"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 462, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 75, null, '2.5"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 508, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 75, null, '2.5"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 560, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 90, null, '3"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 484, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 90, null, '3"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 532, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 90, null, '3"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 586, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 110, null, '4"', '20mm Outlet', '', '', 'NOS', 'PER_PIECE', 518, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 110, null, '4"', '25mm Outlet', '', '', 'NOS', 'PER_PIECE', 570, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Tapping Saddle', 110, null, '4"', '32mm Outlet', '', '', 'NOS', 'PER_PIECE', 626, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 20, null, '1/2"', '', '', '', 'NOS', 'PER_PIECE', 50, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 63, null, '2"', '', '', '', 'NOS', 'PER_PIECE', 168, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 75, null, '2.5"', '', '', '', 'NOS', 'PER_PIECE', 220, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 90, null, '3"', '', '', '', 'NOS', 'PER_PIECE', 300, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 110, null, '4"', '', '', '', 'NOS', 'PER_PIECE', 380, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 125, null, '5"', '', '', '', 'NOS', 'PER_PIECE', 620, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 140, null, '5.5"', '', '', '', 'NOS', 'PER_PIECE', 750, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Coupler', 160, null, '6"', '', '', '', 'NOS', 'PER_PIECE', 912, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 63, null, '2"', '', '', '', 'NOS', 'PER_PIECE', 260, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 75, null, '2.5"', '', '', '', 'NOS', 'PER_PIECE', 408, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 90, null, '3"', '', '', '', 'NOS', 'PER_PIECE', 700, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 110, null, '4"', '', '', '', 'NOS', 'PER_PIECE', 860, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 125, null, '5"', '', '', '', 'NOS', 'PER_PIECE', 1500, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 140, null, '5.5"', '', '', '', 'NOS', 'PER_PIECE', 1750, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 90', 160, null, '6"', '', '', '', 'NOS', 'PER_PIECE', 2900, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 63, null, '2"', '', '', '', 'NOS', 'PER_PIECE', 480, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 75, null, '2.5"', '', '', '', 'NOS', 'PER_PIECE', 580, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 90, null, '3"', '', '', '', 'NOS', 'PER_PIECE', 900, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Elbow 45', 110, null, '4"', '', '', '', 'NOS', 'PER_PIECE', 1188, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 63, null, '2"', '', '', '', 'NOS', 'PER_PIECE', 130, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 75, null, '2.5"', '', '', '', 'NOS', 'PER_PIECE', 220, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 90, null, '3"', '', '', '', 'NOS', 'PER_PIECE', 322, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Stub End', 110, null, '4"', '', '', '', 'NOS', 'PER_PIECE', 492, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 63, null, '2"', '', '', '', 'NOS', 'PER_PIECE', 230, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 75, null, '2.5"', '', '', '', 'NOS', 'PER_PIECE', 310, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 90, null, '3"', '', '', '', 'NOS', 'PER_PIECE', 420, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'End Cap', 110, null, '4"', '', '', '', 'NOS', 'PER_PIECE', 570, '', '', 'Electrofusion Fittings PL 12.06.2026'),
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
