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
 * The page buttons to show: always the first and last page, always the current
 * one and its neighbours, with gaps for the rest.
 *
 * `1 … 5 [6] 7 … 24` rather than 24 buttons — the far pages are reachable but
 * don't crowd out the ones a rep is actually moving between.
 */
export function pageNumbers(current: number, total: number): PageToken[] {
  const safe = clampPage(current, total, 1);
  // Up to seven fit comfortably, and listing them all beats any gap: with a gap
  // the row would be no shorter, just harder to read.
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const tokens: PageToken[] = [1];
  let from = Math.max(2, Math.min(safe - 1, total - 3));
  let to = Math.min(total - 1, Math.max(safe + 1, 4));
  // A gap standing in for one page is worse than the page: "1 … 3" is wider
  // than "1 2 3" and reaches one place fewer. Absorb it at either end.
  if (from === 3) from = 2;
  if (to === total - 2) to = total - 1;

  if (from > 2) tokens.push(GAP);
  for (let p = from; p <= to; p++) tokens.push(p);
  if (to < total - 1) tokens.push(GAP);

  tokens.push(total);
  return tokens;
}
