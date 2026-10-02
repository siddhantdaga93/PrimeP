// Splitting a long list into pages.
//
// Pure and list-agnostic (it takes rows, not quotes) so the arithmetic — which
// is where paging bugs live: the last page, an empty list, a page that no
// longer exists after a delete — is testable on its own.

/** Rows per page. Enough to scan in one screenful without hunting. */
export const PAGE_SIZE = 20;

export function pageCount(total: number, perPage: number = PAGE_SIZE): number {
  // Always at least one page, so an empty list still has a page 1 to show its
  // "nothing here" message on, rather than page 1 of 0.
  return Math.max(1, Math.ceil(total / perPage));
}

/**
 * The page actually shown, given one that may no longer exist — the rep was on
 * the last page and deleted its only row, or narrowed a filter. Pulls back to
 * the nearest real page instead of showing a blank table.
 */
export function clampPage(page: number, total: number, perPage: number = PAGE_SIZE): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.floor(page)), pageCount(total, perPage));
}

/** The rows belonging on `page`. */
export function pageSlice<T>(rows: T[], page: number, perPage: number = PAGE_SIZE): T[] {
  const safe = clampPage(page, rows.length, perPage);
  const start = (safe - 1) * perPage;
  return rows.slice(start, start + perPage);
}

/** "1–20 of 137" — which rows these are, in the rep's terms (1-based, inclusive). */
export function pageRangeLabel(
  page: number,
  total: number,
  perPage: number = PAGE_SIZE
): string {
  if (total === 0) return "0 of 0";
  const safe = clampPage(page, total, perPage);
  const first = (safe - 1) * perPage + 1;
  const last = Math.min(total, safe * perPage);
  return `${first}–${last} of ${total}`;
}

/** A gap in the page numbers, standing in for pages too far away to list. */
export const GAP = "gap" as const;
export type PageToken = number | typeof GAP;

/**
 * The page buttons to show: the first two and last two pages, the current one
 * with a step either side, and a gap wherever pages are left out.
 *
 *   1 2 … 11 [12] 13 … 23 24      (at most eight numbers and two gaps)
 *
 * The usual pattern for a long list: the ends stay one click away, and the
 * middle shows only where the rep is. Five pages or fewer are all listed. A gap
 * is only used for two or more pages; one missing page is shown instead,
 * because "…" would be no shorter and would hide a place to click.
 */
export function pageNumbers(current: number, total: number): PageToken[] {
  const safe = clampPage(current, total, 1);
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);

  const shown = new Set<number>([1, 2, total - 1, total, safe - 1, safe, safe + 1]);
  const pages = [...shown].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);

  const tokens: PageToken[] = [];
  pages.forEach((p, i) => {
    const prev = pages[i - 1];
    if (prev !== undefined) {
      if (p - prev === 2) tokens.push(prev + 1); // one page missing: show it
      else if (p - prev > 2) tokens.push(GAP);
    }
    tokens.push(p);
  });
  return tokens;
}
