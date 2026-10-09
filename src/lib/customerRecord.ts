// The shared customer directory (public.customers) as the app sees it: the
// record shape, tidying an entry before it's written, spotting duplicates,
// describing changes, and turning database errors into sentences a rep can
// act on.
//
// Pure on purpose — no Supabase client in here — so all of it is tested
// directly; customersRepo.ts only moves rows over the wire.
import { kindAttnText, tidyKindAttn, titleCaps } from "./kindAttn";
import type { SavedCustomer } from "./customerHistory";
import { cleanGst, cleanMobile, cleanPincode, gstProblem, mobileProblem, pincodeProblem } from "./fieldFormat";
import { MS_PREFIX, compactName } from "./customerSearch";

/**
 * What a rep fills in for a customer: the quote's Customer card fields, plus
 * Email and Notes. Those two are the team's own record — customerFields()
 * leaves them out, so they never reach a quote.
 */
export type CustomerRecord = SavedCustomer & { email: string; notes: string };

/** A customer from the directory — the record plus its id and who/when. */
export type DirectoryCustomer = CustomerRecord & {
  id: string;
  /** Permanent, assigned by the database in the order customers are added. */
  customerNo: number | null;
  createdBy: string;
  createdAt: string;
  /** Blank until someone edits or restores it — "added" isn't an edit. */
  updatedBy: string;
  updatedAt: string;
  /** Set while it's removed (restorable for six months), otherwise null. */
  removedAt: string | null;
  removedBy: string;
};

/** How a row comes back from PostgREST. */
export type CustomerRow = {
  id: string;
  customer_no: number | null;
  name: string | null;
  kind_attn_title: string | null;
  kind_attn_name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  mobile: string | null;
  gst: string | null;
  email: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string | null;
  updated_by: string | null;
  updated_at: string | null;
  removed_at: string | null;
  removed_by: string | null;
};

export const CUSTOMER_COLUMNS =
  "id,customer_no,name,kind_attn_title,kind_attn_name,address,city,state,pincode,mobile,gst,email,notes," +
  "created_by,created_at,updated_by,updated_at,removed_at,removed_by";

export function fromRow(r: CustomerRow): DirectoryCustomer {
  return {
    id: r.id,
    customerNo: r.customer_no ?? null,
    name: r.name ?? "",
    kindAttnTitle: canonicalTitle(r.kind_attn_title ?? ""),
    kindAttnName: r.kind_attn_name ?? "",
    address: r.address ?? "",
    city: r.city ?? "",
    state: r.state ?? "",
    pincode: r.pincode ?? "",
    mobile: r.mobile ?? "",
    gst: r.gst ?? "",
    email: r.email ?? "",
    notes: r.notes ?? "",
    createdBy: r.created_by ?? "",
    createdAt: r.created_at ?? "",
    updatedBy: r.updated_by ?? "",
    updatedAt: r.updated_at ?? "",
    removedAt: r.removed_at ?? null,
    removedBy: r.removed_by ?? "",
  };
}

/** The record's own columns — what an add or an edit writes. */
export function recordColumns(c: CustomerRecord) {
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
    email: c.email,
    notes: c.notes,
  };
}

/** A new row. updated_by stays blank: being added isn't being edited. */
export function toInsertRow(c: CustomerRecord, rep: string) {
  return { ...recordColumns(c), created_by: rep.trim() };
}

/**
 * Only the Customer card's own fields. A directory record also carries its id,
 * email, notes and who/when; spread straight into the quote's customer, those
 * would ride along into the draft and the saved quote.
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

/** The record part of a directory customer — what the edit form starts from. */
export function recordOf(c: CustomerRecord): CustomerRecord {
  return { ...customerFields(c), email: c.email, notes: c.notes };
}

export const EMPTY_CUSTOMER: CustomerRecord = {
  name: "",
  kindAttnTitle: "",
  kindAttnName: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  mobile: "",
  gst: "",
  email: "",
  notes: "",
};

