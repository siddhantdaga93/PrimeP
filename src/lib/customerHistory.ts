// Remembers customers across quotes so a repeat customer can be filled by name,
// and City/State/etc. autocomplete from previously-typed values. Local to this
// browser (localStorage) — no server, no PII leaves the machine.
import type { Customer } from "../state/quoteReducer";

export type SavedCustomer = Omit<Customer, "date">;

const KEY = "customerHistoryV1";
const MAX = 300;

export function getCustomerHistory(): SavedCustomer[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedCustomer[]) : [];
  } catch {
    return [];
  }
}

/** Save (or refresh) a customer, keyed by name (case-insensitive). Newest first. */
export function saveCustomer(customer: Customer): SavedCustomer[] {
  const name = customer.name.trim();
  if (!name) return getCustomerHistory();

  const record: SavedCustomer = {
    name,
    kindAttnTitle: customer.kindAttnTitle,
    kindAttnName: customer.kindAttnName.trim(),
    address: customer.address.trim(),
    city: customer.city.trim(),
    state: customer.state.trim(),
    pincode: customer.pincode.trim(),
    mobile: customer.mobile.trim(),
    gst: customer.gst.trim(),
  };

  const existing = getCustomerHistory().filter(
    (c) => c.name.toLowerCase() !== name.toLowerCase()
  );
  const next = [record, ...existing].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore quota / private-mode errors */
  }
  return next;
}

/** Exact (case-insensitive) name match, for auto-filling the rest of the form. */
export function findCustomerByName(
  history: SavedCustomer[],
  name: string
): SavedCustomer | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  return history.find((c) => c.name.toLowerCase() === n);
}

/** Distinct, non-empty values of one field across history (for datalist suggestions). */
export function distinctValues(
  history: SavedCustomer[],
  field: keyof SavedCustomer
): string[] {
  const seen = new Set<string>();
  for (const c of history) {
    const v = c[field]?.trim();
    if (v) seen.add(v);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}
