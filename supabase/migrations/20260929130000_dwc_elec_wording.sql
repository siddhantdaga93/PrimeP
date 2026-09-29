-- Two small wording fixes for DWC Electrical Pipe, from the owner reviewing a
-- printed quote directly:
--
-- 1. The printed line read "DWC ELECTRICAL PIPE ID ..." -- the category
--    picker should keep saying "Electrical" (it's how a rep tells this apart
--    from plain DWC_DRAIN in the dropdown), but the customer-facing line
--    itself is meant to read "DWC PIPE ID ... OD ...", same shortening
--    DWC_DRAIN's own ProductFamily already had. Category and dropdown label
--    (categoryConfig.ts) are untouched -- this only changes the row's stored
--    ProductFamily text, which is what actually prints.
-- 2. "IS 16025 PT 24" -> "IS 16025 Part 24" -- "PT 24" was an abbreviation of
--    the standard's Part 24, not how it's meant to read on a quote.

update public.products
set product_family = 'DWC Pipe'
where category = 'DWC_ELEC' and product_family = 'DWC Electrical Pipe';

update public.products
set standard = 'IS 16025 Part 24'
where category = 'DWC_ELEC' and standard = 'IS 16025 PT 24';
