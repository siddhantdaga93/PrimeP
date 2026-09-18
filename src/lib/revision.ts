// Revising an archived quote.
//
// A rep opens a past quote, presses Revise, and re-issues it: the quote number
// picks up a REVISED marker, the date moves to today, and it's filed as a new
// archive record so the original stays exactly as it went out.
//
// Revising something already marked REVISED only moves the date. That's both
// what reps asked for ("if the revision keeps happening then just keep updating
// the date") and what the database requires: a second pass would otherwise
// produce the same "… REVISED" string twice and collide with
// quotes_number_unique.
//
// Pure on purpose — no React, no Supabase — so the rules are testable on their own.

export const REVISED_MARKER = "REVISED";

/** True if this quote number is already marked as a revision. */
export function isRevision(quoteNumber: string): boolean {
  return new RegExp(`\\b${REVISED_MARKER}\\s*$`, "i").test(quoteNumber.trim());
}

export type Revision = {
  quoteNumber: string;
  date: string;
  /**
   * True when this should become a new archive record, leaving the quote it was
   * revised from untouched. False means update the existing record in place.
   */
  detach: boolean;
};

/**
 * Work out what a quote becomes when revised.
 *
 * `today` is passed in rather than read from the clock so callers control the
 * format (the printed quote uses dd.mm.yyyy) and tests stay deterministic.
 */
export function reviseQuote(quoteNumber: string, today: string): Revision {
  const trimmed = quoteNumber.trim();

  if (isRevision(trimmed)) {
    return { quoteNumber: trimmed, date: today, detach: false };
  }

  return {
    // `.trim()` covers an unnumbered quote, which would otherwise gain a
    // leading space before the marker.
    quoteNumber: `${trimmed} ${REVISED_MARKER}`.trim(),
    date: today,
    detach: true,
  };
}

/**
 * Whether Revise should be offered at all.
 *
 * A revision is a re-issue on a later day — that's what the REVISED marker and
 * the new date tell the customer. A quote dated today is still the same day's
 * quote, so changing it is plain editing (saved over the same record), never a
 * revision. Dates are compared as the dd.mm.yyyy text the quote prints; an
 * unreadable or blank date can't be shown to be today, so Revise stays on offer.
 */
export function canRevise(quoteDate: string, today: string): boolean {
  return quoteDate.trim() !== today.trim();
}
