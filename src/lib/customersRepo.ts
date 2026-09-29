// Reading and writing the shared customer directory (public.customers) and
// its change history (public.customer_history).
//
// Only the wire lives here; the record shape, tidying and error wording are in
// customerRecord.ts so they can be tested without a client.
import {
  CUSTOMER_COLUMNS,
  HISTORY_COLUMNS,
  customerErrorMessage,
  fromHistoryRow,
  fromRow,
  normalizeCustomer,
  recordColumns,
  toInsertRow,
  type CustomerAction,
  type CustomerHistoryEntry,
  type CustomerHistoryRow,
  type CustomerRecord,
  type CustomerRow,
  type DirectoryCustomer,
} from "./customerRecord";
import { supabase } from "./supabase";

function requireClient() {
  if (!supabase) {
    throw new Error("Supabase isn't configured — set VITE_SUPABASE_URL and key.");
  }
  return supabase;
}

/**
 * Someone else saved, removed or restored this customer after it was loaded
 * here. Nothing was written — the rep reloads and sees their version first,
 * rather than silently overwriting it.
 */
export class CustomerConflictError extends Error {
  constructor() {
    super(
      "Someone else changed or removed this customer after you opened it, so nothing was saved. " +
        "The list has been reloaded — open it again to see their version."
    );
    this.name = "CustomerConflictError";
  }
}

// PostgREST caps a response at 1,000 rows by default; the list can be a few
// thousand, so it's fetched in pages rather than silently cut off (same as the
// catalogue in src/data/catalogue.ts).
const PAGE_SIZE = 1000;

/**
 * The whole directory, removed customers included (the Customers screen shows
 * them under Show removed; the editor filters them out). Searching then
 * happens in the browser — instant, and no request per keystroke. Throws with
 * the database's message on failure.
 */
export async function listCustomers(): Promise<DirectoryCustomer[]> {
  const client = requireClient();
  const out: DirectoryCustomer[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from("customers")
      .select(CUSTOMER_COLUMNS)
      // A stable order, so pages neither overlap nor skip a row.
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    const page = (data ?? []) as unknown as CustomerRow[];
    out.push(...page.map(fromRow));
    if (page.length < PAGE_SIZE) break;
  }
  return out;
}

/**
 * Add one customer, tidied as normalizeCustomer describes. Resolves with the
 * stored row; rejects with a sentence ready to show the rep, never a raw
 * database error.
 */
export async function addCustomer(input: CustomerRecord, rep: string): Promise<DirectoryCustomer> {
  const record = normalizeCustomer(input);
  let result;
  try {
    result = await requireClient()
      .from("customers")
      .insert(toInsertRow(record, rep))
      .select(CUSTOMER_COLUMNS)
      .single();
  } catch (err) {
    // A thrown fetch failure rather than a returned error — same message either way.
    throw new Error(customerErrorMessage(err as { message?: string }, record, "add"));
  }
  if (result.error || !result.data) {
    throw new Error(customerErrorMessage(result.error, record, "add"));
  }
  return fromRow(result.data as unknown as CustomerRow);
}

/**
 * Write a change to one customer — but only if nobody else has changed it
 * since it was loaded: the update is matched on id *and* the updated_at the
 * rep's copy has, so a newer save makes it match nothing. That's a
 * CustomerConflictError, not a silent overwrite.
 */
async function guardedUpdate(
  current: DirectoryCustomer,
  patch: Record<string, unknown>,
  action: CustomerAction
): Promise<DirectoryCustomer> {
  let result;
  try {
    result = await requireClient()
      .from("customers")
      .update(patch)
      .eq("id", current.id)
      .eq("updated_at", current.updatedAt)
      .select(CUSTOMER_COLUMNS)
      .maybeSingle();
  } catch (err) {
    throw new Error(customerErrorMessage(err as { message?: string }, current, action));
  }
  if (result.error) throw new Error(customerErrorMessage(result.error, current, action));
  if (!result.data) throw new CustomerConflictError();
  return fromRow(result.data as unknown as CustomerRow);
}

/** Save an edit. `current` is the customer as loaded; `input` is the form. */
export function updateCustomer(
  current: DirectoryCustomer,
  input: CustomerRecord,
  rep: string
): Promise<DirectoryCustomer> {
  const record = normalizeCustomer(input);
  return guardedUpdate(current, { ...recordColumns(record), updated_by: rep.trim() }, "save");
}

/** Hide a customer — restorable until the nightly purge, six months on. */
export function removeCustomer(current: DirectoryCustomer, rep: string): Promise<DirectoryCustomer> {
  return guardedUpdate(
    current,
    { removed_at: new Date().toISOString(), removed_by: rep.trim() },
    "remove"
  );
}

/**
 * Bring a removed customer back. Fails with the usual "already in the list"
 * sentence if someone has since added the same name and city again — the
 * database's own one-per-name-and-city rule catches it.
 */
export function restoreCustomer(current: DirectoryCustomer, rep: string): Promise<DirectoryCustomer> {
  return guardedUpdate(
    current,
    { removed_at: null, removed_by: "", updated_by: rep.trim() },
    "restore"
  );
}

/** Every change to one customer, newest first. Logged by the database itself. */
export async function listCustomerHistory(customerId: string): Promise<CustomerHistoryEntry[]> {
  const { data, error } = await requireClient()
    .from("customer_history")
    .select(HISTORY_COLUMNS)
    .eq("customer_id", customerId)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as CustomerHistoryRow[]).map(fromHistoryRow);
}
