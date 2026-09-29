-- Correction to 20261002100000_quote_number_start.sql: the numbers given
-- (PPF 467, RISHI 337, PTEL 62) are the NEXT numbers to issue, not the last
-- used. The starting point holds the last number already used, so one lower.
--
-- Safe to apply now: it only lowers the starting point, and the highest number
-- stored in the app still wins (PPF 466, PTEL 61, RISHI 335 at the time of
-- writing), so nothing already issued can be repeated.

update public.quote_number_start set last_used = 466 where company = 'PPF'   and fy = '2026-27';
update public.quote_number_start set last_used = 336 where company = 'RISHI' and fy = '2026-27';
update public.quote_number_start set last_used = 61  where company = 'PTEL'  and fy = '2026-27';
