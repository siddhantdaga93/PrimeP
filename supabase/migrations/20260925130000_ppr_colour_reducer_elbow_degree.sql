-- Three PPR corrections from the owner reviewing the source price list directly:
--
-- 1. PPR Single Layer and PPR Aqua Triple Layer never had a Colour pick — only
--    PPR Thermo FR did. The source price list shows every PPR pipe family in
--    Green and Blue at the same price, so give these two the same Green/Blue
--    split PPR Thermo FR already has.
-- 2. PPR Fitting's and HDPE Electrofusion Fitting's "Elbow 90"/"Elbow 45" are
--    missing the degree mark both source sheets print ("ELBOW 90°"/"ELBOW
--    45°") — two separate ranges, each with its own rows, both fixed the
--    same way.
-- 3. PPR Reducing Fitting's Reducing Socket is missing 160 x 110mm (2130) —
--    present in the source, absent from our data.

delete from public.products
where category = 'PPR'
  and product_family in ('PPR Single Layer', 'PPR Aqua Triple Layer')
  and joint = '';

insert into public.products
  (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source)
values
  ('PPR', 'PPR Aqua Triple Layer', 20, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 133, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 20, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 133, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 20, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 155, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 20, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 155, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 25, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 207, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 25, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 207, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 25, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 239, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 25, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 239, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 32, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 333, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 32, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 333, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 32, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 391, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 32, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 391, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 40, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 371, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 40, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 371, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 40, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 518, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 40, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 518, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 40, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 604, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 40, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 604, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 50, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 574, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 50, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 574, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 50, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 809, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 50, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 809, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 50, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 936, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 50, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 936, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 63, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 909, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 63, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 909, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 63, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 1269, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 63, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 1269, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 63, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 1485, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 63, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 1485, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 75, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 1269, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 75, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 1269, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 75, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 1809, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 75, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 1809, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 75, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 2106, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 75, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 2106, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 90, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 1827, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 90, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 1827, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 90, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 2583, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 90, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 2583, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 90, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 3024, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 90, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 3024, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 110, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 2709, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 110, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 2709, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 110, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 3870, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 110, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 3870, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 110, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 4509, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 110, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 4509, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 160, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 5742, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 160, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 5742, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 160, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 8136, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 160, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 8136, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 160, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 9540, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 160, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 9540, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 200, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 9077, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 200, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 9077, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 200, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 12975, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 200, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 12975, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 250, null, '', 'PN6/SDR11', 'Green', '', 'MTR', 'PER_METER', 10010, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 250, null, '', 'PN6/SDR11', 'Blue', '', 'MTR', 'PER_METER', 10010, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 250, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 14208, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 250, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 14208, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 250, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 20311, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 250, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 20311, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 315, null, '', 'PN6/SDR11', 'Green', '', 'MTR', 'PER_METER', 16078, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 315, null, '', 'PN6/SDR11', 'Blue', '', 'MTR', 'PER_METER', 16078, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 315, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 22585, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 315, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 22585, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 315, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 20311, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Aqua Triple Layer', 315, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 20311, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 20, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 126, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 20, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 126, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 20, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 146, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 20, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 146, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 25, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 192, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 25, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 192, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 25, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 226, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 25, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 226, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 32, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 315, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 32, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 315, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 32, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 369, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 32, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 369, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 40, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 350, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 40, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 350, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 40, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 489, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 40, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 489, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 40, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 570, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 40, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 570, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 50, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 542, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 50, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 542, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 50, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 762, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 50, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 762, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 50, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 884, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 50, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 884, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 63, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 859, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 63, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 859, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 63, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 1199, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 63, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 1199, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 63, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 1403, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 63, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 1403, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 75, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 1199, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 75, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 1199, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 75, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 1709, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 75, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 1709, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 75, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 1989, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 75, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 1989, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 90, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 1726, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 90, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 1726, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 90, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 2440, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 90, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 2440, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 90, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 2856, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 90, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 2856, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 110, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 2559, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 110, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 2559, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 110, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 3655, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 110, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 3655, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 110, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 4259, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 110, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 4259, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 160, null, '', 'PN10/SDR11', 'Green', '', 'MTR', 'PER_METER', 5423, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 160, null, '', 'PN10/SDR11', 'Blue', '', 'MTR', 'PER_METER', 5423, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 160, null, '', 'PN16/SDR7.4', 'Green', '', 'MTR', 'PER_METER', 7684, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 160, null, '', 'PN16/SDR7.4', 'Blue', '', 'MTR', 'PER_METER', 7684, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 160, null, '', 'PN20/SDR6', 'Green', '', 'MTR', 'PER_METER', 9010, '', '', 'PPR PL 01.08.2023'),
  ('PPR', 'PPR Single Layer', 160, null, '', 'PN20/SDR6', 'Blue', '', 'MTR', 'PER_METER', 9010, '', '', 'PPR PL 01.08.2023');

update public.products set product_family = 'Elbow 90°'
where category = 'PPR_FITTING' and product_family = 'Elbow 90';

update public.products set product_family = 'Elbow 45°'
where category = 'PPR_FITTING' and product_family = 'Elbow 45';

update public.products set product_family = 'Elbow 90°'
where category = 'HDPE_EF_FITTING' and product_family = 'Elbow 90';

update public.products set product_family = 'Elbow 45°'
where category = 'HDPE_EF_FITTING' and product_family = 'Elbow 45';

insert into public.products
  (category, product_family, size_mm, od_mm, size_inch, spec, joint, standard, unit, price_unit_basis, list_price, packet, box, source)
values
  ('PPR_REDUCING', 'Reducing Socket', 0, null, '160 x 110mm', '', '', '', 'NOS', 'PER_PIECE', 2130, '', '', 'PPR PL 01.08.2023');
