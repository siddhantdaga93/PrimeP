// Sequential quote numbering, remembered in localStorage (per device).
// The number is a free-text field so the rep can format it (e.g. "PP/25-26/014");
// we track the trailing integer to suggest the next one.

const KEY = "quoteCounterV1";

function getCounter(): number {
  try {
    const raw = localStorage.getItem(KEY);
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function setCounter(n: number): void {
  try {
    localStorage.setItem(KEY, String(n));
  } catch {
    /* ignore */
  }
}

/** The suggested next quote number (last used + 1), as a string. */
export function nextQuoteNumber(): string {
  return String(getCounter() + 1);
}

/** Record that a quote number was used, so the next suggestion advances past it. */
export function commitQuoteNumber(value: string): void {
  const m = value.match(/(\d+)\s*$/); // trailing integer, if any
  if (!m) return;
  const used = parseInt(m[1], 10);
  if (Number.isFinite(used) && used > getCounter()) setCounter(used);
}