export const NO_NAME = "(no name)";

/** What a customer is called on screen — nothing is mandatory, so possibly nothing. */
export function displayName(c: SavedCustomer): string {
  return c.name.trim() || NO_NAME;
}

export function isRemoved(c: DirectoryCustomer): boolean {
  return c.removedAt !== null;
}

const time = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

/**
 * A reload merged with what this tab has written since. A reload already on
 * its way when a customer was added or edited here would otherwise come back
 * with the older version and make the change the rep was just told about
 * vanish — so whichever copy is newer wins.
 */
export function mergeWrittenHere(
  list: DirectoryCustomer[],
  writtenHere: ReadonlyMap<string, DirectoryCustomer>
): DirectoryCustomer[] {
  const ids = new Set(list.map((c) => c.id));
  const merged = list.map((c) => {
    const mine = writtenHere.get(c.id);
    return mine && time(mine.updatedAt) > time(c.updatedAt) ? mine : c;
  });
  for (const c of writtenHere.values()) if (!ids.has(c.id)) merged.push(c);
  return merged;
}

// --- tidying ---------------------------------------------------------------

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
 * What actually gets written: the quote's fields in capitals (the quotation
 * prints that way) with runs of spaces collapsed — the database's
 * one-per-name-and-city rule compares the text as written, so "SHARMA  TRADERS"
 * with two spaces would otherwise count as a different customer — and
 * pincode/mobile/GST in the same clean form the editor's own boxes produce.
 * Email goes in lower case; Notes keep the rep's own case and line breaks,
 * since they're read by the team, never printed.
 */
export function normalizeCustomer(input: CustomerRecord): CustomerRecord {
  // A title typed into the name ("MR VISHAL") belongs in the title box.
  const c = tidyKindAttn(input);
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
    email: c.email.replace(/\s+/g, "").toLowerCase(),
    notes: c.notes
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((line) => line.trimEnd())
      .join("\n")
      .trim(),
  };
}

/** Nothing filled in anywhere. The one entry that can't be saved. */
export function isBlankRecord(c: CustomerRecord): boolean {
  return Object.values(normalizeCustomer(c)).every((v) => v === "");
}

// --- checks before saving --------------------------------------------------

export type CustomerProblems = Partial<
  Record<"form" | "name" | "pincode" | "mobile" | "gst" | "email", string>
>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailProblem(email: string): string | null {
  const e = email.trim();
  if (!e) return null;
  return EMAIL.test(e) ? null : "Email doesn't look right";
}

/**
 * Anything that stops the entry going in as it stands. Nothing is required —
 * not even the name — but the form can't be completely empty, half-written
 * pincode/mobile/GST/email aren't let through (copied into a quote, they'd
 * only block Generate there), and a name already in the list for the same
 * city is refused.
 *
 * `selfId` is the customer being edited, so it doesn't clash with itself.
 */
export function customerProblems(
  c: CustomerRecord,
  existing: readonly DirectoryCustomer[],
  selfId?: string
): CustomerProblems {
  const out: CustomerProblems = {};
  if (isBlankRecord(c)) {
    out.form = "Fill in at least one detail — an empty customer couldn't be found again.";
    return out;
  }
  const others = existing.filter((e) => e.id !== selfId);
  const active = sameNameAndCity(
    others.filter((e) => !isRemoved(e)),
    c
  );
  const removed = active
    ? undefined
    : sameNameAndCity(
        others.filter((e) => isRemoved(e)),
        c
      );
  if (active) {
    out.name = `Already in the list — ${active.name}${active.city ? `, ${active.city}` : " (no city)"}.`;
  } else if (removed) {
    out.name =
      `${removed.name}${removed.city ? `, ${removed.city}` : " (no city)"} was removed earlier — ` +
      "restore it from Removed instead of adding it again.";
  }
  const pin = pincodeProblem(c.pincode);
  if (pin) out.pincode = pin;
  const mob = mobileProblem(c.mobile);
  if (mob) out.mobile = mob;
  const gst = gstProblem(c.gst);
  if (gst) out.gst = gst;
  const email = emailProblem(c.email);
  if (email) out.email = email;
  return out;
}

