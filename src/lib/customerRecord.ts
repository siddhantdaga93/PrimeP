// The shared customer directory (public.customers) as the app sees it: the
// record shape, tidying a new entry before it's written, spotting duplicates,
// and turning database errors into sentences a rep can act on.
//
// Pure on purpose — no Supabase client in here — so all of it is tested
// directly; customersRepo.ts only moves rows over the wire.
import type { SavedCustomer } from "./customerHistory";
import { cleanGst, cleanMobile, cleanPincode, gstProblem, mobileProblem, pincodeProblem } from "./fieldFormat";
import { MS_PREFIX, compactName } from "./customerSearch";

/**
 * Reps who may add customers to the shared directory. Everyone else still
 * picks from it; only these names see "Add customer…" in the account menu.
 *
 * Checked in the app, not the database: the whole team signs in with one
 * account, so the database can't tell reps apart (see the customers migration).
 * Compared case-insensitively against the rep chosen at sign-in.
 */
export const CUSTOMER_EDITORS: readonly string[] = ["VIKAS", "MUKESH"];

export function canAddCustomers(rep: string): boolean {
  const r = rep.trim().toUpperCase();
  return r !== "" && CUSTOMER_EDITORS.some((name) => name.trim().toUpperCase() === r);
}

/** A customer from the directory — the Customer card's fields plus its row id. */
export type DirectoryCustomer = SavedCustomer & { id: string; createdBy: string };

/** How a row comes back from PostgREST. */
export type CustomerRow = {
  id: string;
  name: string | null;
  kind_attn_title: string | null;
  kind_attn_name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  mobile: string | null;
  gst: string | null;
  created_by: string | null;
};

export const CUSTOMER_COLUMNS =
  "id,name,kind_attn_title,kind_attn_name,address,city,state,pincode,mobile,gst,created_by";

export function fromRow(r: CustomerRow): DirectoryCustomer {
  return {
    id: r.id,
    name: r.name ?? "",
    kindAttnTitle: canonicalTitle(r.kind_attn_title ?? ""),
    kindAttnName: r.kind_attn_name ?? "",
    address: r.address ?? "",
    city: r.city ?? "",
    state: r.state ?? "",
    pincode: r.pincode ?? "",
    mobile: r.mobile ?? "",
    gst: r.gst ?? "",
    createdBy: r.created_by ?? "",
  };
}

export function toRow(c: SavedCustomer, createdBy: string): Omit<CustomerRow, "id"> {
  return {
    name: c.name,
    kind_attn_title: c.kindAttnTitle,
    kind_attn_name: c.kindAttnName,
    address: c.address,
    city: c.city,
    state: c.state,
    pincode: c.pincode,
    mobile: c.mobile,
    gst: c.gst,
    created_by: createdBy.trim(),
  };
}

/**
 * Only the Customer card's own fields. A directory record also carries its id
 * and who added it; spread straight into the quote's customer, those would ride
 * along into the draft and the saved quote.
 */
export function customerFields(c: SavedCustomer): SavedCustomer {
  return {
    name: c.name,
    kindAttnTitle: c.kindAttnTitle,
    kindAttnName: c.kindAttnName,
    address: c.address,
    city: c.city,
    state: c.state,
    pincode: c.pincode,
    mobile: c.mobile,
    gst: c.gst,
  };
}

export const EMPTY_NEW_CUSTOMER: SavedCustomer = {
  name: "",
  kindAttnTitle: "",
  kindAttnName: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  mobile: "",
  gst: "",
};

// --- tidying a new entry ---------------------------------------------------

/**
 * The Kind Attn title as the editor's select spells it — "Mr", "Mrs", "Ms" or
 * blank. Anything else (a spreadsheet's "MR.", "Shri") can't be shown by the
 * select, so it's dropped rather than stored as a value nobody can see.
 */
export function canonicalTitle(v: string): string {
  const t = v.trim().replace(/\.$/, "").toUpperCase();
  if (t === "MR") return "Mr";
  if (t === "MRS") return "Mrs";
  if (t === "MS") return "Ms";
  return "";
}

/** Without a leading "M/S" — the printed quote adds its own, so a stored one would print twice. */
export function stripMsPrefix(name: string): string {
  return name.replace(MS_PREFIX, "");
}

const tidyText = (v: string) => v.replace(/\s+/g, " ").trim().toUpperCase();

