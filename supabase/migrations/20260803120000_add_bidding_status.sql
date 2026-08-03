-- Add 'bidding' to the quote status lifecycle.
--
-- Sits between 'sent' and won/lost: the quote is out with the customer and
-- actively in a tender/negotiation, which reps were previously having to track
-- outside the app because 'sent' covers both "posted and waiting" and "we're in
-- the running".
--
-- The original constraint was declared inline, so it carries Postgres's
-- auto-generated name. Dropping it if-exists keeps this migration replayable.

alter table public.quotes
  drop constraint if exists quotes_status_check;

alter table public.quotes
  add constraint quotes_status_check
  check (status in ('draft', 'sent', 'bidding', 'won', 'lost'));
