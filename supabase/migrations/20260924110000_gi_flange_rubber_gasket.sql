-- GI Flange and Rubber Gasket, from their price lists, flattened: one row per
-- size x thickness.
--
-- GI Flange (zinc coated): the sheet prices thickness in pairs — "9/10" and
-- "11/12" — but they are four thicknesses a customer can be quoted, so each
-- gets its own row (9 and 10 at the 9/10 price, 11 and 12 at the 11/12
-- price). 160MM comes in 9/10 only. Thickness is in `spec`; the line prints
-- "GI FLANGE 32MM THICKNESS 9 ZINC COATING" (defaultDescription).
--
-- Rubber Gasket (HSN 4016), 3mm thick: picked by size; OD then ID print on
-- the line — "RUBBER GASKET 50MM OD 85MM ID 45MM THICKNESS 3MM". OD goes in
-- od_mm (as for DWC/HDPE PLB), ID in `spec` and the thickness in `joint`,
-- the free text columns this category has no other use for.
--
-- New categories, so nothing existing can collide on products_identity_unique.

insert into public.products (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source) values
('GI_FLANGE', 'GI Flange', 32, null, '', '9', '', '', 'NOS', 'PER_PIECE', 390, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 32, null, '', '10', '', '', 'NOS', 'PER_PIECE', 390, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 32, null, '', '11', '', '', 'NOS', 'PER_PIECE', 480, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 32, null, '', '12', '', '', 'NOS', 'PER_PIECE', 480, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 40, null, '', '9', '', '', 'NOS', 'PER_PIECE', 450, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 40, null, '', '10', '', '', 'NOS', 'PER_PIECE', 450, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 40, null, '', '11', '', '', 'NOS', 'PER_PIECE', 540, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 40, null, '', '12', '', '', 'NOS', 'PER_PIECE', 540, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 50, null, '', '9', '', '', 'NOS', 'PER_PIECE', 540, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 50, null, '', '10', '', '', 'NOS', 'PER_PIECE', 540, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 50, null, '', '11', '', '', 'NOS', 'PER_PIECE', 660, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 50, null, '', '12', '', '', 'NOS', 'PER_PIECE', 660, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 63, null, '', '9', '', '', 'NOS', 'PER_PIECE', 720, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 63, null, '', '10', '', '', 'NOS', 'PER_PIECE', 720, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 63, null, '', '11', '', '', 'NOS', 'PER_PIECE', 840, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 63, null, '', '12', '', '', 'NOS', 'PER_PIECE', 840, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 75, null, '', '9', '', '', 'NOS', 'PER_PIECE', 960, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 75, null, '', '10', '', '', 'NOS', 'PER_PIECE', 960, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 75, null, '', '11', '', '', 'NOS', 'PER_PIECE', 1140, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 75, null, '', '12', '', '', 'NOS', 'PER_PIECE', 1140, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 90, null, '', '9', '', '', 'NOS', 'PER_PIECE', 1020, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 90, null, '', '10', '', '', 'NOS', 'PER_PIECE', 1020, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 90, null, '', '11', '', '', 'NOS', 'PER_PIECE', 1200, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 90, null, '', '12', '', '', 'NOS', 'PER_PIECE', 1200, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 110, null, '', '9', '', '', 'NOS', 'PER_PIECE', 1320, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 110, null, '', '10', '', '', 'NOS', 'PER_PIECE', 1320, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 110, null, '', '11', '', '', 'NOS', 'PER_PIECE', 1620, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 110, null, '', '12', '', '', 'NOS', 'PER_PIECE', 1620, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 160, null, '', '9', '', '', 'NOS', 'PER_PIECE', 1800, '', '', 'GI FLANGE PL'),
('GI_FLANGE', 'GI Flange', 160, null, '', '10', '', '', 'NOS', 'PER_PIECE', 1800, '', '', 'GI FLANGE PL'),
('RUBBER_GASKET', 'Rubber Gasket', 32, 66, '', '32mm', '3mm', '', 'NOS', 'PER_PIECE', 156, '', '', 'RUBBER GASKET PL (HSN 4016)'),
('RUBBER_GASKET', 'Rubber Gasket', 40, 72, '', '40mm', '3mm', '', 'NOS', 'PER_PIECE', 168, '', '', 'RUBBER GASKET PL (HSN 4016)'),
('RUBBER_GASKET', 'Rubber Gasket', 50, 85, '', '45mm', '3mm', '', 'NOS', 'PER_PIECE', 180, '', '', 'RUBBER GASKET PL (HSN 4016)'),
('RUBBER_GASKET', 'Rubber Gasket', 63, 97, '', '58mm', '3mm', '', 'NOS', 'PER_PIECE', 198, '', '', 'RUBBER GASKET PL (HSN 4016)'),
('RUBBER_GASKET', 'Rubber Gasket', 75, 109, '', '70mm', '3mm', '', 'NOS', 'PER_PIECE', 222, '', '', 'RUBBER GASKET PL (HSN 4016)'),
('RUBBER_GASKET', 'Rubber Gasket', 90, 132, '', '89mm', '3mm', '', 'NOS', 'PER_PIECE', 228, '', '', 'RUBBER GASKET PL (HSN 4016)'),
('RUBBER_GASKET', 'Rubber Gasket', 110, 152, '', '104mm', '3mm', '', 'NOS', 'PER_PIECE', 240, '', '', 'RUBBER GASKET PL (HSN 4016)'),
('RUBBER_GASKET', 'Rubber Gasket', 160, 216, '', '157mm', '3mm', '', 'NOS', 'PER_PIECE', 330, '', '', 'RUBBER GASKET PL (HSN 4016)');
