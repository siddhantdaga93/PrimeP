// Reading and adding to the shared customer directory (public.customers).
//
// Only the wire lives here; the record shape, tidying and error wording are in
// customerRecord.ts so they can be tested without a client.
import type { SavedCustomer } from "./customerHistory";
import {
  CUSTOMER_COLUMNS,
  addCustomerErrorMessage,
  fromRow,
  normalizeNewCustomer,
  toRow,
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

// PostgREST caps a response at 1,000 rows by default; the list can be a few
// thousand, so it's fetched in pages rather than silently cut off (same as the
// catalogue in src/data/catalogue.ts).
const PAGE_SIZE = 1000;

/**
 * The whole directory, once. Searching then happens in the browser as the rep
 * types — instant, and no request per keystroke. Throws with the database's
 * message on failure; the caller decides that means "use past quotes only".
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
 * Add one customer, tidied the same way as normalizeNewCustomer describes.
 * Resolves with the stored row; rejects with a sentence ready to show the rep
 * (see addCustomerErrorMessage), never a raw database error.
 */
export async function addCustomer(
  input: SavedCustomer,
  createdBy: string
): Promise<DirectoryCustomer> {
  const record = normalizeNewCustomer(input);
  let result;
  try {
    result = await requireClient()
      .from("customers")
      .insert(toRow(record, createdBy))
      .select(CUSTOMER_COLUMNS)
      .single();
  } catch (err) {
    // A thrown fetch failure rather than a returned error — same message either way.
    throw new Error(addCustomerErrorMessage(err as { message?: string }, record));
  }
  if (result.error || !result.data) {
    throw new Error(addCustomerErrorMessage(result.error, record));
  }
  return fromRow(result.data as unknown as CustomerRow);
}