export function hasProblems(p: CustomerProblems): boolean {
  return Object.values(p).some(Boolean);
}

const sameCity = (a: string, b: string) => compactName(a) === compactName(b);

/**
 * An existing entry for the same customer: same name and same city, ignoring
 * capitals, spacing and punctuation ("A.B.C. TRADERS" is "ABC TRADERS").
 * Slightly looser than the database's own rule, deliberately — those really
 * are the same firm, and the database would happily take both. A nameless
 * customer never matches anything.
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

// --- showing a record ------------------------------------------------------

/** The record as the confirm modal and change list show it, one row per line. */
export const CUSTOMER_ROWS: readonly { key: string; label: string; value: (c: CustomerRecord) => string }[] = [
  { key: "name", label: "Customer Name", value: (c) => c.name },
  {
    key: "kindAttn",
    label: "Kind Attn",
    value: (c) => kindAttnText(c.kindAttnTitle, c.kindAttnName),
  },
  { key: "address", label: "Address", value: (c) => c.address },
  { key: "city", label: "City", value: (c) => c.city },
  { key: "state", label: "State", value: (c) => c.state },
  { key: "pincode", label: "Pincode", value: (c) => c.pincode },
  { key: "mobile", label: "Mobile", value: (c) => c.mobile },
  { key: "gst", label: "GST", value: (c) => c.gst },
  { key: "email", label: "Email", value: (c) => c.email },
  { key: "notes", label: "Notes", value: (c) => c.notes },
];

export type ChangedField = { key: string; label: string; from: string; to: string };

/** What an edit changes, in the order the form shows it. Empty = nothing to save. */
export function changedFields(before: CustomerRecord, after: CustomerRecord): ChangedField[] {
  const a = normalizeCustomer(before);
  const b = normalizeCustomer(after);
  return CUSTOMER_ROWS.filter((r) => r.value(a) !== r.value(b)).map((r) => ({
    key: r.key,
    label: r.label,
    from: r.value(a),
    to: r.value(b),
  }));
}

// --- history ---------------------------------------------------------------

export type HistoryAction = "added" | "edited" | "removed" | "restored";

export type CustomerHistoryEntry = {
  id: string;
  action: HistoryAction;
  changedBy: string;
  changedAt: string;
  /** Edits only: each changed column, before and after. */
  changes: Record<string, { from: string | null; to: string | null }>;
};

export type CustomerHistoryRow = {
  id: number | string;
  action: string;
  changed_by: string | null;
  changed_at: string;
  changes: Record<string, { from: string | null; to: string | null }> | null;
};

export const HISTORY_COLUMNS = "id,action,changed_by,changed_at,changes";

export function fromHistoryRow(r: CustomerHistoryRow): CustomerHistoryEntry {
  const action: HistoryAction =
    r.action === "added" || r.action === "removed" || r.action === "restored" ? r.action : "edited";
  return {
    id: String(r.id),
    action,
    changedBy: r.changed_by ?? "",
    changedAt: r.changed_at,
    changes: r.changes ?? {},
  };
}

// The database logs columns; people read labels. Same order as the form.
const HISTORY_LABELS: Record<string, string> = {
  name: "Name",
  kind_attn_title: "Kind Attn title",
  kind_attn_name: "Kind Attn",
  address: "Address",
  city: "City",
  state: "State",
  pincode: "Pincode",
  mobile: "Mobile",
  gst: "GST",
  email: "Email",
  notes: "Notes",
};

const HISTORY_VALUE_MAX = 40;

function historyValue(v: string | null, col = ""): string {
  const raw = (v ?? "").replace(/\s+/g, " ").trim();
  // The log keeps the stored "Mr"; people read the capitals the app shows everywhere.
  const s = col === "kind_attn_title" ? titleCaps(raw) : raw;
  if (!s) return "(blank)";
  return s.length > HISTORY_VALUE_MAX ? `${s.slice(0, HISTORY_VALUE_MAX - 1)}…` : s;
}

