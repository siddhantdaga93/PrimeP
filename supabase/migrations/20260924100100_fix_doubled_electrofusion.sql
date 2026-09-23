-- Five saved quote lines read "HDPE Electrofusion Electrofusion …": the
-- category prefix "HDPE Electrofusion" was joined onto product families that
-- already start with "Electrofusion" (fixed in defaultDescription). These are
-- all of them — checked with a doubled-word search over every saved line:
--   PPF /122/2026/27     lines 1, 3, 4, 5  (Electrofusion Reducer)
--   RPPL /313/2026/2027  line 4            (Electrofusion Saddle)
--
-- Wording only. Prices, quantities and everything else on these lines are
-- untouched.

update public.quote_lines
set description = replace(description, 'HDPE Electrofusion Electrofusion ', 'HDPE Electrofusion ')
where description like 'HDPE Electrofusion Electrofusion %';
