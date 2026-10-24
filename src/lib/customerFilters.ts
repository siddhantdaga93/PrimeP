// Narrowing the customer list down to what a rep is looking for — the
// Customers screen's search box and filter chips.
//
// Pure, like quoteFilters.ts. The whole directory is already in the browser,
// so even the text search is local and instant.
import { compactName } from "./customerSearch";

/** The subset of a customer these filters read — any row with these fields works. */
export type FilterableCustomer = {
  customerNo: number | null;
  name: string;
  kindAttnName: string;
  address: string;
  city: string;
  state: string;
  mobile: string;
  gst: string;
  email: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  removedAt: string | null;
};

export type CustomerSortKey = "name" | "number" | "newest" | "edited";

/** City, State and Added by each take several values; an empty list means "any". */
export type CustomerFilters = {
  search: string;
  city: string[];
  state: string[];
  addedBy: string[];
  /** A separate view rather than a filter: removed customers, and only those. */
  showRemoved: boolean;
  sort: CustomerSortKey;
};

export const NO_CUSTOMER_FILTERS: CustomerFilters = {
  search: "",
  city: [],
  state: [],
  addedBy: [],
  showRemoved: false,
  // The No. column is a customer's permanent number, not a row count, so it
  // can't be renumbered to suit a sort. Opening in number order keeps it
  // reading 1, 2, 3 until someone picks another order.
  sort: "number",
};

export const CUSTOMER_SORT_OPTIONS: { value: CustomerSortKey; label: string }[] = [
  { value: "name", label: "Name A–Z" },
  { value: "number", label: "Customer no." },
  { value: "newest", label: "Newest added" },
  { value: "edited", label: "Recently edited" },
];

/**
 * How many filters are narrowing the list — drives "✕ Clear N". Sort and the
 * Show removed view are left out: neither hides anything the rep asked to see.
 */
export function activeCustomerFilterCount(f: CustomerFilters): number {
  let n = 0;
  if (f.search.trim()) n += 1;
  if (f.city.length) n += 1;
  if (f.state.length) n += 1;
  if (f.addedBy.length) n += 1;
  return n;
}

function distinct(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  );
}

export const distinctCities = (rows: FilterableCustomer[]) => distinct(rows.map((r) => r.city));
export const distinctStates = (rows: FilterableCustomer[]) => distinct(rows.map((r) => r.state));
export const distinctAddedBy = (rows: FilterableCustomer[]) => distinct(rows.map((r) => r.createdBy));

/**
 * Does the search text match this customer? Case-insensitive, anywhere in
 * name, contact, address, city, state, mobile, GST or email. The name also
 * matches ignoring punctuation ("abc" finds "A.B.C. TRADERS"), a search
 * that's all digits matches a mobile however it was spaced, and "42" or "#42"
 * finds customer number 42.
 */
export function matchesSearch(c: FilterableCustomer, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const asNumber = q.replace(/^#/, "");
  if (c.customerNo !== null && /^\d+$/.test(asNumber) && Number(asNumber) === c.customerNo) return true;
  const haystack = [c.name, c.kindAttnName, c.address, c.city, c.state, c.mobile, c.gst, c.email]
    .join("\n")
    .toLowerCase();
  if (haystack.includes(q)) return true;
  const compact = compactName(q);
  if (compact && compactName(c.name).includes(compact)) return true;
  const digits = q.replace(/[\s-]/g, "");
  return /^\d{3,}$/.test(digits) && c.mobile.includes(digits);
}

const time = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

function compare(a: FilterableCustomer, b: FilterableCustomer, sort: CustomerSortKey): number {
  switch (sort) {
    case "newest":
      return time(b.createdAt) - time(a.createdAt);
    case "edited":
      return time(b.updatedAt) - time(a.updatedAt);
    case "number":
      // Unnumbered last. Not `?? Infinity`: two of those would be
      // Infinity - Infinity = NaN, which leaves the sort order undefined.
      if (a.customerNo === null || b.customerNo === null) {
        return (a.customerNo === null ? 1 : 0) - (b.customerNo === null ? 1 : 0);
      }
      return a.customerNo - b.customerNo;
    default: {
      // Nameless customers go last rather than first — an empty string would
      // otherwise sort ahead of every real name.
      const an = a.name.trim();
      const bn = b.name.trim();
      if (!an !== !bn) return an ? -1 : 1;
      return an.localeCompare(bn) || a.city.localeCompare(b.city);
    }
  }
}

/** Apply every filter, then sort. Returns a new array; the input is left alone. */
export function applyCustomerFilters<T extends FilterableCustomer>(rows: T[], f: CustomerFilters): T[] {
  const out = rows.filter((r) => {
    if ((r.removedAt !== null) !== f.showRemoved) return false;
    if (f.city.length && !f.city.includes(r.city.trim())) return false;
    if (f.state.length && !f.state.includes(r.state.trim())) return false;
    if (f.addedBy.length && !f.addedBy.includes(r.createdBy.trim())) return false;
    return matchesSearch(r, f.search);
  });
  return out.sort((a, b) => compare(a, b, f.sort));
}
