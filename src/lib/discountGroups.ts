// Grouping for the "Discount by category" panel — a level up from
// lineFilters.ts's distinctLineCategories: that one groups strictly by
// `category` for the Line items filter, which is exactly right there (a
// custom line's real category is CUSTOM_SECTION_ID, and the filter checkbox
// list is about narrowing a long table, not about pricing policy).
//
// Here it's wrong: every custom/trading line shares that one CUSTOM category
// regardless of what it actually is, so a rep who quotes both an FRP item and
// a PPC item saw them lumped into one "Custom / additional items" bucket with
// one shared discount — setting it for one silently re-priced the other.
// Custom lines are grouped instead by the first word of their own
// description, so "FRP ..." and "PPC ..." lines land in their own buckets.
// Catalogue lines are untouched: they keep grouping by their real category,
// same as the Line items filter.
export type DiscountableLine = {
  category: string;
  description: string;
  isCustom: boolean;
};

export type DiscountGroup = {
  /** Stored in discountByCategory/markupByCategory — a real category string
   * for a catalogue line, or "CUSTOM:<WORD>" for a custom-line bucket. */
  key: string;
  label: string;
  count: number;
};

export const OTHER_CUSTOM_LABEL = "Other custom items";
const CUSTOM_PREFIX = "CUSTOM:";

function firstWordKey(description: string): string {
  // The first token that STARTS with a letter — a leading size ("20mm FRP
  // Pipe") is skipped rather than becoming its own meaningless bucket, since
  // many unrelated custom lines could share the same leading size.
  const word = description
    .trim()
    .split(/\s+/)
    .find((w) => /^[a-zA-Z]/.test(w));
  if (!word) return OTHER_CUSTOM_LABEL;
  const cleaned = word.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return cleaned || OTHER_CUSTOM_LABEL;
}

/**
 * The bucket a line's category-level discount/markup is set from and applied
 * to. A catalogue line's real category. A custom/trading line has no
 * meaningful category of its own to group by, so its first word stands in
 * for one — "FRP FLANGE 100MM" and "FRP ELBOW" share a bucket, "PPC VALVE"
 * gets its own. A blank or number-only first word (a line not yet typed
 * into) falls into one shared "Other custom items" bucket rather than each
 * reading as its own one-line group.
 */
export function discountGroupKey(line: DiscountableLine): string {
  if (!line.isCustom) return line.category;
  return CUSTOM_PREFIX + firstWordKey(line.description);
}

function discountGroupLabel(key: string): string {
  if (!key.startsWith(CUSTOM_PREFIX)) return key; // caller substitutes the real category label
  const word = key.slice(CUSTOM_PREFIX.length);
  return word === OTHER_CUSTOM_LABEL ? OTHER_CUSTOM_LABEL : `Custom: ${word}`;
}

/**
 * Groups present in the quote's *current* lines, deduped, counted and sorted
 * by label — recomputed from `lines` on every call, same reasoning as
 * distinctLineCategories in lineFilters.ts.
 */
export function distinctDiscountGroups(
  lines: DiscountableLine[],
  categoryListLabel: (category: string) => string
): DiscountGroup[] {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const key = discountGroupKey(line);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([key, count]) => ({
      key,
      label: key.startsWith(CUSTOM_PREFIX) ? discountGroupLabel(key) : categoryListLabel(key),
      count,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