/** One history line's "what happened", e.g. "GST: (blank) → 29ABCDE1234F1Z5". */
export function describeHistoryEntry(e: CustomerHistoryEntry): string {
  if (e.action === "added") return "Added the customer";
  if (e.action === "removed") return "Removed the customer";
  if (e.action === "restored") return "Restored the customer";
  const order = Object.keys(HISTORY_LABELS);
  const parts = Object.keys(e.changes)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((col) => {
      const ch = e.changes[col];
      return `${HISTORY_LABELS[col] ?? col}: ${historyValue(ch.from, col)} → ${historyValue(ch.to, col)}`;
    });
  return parts.length ? parts.join("; ") : "Edited";
}

// --- acting on several at once ---------------------------------------------

export type BulkAction = "remove" | "restore";

/**
 * What to tell the rep after removing or restoring several customers. Each
 * one is its own write, so some can succeed while others fail (someone else
 * changed one, the connection dropped halfway): the ones done are said to be
 * done, and the ones that weren't are named, with the first reason.
 */
export function bulkOutcome(
  action: BulkAction,
  done: string[],
  failed: { name: string; message: string }[]
): { notice: string; error: string } {
  const verb = action === "remove" ? "removed" : "restored";
  let notice = "";
  if (done.length === 1 && failed.length === 0) {
    notice =
      action === "remove"
        ? `✓ ${done[0]} removed. It can be restored from Removed for 6 months.`
        : `✓ ${done[0]} restored — back in the list and in Customer Name suggestions.`;
  } else if (done.length > 0) {
    notice =
      action === "remove"
        ? `✓ ${done.length} customer${done.length === 1 ? "" : "s"} removed. ` +
          "They can be restored from Removed for 6 months."
        : `✓ ${done.length} customer${done.length === 1 ? "" : "s"} restored.`;
  }
  if (failed.length === 0) return { notice, error: "" };
  const names = failed.map((f) => f.name).join(", ");
  const lead = done.length > 0 ? `${done.length} ${verb}, but ` : "";
  const what = failed.length === 1 ? names : `${failed.length} customers (${names})`;
  return {
    notice: "",
    error: `${lead}${what} couldn't be ${verb}: ${failed[0].message}`,
  };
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

/** True when a column this screen needs (email, notes, removed_at…) isn't there yet. */
export function isMissingColumn(err: DbError): boolean {
  if (!err) return false;
  if (err.code === "42703" || err.code === "PGRST204") return true;
  return /column/i.test(err.message ?? "") && /does not exist|schema cache/i.test(err.message ?? "");
}

function isNetworkError(err: DbError): boolean {
  return /failed to fetch|networkerror|load failed|network request failed/i.test(err?.message ?? "");
}

export type CustomerAction = "add" | "save" | "remove" | "restore";

const VERB: Record<CustomerAction, string> = {
  add: "add the customer",
  save: "save the changes",
  remove: "remove the customer",
  restore: "restore the customer",
};

/** The sentence shown when writing a customer fails. Always says nothing was saved. */
export function customerErrorMessage(err: DbError, c: SavedCustomer, action: CustomerAction): string {
  if (err?.code === "23505") {
    const name = displayName(c);
    return c.city
      ? `A customer named ${name} in ${c.city} is already in the list. Nothing was saved.`
      : `A customer named ${name} with no city is already in the list. Nothing was saved.`;
  }
  if (isMissingTable(err) || isMissingColumn(err)) {
    return "The customer database needs an update before this works, so nothing was saved. Ask the owner to apply the customers update.";
  }
  if (isNetworkError(err)) {
    return "Couldn't reach the database — check the internet connection and try again. Nothing was saved.";
  }
  return `Couldn't ${VERB[action]}, nothing was saved: ${err?.message || "unknown error"}`;
}
