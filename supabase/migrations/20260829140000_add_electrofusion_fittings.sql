-- Add the Prime Electrofusion Fittings range (two new categories).
--
-- Verified against "PRIME ELECTROFUSION FITTINGS PRICE LIST AS ON
-- 12.06.2026": Electrofusion Saddle (with/without bottom clamp x 1/2"/3/4"
-- outlet), Tapping Saddle (20/25/32mm outlet), Coupler, Elbow 90, Elbow 45,
-- Stub End, End Cap — one flat item dropdown, matches HDPE_EF_FITTING in
-- categoryConfig.ts. Electrofusion Reducer is a genuine two-size fitting
-- (e.g. "160 x 140mm"), so it's its own category, HDPE_EF_REDUCER, same
-- descriptive-compound-string pattern as PPR_REDUCING.
--
-- The source table's smallest two mainline sizes (1/2"/20mm, 3/4"/25mm) are
-- blank for every item except Coupler's 20mm row — not fabricated here.
-- "Electrofusion Reducer Tee" is a column header on the source sheet with
-- every price blank — not added; add it once real prices exist.
--
-- Both new category codes are brand new, so this can't collide with the
-- products_identity_unique constraint on any existing row.

insert into public.products (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source) values
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'Without Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 150, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'Without Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 192, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'With Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 180, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 63, null, '2"', 'With Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 222, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'Without Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 170, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'Without Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 198, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'With Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 200, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 75, null, '2.5"', 'With Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 228, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'Without Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 190, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'Without Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 218, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'With Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 220, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 90, null, '3"', 'With Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 248, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'Without Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 210, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'Without Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 238, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'With Bottom Clamp 1/2" Outlet', '', '', 'NOS', 'PER_PIECE', 240, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_FITTING', 'Electrofusion Saddle', 110, null, '4"', 'With Bottom Clamp 3/4" Outlet', '', '', 'NOS', 'PER_PIECE', 268, '', '', 'Electrofusion Fittings PL 12.06.2026'),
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
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '75 x 63mm', '', '', '', 'NOS', 'PER_PIECE', 454, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '90 x 63mm', '', '', '', 'NOS', 'PER_PIECE', 620, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '90 x 75mm', '', '', '', 'NOS', 'PER_PIECE', 626, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '110 x 63mm', '', '', '', 'NOS', 'PER_PIECE', 766, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '110 x 75mm', '', '', '', 'NOS', 'PER_PIECE', 766, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '110 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 766, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '125 x 75mm', '', '', '', 'NOS', 'PER_PIECE', 1264, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '125 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 1296, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '125 x 110mm', '', '', '', 'NOS', 'PER_PIECE', 1296, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '140 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 1458, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '140 x 110mm', '', '', '', 'NOS', 'PER_PIECE', 1458, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '140 x 125mm', '', '', '', 'NOS', 'PER_PIECE', 1458, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '160 x 90mm', '', '', '', 'NOS', 'PER_PIECE', 1690, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '160 x 110mm', '', '', '', 'NOS', 'PER_PIECE', 1810, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '160 x 125mm', '', '', '', 'NOS', 'PER_PIECE', 1890, '', '', 'Electrofusion Fittings PL 12.06.2026'),
('HDPE_EF_REDUCER', 'Electrofusion Reducer', 0, null, '160 x 140mm', '', '', '', 'NOS', 'PER_PIECE', 1890, '', '', 'Electrofusion Fittings PL 12.06.2026');