/**
 * What actually gets written: capitals throughout (the quotation prints that
 * way), runs of spaces collapsed — the database's one-per-name-and-city rule
 * compares the text as written, so "SHARMA  TRADERS" with two spaces would
 * otherwise count as a different customer — and pincode/mobile/GST in the same
 * clean form the editor's own boxes produce.
 */
export function normalizeNewCustomer(c: SavedCustomer): SavedCustomer {
  return {
    name: tidyText(stripMsPrefix(c.name)),
    kindAttnTitle: canonicalTitle(c.kindAttnTitle),
    kindAttnName: tidyText(c.kindAttnName),
    // Keeps its line breaks — an address is often typed over two lines.
    address: c.address
      .split("\n")
      .map(tidyText)
      .filter(Boolean)
      .join("\n"),
    city: tidyText(c.city),
    state: tidyText(c.state),
    pincode: cleanPincode(c.pincode),
    mobile: cleanMobile(c.mobile),
    gst: cleanGst(c.gst),
  };
}

// --- checks before saving --------------------------------------------------

export type NewCustomerProblems = Partial<Record<"name" | "pincode" | "mobile" | "gst", string>>;

/**
 * Anything that stops the entry going in as it stands. Blank optional fields
 * are fine; half-written ones aren't — a directory entry is copied into every
 * quote made for that customer, so a bad mobile would spread.
 */
export function newCustomerProblems(
  c: SavedCustomer,
  existing: readonly SavedCustomer[]
): NewCustomerProblems {
  const out: NewCustomerProblems = {};
  if (!compactName(c.name)) out.name = "Customer name is required";
  else {
    const clash = sameNameAndCity(existing, c);
    if (clash) {
      out.name =
        `Already in the database — ${clash.name}${clash.city ? `, ${clash.city}` : " (no city)"}. ` +
        "Pick it in Customer Name instead.";
    }
  }
  const pin = pincodeProblem(c.pincode);
  if (pin) out.pincode = pin;
  const mob = mobileProblem(c.mobile);
  if (mob) out.mobile = mob;
  const gst = gstProblem(c.gst);
  if (gst) out.gst = gst;
  return out;
}

const sameCity = (a: string, b: string) => compactName(a) === compactName(b);

/**
 * An existing entry for the same customer: same name and same city, ignoring
 * capitals, spacing and punctuation ("A.B.C. TRADERS" is "ABC TRADERS").
 * Slightly looser than the database's own rule, deliberately — those really
 * are the same firm, and the database would happily take both.
 */
export function sameNameAndCity<T extends SavedCustomer>(
  existing: readonly T[],
  c: SavedCustomer
): T | undefined {
  const name = compactName(c.name);
  if (!name) return undefined;
  return existing.find((e) => compactName(e.name) === name && sameCity(e.city, c.city));
}

/** Existing entries with the same name in *other* cities — worth a second look, not a block. */
export function sameNameElsewhere<T extends SavedCustomer>(
  existing: readonly T[],
  c: SavedCustomer
): T[] {
  const name = compactName(c.name);
  if (!name) return [];
  return existing.filter((e) => compactName(e.name) === name && !sameCity(e.city, c.city));
}

// --- errors ----------------------------------------------------------------

type DbError = { code?: string; message?: string } | null | undefined;

/** True when the customers table simply isn't there yet (migration not applied). */
export function isMissingTable(err: DbError): boolean {
  if (!err) return false;
  // 42P01: Postgres "undefined table". PGRST205: PostgREST can't find it in its
  // schema cache — what actually comes back when the table was never created.
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  return /customers/i.test(err.message ?? "") && /does not exist|schema cache/i.test(err.message ?? "");
}

function isNetworkError(err: DbError): boolean {
  return /failed to fetch|networkerror|load failed|network request failed/i.test(err?.message ?? "");
}

/** The sentence shown when adding a customer fails. Always says nothing was saved. */
export function addCustomerErrorMessage(err: DbError, c: SavedCustomer): string {
  if (err?.code === "23505") {
    return c.city
      ? `A customer named ${c.name} in ${c.city} is already in the database.`
      : `A customer named ${c.name} with no city is already in the database.`;
  }
  if (isMissingTable(err)) {
    return "The customer database hasn't been set up yet, so nothing was saved. Ask the owner to apply the customers update.";
  }
  if (isNetworkError(err)) {
    return "Couldn't reach the database — check the internet connection and try again. Nothing was saved.";
  }
  return `Couldn't add the customer, nothing was saved: ${err?.message || "unknown error"}`;
}
