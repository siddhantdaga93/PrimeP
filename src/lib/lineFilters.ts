// Narrowing the Line items table down to what a rep is actually looking for.
//
// Pure, same shape as quoteFilters.ts (that file narrows the quote archive;
// this one narrows one quote's own lines) — a structural type rather than
// importing LineItem, so this module owes nothing to the reducer's shape, and
// a pure filter+dedupe function that never mutates or reorders its input.
//
// Display-only, deliberately: this never becomes the quote's own line order.
// LinesTable renders whatever applyLineFilters returns, but every other
// consumer of the quote (totals, print, save, the draft) keeps reading the
// full, untouched line list — so a rep filtering the table down to "Elbow"
// can never accidentally hide a line from the printed quote or the total.

/**
 * The subset of a line these filters read. Declared structurally, same
 * reasoning as FilterableQuote in quoteFilters.ts.
 */
export type FilterableLine = {
  id: string;
  category: string;
  description: string;
};

/**
 * `categories` empty means "every category" (nothing is being filtered on
 * it) — never a set that matches nothing. `search` "" means "not searching."
 */
export type LineFilters = {
  categories: string[];
  search: string;
};

export const NO_LINE_FILTERS: LineFilters = {
  categories: [],
  search: "",
};

export type CategoryOption = {
  key: string;
  label: string;
  /** How many of the quote's current lines carry this category. */
  count: number;
};

/** How many filter dimensions are narrowing the view — drives "Clear (N)". */
export function activeLineFilterCount(f: LineFilters): number {
  let n = 0;
  if (f.categories.length > 0) n += 1;
  if (f.search.trim()) n += 1;
  return n;
}

/**
 * Categories present in the quote's *current* lines, deduped, counted and
 * sorted by label — never the full ~30-category catalogue. Recomputed from
 * `lines` on every call, so a category whose last line was just deleted
 * disappears from the list on its own; a filter that still names it simply
 * stops matching anything, rather than the picker showing a checkbox for a
 * category no longer in the quote.
 */
export function distinctLineCategories(
  lines: FilterableLine[],
  categoryLabel: (category: string) => string
): CategoryOption[] {
  const counts = new Map<string, number>();
  for (const line of lines) {
    counts.set(line.category, (counts.get(line.category) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([key, count]) => ({ key, label: categoryLabel(key), count }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Apply every filter. Returns a new array in the same order as `lines` —
 * filtering never reorders anything; Sort by (a real, one-time mutation of
 * the quote's own line order) is a separate, unrelated mechanism.
 */
export function applyLineFilters<T extends FilterableLine>(
  lines: T[],
  f: LineFilters
): T[] {
  const search = f.search.trim().toLowerCase();
  const categories = f.categories.length > 0 ? new Set(f.categories) : null;
  return lines.filter((line) => {
    if (categories && !categories.has(line.category)) return false;
    // A plain substring match, not a regex — a rep searching for
    // `3/4" (20mm)` or `2x1-1/2"` must match that text literally, not have it
    // interpreted as a pattern.
    if (search && !line.description.toLowerCase().includes(search)) return false;
    return true;
  });
}
