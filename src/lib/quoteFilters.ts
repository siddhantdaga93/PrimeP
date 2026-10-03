// Narrowing the quote archive down to what a rep is actually looking for.
//
// Pure and free of the Supabase client on purpose (same reasoning as
// quotePayload.ts): this is the part worth unit-testing, and importing the
// client would drag a websocket runtime into the test process for no benefit.
//
// Everything here filters rows already loaded in the browser. Only the text
// search hits the database, because it can match quotes beyond the loaded page;
// these narrow what is already on screen, so they stay instant.

/**
 * The subset of a quote these filters read. Declared structurally rather than
 * importing QuoteSummary so this module owes nothing to the repo layer — any
 * row carrying these fields can be filtered.
 */
export type FilterableQuote = {
  company: string;
  status: string;
  customerName: string;
  /** The contact person, used when there is no company name. */
  contactName?: string;
  createdBy: string;
  createdAt: string;
  grandTotal: number;
  /** null/absent = issued before the choice existed, which counts as a quotation. */
  documentType?: string | null;
};

export type DatePeriod = "all" | "7d" | "30d" | "90d" | "fy";
export type SortKey = "newest" | "oldest" | "value-desc" | "value-asc";

/**
 * Every "pick" filter takes several values at once — RIYA *and* VIKAS, won
 * *or* bidding — and an empty list means "not filtering on this". Date and
 * sort stay single: a period is one range, and a list sorts one way.
 */
export type QuoteFilters = {
  rep: string[];
  company: string[];
  customer: string[];
  status: string[];
  /** "quotation" and/or "proforma"; a quote with no type counts as a quotation. */
  type: string[];
  period: DatePeriod;
  sort: SortKey;
};

export const NO_FILTERS: QuoteFilters = {
  rep: [],
  company: [],
  customer: [],
  status: [],
  type: [],
  period: "all",
  sort: "newest",
};

export const PERIOD_OPTIONS: { value: DatePeriod; label: string }[] = [
  { value: "all", label: "Any date" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "fy", label: "This financial year" },
];

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "value-desc", label: "Highest value" },
  { value: "value-asc", label: "Lowest value" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Start of the current Indian financial year (1 April).
 *
 * Matches how next_quote_number labels a quote — a rep filtering "this
 * financial year" and a quote numbered "PPF /64/2026-27" must agree on where
 * the year starts, or the count on screen contradicts the numbering.
 */
export function financialYearStart(now: Date): Date {
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return new Date(year, 3, 1);
}

/** The earliest createdAt a period admits, or null when it admits everything. */
export function periodCutoff(period: DatePeriod, now: Date): Date | null {
  switch (period) {
    case "7d":
      return new Date(now.getTime() - 7 * DAY_MS);
    case "30d":
      return new Date(now.getTime() - 30 * DAY_MS);
    case "90d":
      return new Date(now.getTime() - 90 * DAY_MS);
    case "fy":
      return financialYearStart(now);
    default:
      return null;
  }
}

/** How many filters are narrowing the list — drives the "Clear" affordance. */
export function activeFilterCount(f: QuoteFilters): number {
  let n = 0;
  if (f.rep.length) n += 1;
  if (f.company.length) n += 1;
  if (f.customer.length) n += 1;
  if (f.status.length) n += 1;
  if (f.type.length) n += 1;
  if (f.period !== "all") n += 1;
  return n; // sort deliberately excluded: ordering hides nothing
}

/**
 * A customer name as the filter compares it: capitals, single spaces. Older
 * quotes were saved before names were forced to capitals, so the same firm
 * turns up as "Amar Fibro" and "AMAR FIBRO" — without this they were two
 * separate entries in the dropdown, each finding only half the quotes. The
 * printed quote shows names in capitals anyway.
 */
export function customerLabel(r: { customerName: string; contactName?: string }): string {
  return r.customerName.trim() || (r.contactName ?? "").trim();
}

export function customerKey(name: string): string {
  return name.replace(/\s+/g, " ").trim().toUpperCase();
}

/** Customer names present in the loaded rows, as customerKey, deduped and sorted. */
export function distinctCustomers(rows: FilterableQuote[]): string[] {
  const seen = new Set<string>();
  for (const r of rows) {
    const name = customerKey(customerLabel(r));
    if (name) seen.add(name);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

function compare(a: FilterableQuote, b: FilterableQuote, sort: SortKey): number {
  switch (sort) {
    case "oldest":
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    case "value-desc":
      return b.grandTotal - a.grandTotal;
    case "value-asc":
      return a.grandTotal - b.grandTotal;
    default:
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  }
}

/**
 * Apply every filter, then sort. Returns a new array — the caller's rows are
 * never reordered in place, since the unfiltered list is still the source of
 * the "N of M" count and of the customer dropdown.
 */
export function applyQuoteFilters<T extends FilterableQuote>(
  rows: T[],
  f: QuoteFilters,
  now: Date = new Date()
): T[] {
  const cutoff = periodCutoff(f.period, now);
  const out = rows.filter((r) => {
    if (f.rep.length && !f.rep.includes(r.createdBy)) return false;
    if (f.company.length && !f.company.includes(r.company)) return false;
    if (f.customer.length && !f.customer.includes(customerKey(customerLabel(r)))) return false;
    if (f.status.length && !f.status.includes(r.status)) return false;
    if (f.type.length && !f.type.includes(r.documentType ?? "quotation")) return false;
    if (cutoff) {
      const at = Date.parse(r.createdAt);
      // An unparseable date is kept rather than dropped: a row that can't be
      // dated is still a real quote, and silently hiding it would be worse
      // than showing it slightly out of place.
      if (Number.isFinite(at) && at < cutoff.getTime()) return false;
    }
    return true;
  });
  return out.sort((a, b) => compare(a, b, f.sort));
}
