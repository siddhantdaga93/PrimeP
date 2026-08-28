-- Correct product naming, joint wording, and missing size units across the
-- Prime-manufactured catalogue.
--
-- Spectra's traded-stock categories are deliberately untouched here — a
-- separate decision, reviewed and confirmed with the business owner as
-- out of scope for this pass. Every update below is scoped by category AND
-- the exact old value, so a row that doesn't match precisely is left alone
-- rather than guessed at.

-- HDPE: bare grade codes ("PE100"/"PE80") gave no indication the row was a
-- pipe at all once the description prints without a section header to sit
-- under.
update public.products set product_family = 'HDPE Pipe PE100'
  where category = 'HDPE' and product_family = 'PE100';
update public.products set product_family = 'HDPE Pipe PE80'
  where category = 'HDPE' and product_family = 'PE80';

-- PVC Agri: "Agri" is internal classification, not how the product is quoted.
update public.products set product_family = 'PVC Pipe'
  where category = 'PVC_AGRI' and product_family = 'PVC Agri';

-- PVC Agri: the one Ring row's spec already said "Ring" — the 49 Pasting rows
-- never said "Pasting" at all, so the same distinction was invisible on the
-- majority of the category. Made symmetric, and spelled out in full per the
-- agreed wording ("Pasting Type" / "Ring Fit", not the bare word).
update public.products set spec = spec || ' Pasting Type'
  where category = 'PVC_AGRI' and spec in ('10KG', '2.5KG', '4KG', '6KG');
update public.products set spec = '6KG Ring Fit'
  where category = 'PVC_AGRI' and spec = '6KG Ring';

-- UGD (foam core and solid wall): same "Pasting"/"Ring" -> full wording.
update public.products set spec = replace(spec, ' Pasting', ' Pasting Type')
  where category in ('UGD_FOAM', 'UGD_SOLID') and spec like '% Pasting';
update public.products set spec = replace(spec, ' Ring', ' Ring Fit')
  where category in ('UGD_FOAM', 'UGD_SOLID') and spec like '% Ring';

-- UGD: "uPVC" -> "PVC-U" is a deliberate rename for these two categories only.
-- Casing and ASTM keep "uPVC" — a per-category choice, not a global one.
update public.products set product_family = 'PVC-U UGD Foam Core Drain Pipe'
  where category = 'UGD_FOAM' and product_family = 'uPVC UGD Foam Core';
update public.products set product_family = 'PVC-U UGD Solid Wall Drain Pipe'
  where category = 'UGD_SOLID' and product_family = 'uPVC UGD Solid Wall';

-- ASTM: dropping "ASTM D" from the family name since the standard itself
-- ("ASTM D1785") now prints at the end of the line for the first time — kept
-- once, not twice.
update public.products set product_family = 'uPVC Pipe Lead Free'
  where category = 'ASTM' and product_family = 'uPVC ASTM D Lead Free';
update public.products set standard = 'ASTM D1785'
  where category = 'ASTM' and standard = 'ASTM-D';

-- MDPE Saddle: "Mechanical" and the nut/bolt/O-ring detail are catalogue
-- housekeeping, not something a customer needs read out on every line.
update public.products
  set product_family = 'PP Service Saddle'
  where category = 'MDPE_SADDLE'
    and product_family = 'PP SERVICE SADDLE Mechanical with Nut, Bolt & O-Rings';

-- MDPE Saddle + PP Compression Fitting: the leading size number had no unit
-- ("40 X 1/2"", "... 20 x 1/2""), unlike every comparable compound size
-- elsewhere in the catalogue ("110 x 40/50mm" etc). Lower-cased "X" to match
-- the "x" convention used everywhere else too.
update public.products
  set size_inch = regexp_replace(size_inch, '^(\d+) X ', '\1mm x ')
  where category = 'MDPE_SADDLE' and size_inch ~ '^\d+ X ';
update public.products
  set size_inch = replace(size_inch, ' 20 x 1/2"', ' 20mm x 1/2"')
  where category = 'PP_COMP_FITTING' and size_inch like '% 20 x 1/2"';

-- Standard reference numbers: spaced consistently ("IS 4984", not "IS4984")
-- across every category that already had one on file, now that
-- defaultDescription() prints this column for the first time (it existed
-- since the initial schema but nothing ever read it).
--
-- PPH's existing "DIN8077/ISO15494" value is deliberately left untouched and
-- unspaced here — it predates this feature, hasn't been confirmed correct,
-- and is explicitly excluded from printing until it is (see the comment in
-- defaultDescription(), quoteReducer.ts).
update public.products set standard = 'IS 4984'    where category = 'HDPE'      and standard = 'IS4984';
update public.products set standard = 'IS 4985'    where category = 'PVC_AGRI'  and standard = 'IS4985';
update public.products set standard = 'IS 16098-2' where category = 'UGD_FOAM'  and standard = 'IS16098-2';
update public.products set standard = 'IS 15328'   where category = 'UGD_SOLID' and standard = 'IS15328';
update public.products set standard = 'ISO 4427'   where category = 'MDPE_PIPE' and standard = 'ISO4427';
update public.products set standard = 'IS 16098'   where category = 'DWC_DRAIN' and standard = 'IS16098';
