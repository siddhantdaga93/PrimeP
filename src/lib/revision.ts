// Revising an archived quote.
//
// A rep opens a past quote, presses Revise, and re-issues it dated today. Every
// revision is filed as a new archive record, so the original and each earlier
// revision stay exactly as they went out — customers often ask for changes
// several times over.
//
// In the archive each revision needs its own number (quotes_number_unique), so
// they run "… REVISED", "… REVISED 2", "… REVISED 3". The customer only ever
// sees "… REVISED" and the new date (printedQuoteNumber).
//
// Pure on purpose — no React, no Supabase — so the rules are testable on their own.

export const REVISED_MARKER = "REVISED";

const REVISION_SUFFIX = new RegExp(`\\s*\\b${REVISED_MARKER}(?:\\s+(\\d+))?\\s*$`, "i");

/** True if this quote number is already marked as a revision. */
export function isRevision(quoteNumber: string): boolean {
  return REVISION_SUFFIX.test(quoteNumber.trim());
}

/** The quote number a revision was made from: "X REVISED 3" -> "X". */
export function revisionBase(quoteNumber: string): string {
  return quoteNumber.trim().replace(REVISION_SUFFIX, "").trim();
}

/** Which revision a number is: 0 = the original, 1 = "REVISED", n = "REVISED n". */
export function revisionIndex(quoteNumber: string): number {
  const m = quoteNumber.trim().match(REVISION_SUFFIX);
  if (!m) return 0;
  return m[1] ? Number(m[1]) : 1;
}

/**
 * The number as printed for the customer: every revision reads "REVISED",
 * without the archive's running count.
 */
export function printedQuoteNumber(quoteNumber: string): string {
  const trimmed = quoteNumber.trim();
  if (!isRevision(trimmed)) return trimmed;
  return `${revisionBase(trimmed)} ${REVISED_MARKER}`.trim();
}

export type Revision = { quoteNumber: string; date: string };

/**
 * Work out what a quote becomes when revised: the next unused revision of its
 * original number, dated today.
 *
 * `taken` is every quote number already in the archive for that original (or
 * any superset — others are ignored). If it couldn't be fetched, pass [] and
 * the next number after this one is used; the database still refuses a
 * duplicate, and the rep is told to change the number.
 *
 * `today` is passed in rather than read from the clock so callers control the
 * format (the printed quote uses dd.mm.yyyy) and tests stay deterministic.
 */
export function reviseQuote(quoteNumber: string, today: string, taken: string[] = []): Revision {
  const base = revisionBase(quoteNumber);
  const key = base.toLowerCase();
  let highest = revisionIndex(quoteNumber);
  for (const n of taken) {
    if (revisionBase(n).toLowerCase() === key) highest = Math.max(highest, revisionIndex(n));
  }
  const next = highest + 1;
  const marker = next === 1 ? REVISED_MARKER : `${REVISED_MARKER} ${next}`;
  // `.trim()` covers an unnumbered quote, which would otherwise gain a
  // leading space before the marker.
  return { quoteNumber: `${base} ${marker}`.trim(), date: today };
}
