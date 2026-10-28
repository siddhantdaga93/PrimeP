// Reading and writing the quote archive.
//
// A saved quote is a snapshot, not a set of pointers. Its customer details,
// terms and — most importantly — its prices are copied in at save time, so
// reopening quote 64 next year shows the rates it actually went out with, even
// though category discounts move with oil prices and the catalogue has changed
// underneath. That's why quote_lines carries list_price/discount_pct/basis
// rather than a foreign key to products.
import type { LineItem, Section } from "../data/types";
import type { PersistedQuote, Signatory, Terms } from "../state/quoteReducer";
import type { CompanyInfo, CompanyKey } from "./companies";
import { computeTotals, lineFigures, type Totals } from "./pricing";
import { supabase } from "./supabase";
import {
  toQuotePayload,
  parseSaveResult,
  QuoteNumberTakenError,
  QuoteIdentityLockedError,
  QuoteNumberCompanyError,
  type SaveQuoteResult,
} from "./quotePayload";
import { ServerError, withTimeout } from "./connectivity";
import { kindAttnText } from "./kindAttn";
import { parseDocumentType, type DocumentType } from "./documentType";

// Mirrors the quotes_status_check constraint — keep the two in step.
export type QuoteStatus = "draft" | "sent" | "bidding" | "won" | "lost";

/** One row of the quotes list — enough to display without loading the lines. */
export type QuoteSummary = {
  id: string;
  quoteNumber: string;
  company: CompanyKey;
  status: QuoteStatus;
  customerName: string;
  /**
   * The contact person ("MR G S GANALINGAMURTHY"), for a quote filed with no company
   * name. The list shows it in place of the blank, never in place of a name.
   */
  contactName: string;
  customerCity: string;
  grandTotal: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** Generated while Supabase couldn't be reached, uploaded later. */
  madeOffline: boolean;
  /** null = issued before the choice existed (or the database predates it). */
  documentType: DocumentType | null;
};

export type SaveQuoteInput = {
  quote: PersistedQuote;
  createdBy: string;
  /**
   * Only applied when creating. Re-saving an existing quote leaves its status
   * alone: a rep who marked one "won" and then tweaked a line shouldn't have it
   * silently revert to draft. Change status through setQuoteStatus instead.
   */
  status?: QuoteStatus;
  /** The original enquiry text, when the quote came from the AI flow. */
  sourceText?: string;
  /** Existing id — set when updating a quote rather than creating one. */
  id?: string;
  /**
   * The `updated_at` this quote had when it was loaded. The save is refused if
   * the archive has moved on since — i.e. another rep saved it meanwhile.
   * Omitted for a new quote, or to save unconditionally.
   */
  expectedUpdatedAt?: string | null;
  /**
   * The browser's own id for a new quote. Saving the same quote again with it
   * — a retry after a lost reply, an upload from the offline outbox — updates
   * the one row instead of inserting a second (see save_quote_v2).
   */
  clientRef?: string | null;
  /** When an offline quote was generated; Past quotes files it at this time. */
  madeAt?: string | null;
  /** The device whose offline series numbered it. */
  deviceCode?: string | null;
};

/**
 * How long a save may take before it's treated as "no answer". Generous — a
 * large quote over a slow connection is still well under this — because the
 * rep is waiting on it, and a timed-out save is safe to repeat (client_ref).
 */
const SAVE_TIMEOUT_MS = 20_000;

/** A PostgREST/RPC error as a ServerError, keeping its status and code. */
function serverError(error: { message: string; code?: string }, status?: number): ServerError {
  return new ServerError(error.message, status, error.code);
}

// Re-exported so callers have one place to import archive concerns from, while
// the pure mapping stays free of the Supabase client (see quotePayload.ts).
export {
  QuoteConflictError,
  QuoteNumberTakenError,
  QuoteIdentityLockedError,
  QuoteNumberCompanyError,
} from "./quotePayload";
export type { SaveQuoteResult } from "./quotePayload";

function requireClient() {
  if (!supabase) {
    throw new Error("Supabase isn't configured — set VITE_SUPABASE_URL and key.");
  }
  return supabase;
}

// --- save -----------------------------------------------------------------

/**
 * Insert or update a quote with its sections and lines, atomically.
 *
 * One RPC, one transaction. This used to be up to five separate PostgREST
 * requests including a delete-then-reinsert of every line, so a connection lost
 * midway left a quote with a grand total and no lines at all. PostgREST can't
 * span a transaction across requests, so the replace lives in the database.
 */
export async function saveQuote(input: SaveQuoteInput): Promise<SaveQuoteResult> {
  const client = requireClient();
  const {
    quote,
    createdBy,
    status = "draft",
    sourceText,
    id,
    expectedUpdatedAt,
    clientRef,
    madeAt,
    deviceCode,
  } = input;

  const base = {
    p_id: id ?? null,
    p_quote: toQuotePayload(quote, createdBy),
    p_created_by: createdBy,
    p_status: status,
    p_source_text: sourceText ?? null,
    p_expected_updated_at: expectedUpdatedAt ?? null,
  };
  let { data, error, status: httpStatus } = await withTimeout(
    async () =>
      await client.rpc("save_quote_v2", {
        ...base,
        p_client_ref: clientRef ?? null,
        p_made_at: madeAt ?? null,
        p_device_code: deviceCode ?? null,
      }),
    SAVE_TIMEOUT_MS
  );
  // PGRST202 = no such function: this build reached a database that hasn't
  // had the offline-mode migration yet. Saving must never depend on deploy
  // order, so fall back to the original save (without the retry-safety).
  if (error?.code === "PGRST202") {
    ({ data, error, status: httpStatus } = await withTimeout(
      async () => await client.rpc("save_quote", base),
      SAVE_TIMEOUT_MS
    ));
  }
  if (error) {
    // 23505 = unique_violation, which on this table means quotes_number_unique:
    // somebody has already used this quote number. Reps type the number by
    // hand, so two people picking the same one is ordinary human error rather
    // than an exotic race — and the raw Postgres text ("duplicate key value
    // violates unique constraint...") tells them nothing about what to do.
    // Nothing was written: the constraint fires on the first statement of the
    // function, so the whole transaction rolls back.
    if (error.code === "23505") throw new QuoteNumberTakenError(quote.quoteNumber);
    // The database's own guards (see the numbering migrations), named by a
    // marker in the message so each can be explained in plain words.
    if (/QUOTE_NUMBER_LOCKED/.test(error.message)) throw new QuoteIdentityLockedError();
    if (/NUMBER_COMPANY_MISMATCH/.test(error.message)) throw new QuoteNumberCompanyError(quote.quoteNumber);
    throw serverError(error, httpStatus);
  }

  return parseSaveResult(data);
}

// --- list -----------------------------------------------------------------

/**
 * How many quotes one load brings back.
 *
 * Every filter on the Past quotes screen (rep, company, status, period, sort)
 * narrows what's already loaded rather than asking the database again, so this
 * is also the horizon those filters can see. At a few hundred quotes a year
 * that's several years of archive; the screen says so plainly when a load comes
 * back full, rather than quietly dropping the oldest. Search is the exception —
 * it runs in the database, so it finds quotes from beyond this limit.
 */
export const LIST_LIMIT = 1000;

const LIST_COLUMNS =
  "id,quote_number,company,status,customer_name,customer_kind_attn_title,customer_kind_attn_name," +
  "customer_city,grand_total,created_by,created_at,updated_at";

export async function listQuotes(search = ""): Promise<QuoteSummary[]> {
  const client = requireClient();
  const run = (columns: string) => {
    let query = client
      .from("quotes")
      .select(columns)
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT);
    const term = search.trim();
    if (term) {
      // Match either the customer or the quote number, so a rep can search by
      // whichever they happen to remember.
      query = query.or(
        `customer_name.ilike.%${term}%,customer_kind_attn_name.ilike.%${term}%,quote_number.ilike.%${term}%`
      );
    }
    return query;
  };

  let { data, error } = await run(`${LIST_COLUMNS},made_offline_at,document_type`);
  // 42703 = no such column: a migration isn't applied yet. Past quotes still
  // works, just without the "made offline" mark and the document type.
  if (error?.code === "42703") ({ data, error } = await run(`${LIST_COLUMNS},made_offline_at`));
  if (error?.code === "42703") ({ data, error } = await run(LIST_COLUMNS));
  if (error) throw new Error(error.message);

  type ListRow = {
    id: string;
    quote_number: string;
    company: string;
    status: string;
    customer_name: string;
    customer_kind_attn_title?: string | null;
    customer_kind_attn_name?: string | null;
    customer_city: string;
    grand_total: number | string;
    created_by: string;
    created_at: string;
    updated_at: string;
    made_offline_at?: string | null;
    document_type?: string | null;
  };
  return ((data ?? []) as unknown as ListRow[]).map((r) => ({
    id: r.id,
    quoteNumber: r.quote_number,
    company: r.company as CompanyKey,
    status: r.status as QuoteStatus,
    customerName: r.customer_name,
    contactName: kindAttnText(r.customer_kind_attn_title, r.customer_kind_attn_name),
    customerCity: r.customer_city,
    grandTotal: Number(r.grand_total),
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    madeOffline: Boolean(r.made_offline_at),
    documentType: parseDocumentType(r.document_type),
  }));
}

// --- load -----------------------------------------------------------------

export type LoadedQuote = {
  id: string;
  quote: PersistedQuote;
  status: QuoteStatus;
  /** Baseline for conflict detection on the next save. */
  updatedAt: string;
};

export async function loadQuote(id: string): Promise<LoadedQuote> {
  const client = requireClient();

  const { data: q, error } = await client.from("quotes").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);

  const { data: sectionRows, error: sErr } = await client
    .from("quote_sections")
    .select("*")
    .eq("quote_id", id)
    .order("sort_order");
  if (sErr) throw new Error(sErr.message);

  const { data: lineRows, error: lErr } = await client
    .from("quote_lines")
    .select("*")
    .eq("quote_id", id)
    .order("sort_order");
  if (lErr) throw new Error(lErr.message);

  const sections: Section[] = (sectionRows ?? []).map((s) => ({
    id: s.section_key,
    letter: s.letter,
    header: s.header,
  }));

  // Every figure is read back exactly as stored. Only a quote saved by a
  // browser still running the build before figures were stored (during that
  // deploy) can lack them; that build rounded up and showed what lineFigures
  // "up" gives, so that's what fills the gap.
  const lines: LineItem[] = (lineRows ?? []).map((l, i) => {
    const inputs = {
    id: `loaded-${id}-${i}`,
    isCustom: l.is_custom,
    sectionId: l.section_key,
    category: l.category,
    description: l.description,
    qty: Number(l.qty),
    unit: l.unit,
    listPrice: Number(l.list_price),
    priceUnitBasis: l.price_unit_basis,
    odMM: l.od_mm == null ? undefined : Number(l.od_mm),
    discountPct: Number(l.discount_pct),
    // Nullish rather than `Number(l.markup_pct)` alone: a quote saved before
    // this column existed reads back with the field simply absent, not 0.
    markupPct: Number(l.markup_pct ?? 0),
    };
    // Saved before unit labels were stored: it printed its unit as-is.
    const unitLabel: string = l.unit_label ?? l.unit;
    return l.disc_price == null || l.amount == null
      ? { ...inputs, ...lineFigures(inputs, "up"), unitLabel }
      : { ...inputs, discPrice: Number(l.disc_price), amount: Number(l.amount), unitLabel };
  });

  const additionalDiscountPct = Number(q.additional_discount_pct);
  const totals: Totals =
    q.cgst == null
      ? computeTotals(lines, additionalDiscountPct, "up")
      : {
          subTotal: Number(q.sub_total),
          additionalDiscountPct,
          afterDiscount: Number(q.after_discount),
          cgst: Number(q.cgst),
          sgst: Number(q.sgst),
          roundOff: Number(q.round_off),
          grandTotal: Number(q.grand_total),
        };

  const quote: PersistedQuote = {
    customer: {
      name: q.customer_name,
      kindAttnTitle: q.customer_kind_attn_title,
      kindAttnName: q.customer_kind_attn_name,
      address: q.customer_address,
      city: q.customer_city,
      state: q.customer_state,
      pincode: q.customer_pincode,
      mobile: q.customer_mobile,
      gst: q.customer_gst,
      date: q.quote_date,
    },
    company: q.company as CompanyKey,
    quoteNumber: q.quote_number,
    sections,
    lines,
    terms: q.terms as Terms,
    signatory: q.signatory as Signatory,
    // What the "Discount by category" card showed. Display and new lines
    // only — each line's own discount_pct (above) is what prices it.
    discountByCategory: (q.discount_by_category as Record<string, number> | null) ?? {},
    markupByCategory: (q.markup_by_category as Record<string, number> | null) ?? {},
    additionalDiscountPct,
    notes: q.notes ?? "",
    totals,
    letterhead: (q.letterhead as CompanyInfo | null) ?? null,
    // null = issued before the choice existed: prints as it was issued.
    docType: parseDocumentType(q.document_type),
  };

  return {
    id: q.id,
    quote,
    status: q.status as QuoteStatus,
    updatedAt: q.updated_at as string,
  };
}

export async function setQuoteStatus(id: string, status: QuoteStatus): Promise<void> {
  const client = requireClient();
  const { error } = await client.from("quotes").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteQuote(id: string): Promise<void> {
  const client = requireClient();
  // Sections and lines cascade.
  const { error } = await client.from("quotes").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// --- numbering ------------------------------------------------------------

/**
 * Next quote number for a company, e.g. "PPF /64/2026-27".
 *
 * Derived in the database from what's actually stored. The old counter lived in
 * localStorage, so two laptops each issued quote 1, 2, 3.
 */
export async function nextQuoteNumber(company: CompanyKey): Promise<string> {
  const client = requireClient();
  const { data, error, status } = await withTimeout(
    async () => await client.rpc("next_quote_number", { p_company: company }),
    10_000
  );
  if (error) throw serverError(error, status);
  return String(data);
}

/**
 * Every archived quote number starting with `base` — the revisions of one
 * quote are among them (see reviseQuote, which picks the ones that match).
 */
export async function quoteNumbersStartingWith(base: string): Promise<string[]> {
  const client = requireClient();
  const pattern = base.trim().replace(/[\\%_]/g, (c) => `\\${c}`) + "%";
  const { data, error, status } = await withTimeout(
    async () => await client.from("quotes").select("quote_number").ilike("quote_number", pattern),
    10_000
  );
  if (error) throw serverError(error, status);
  return (data ?? []).map((r) => r.quote_number as string);
}

/**
 * Every existing number that carries this sequence for this company, in
 * whatever spelling it was typed ("RISHI/380/…", "RISHI /380/…", "…/380/… REVISED").
 *
 * Read by what the number itself says, not by the company column, so a number
 * filed under the wrong company still counts as taken. The caller drops any
 * that belong to another financial year (see checkChosenNumber).
 */
export async function numbersWithSequence(prefixes: string[], seq: number): Promise<string[]> {
  const client = requireClient();
  const pattern = `^\\s*(${prefixes.join("|")})[\\s/]*0*${seq}\\s*/`;
  const { data, error, status } = await withTimeout(
    async () => await client.from("quotes").select("quote_number").filter("quote_number", "imatch", pattern),
    10_000
  );
  if (error) throw serverError(error, status);
  return (data ?? []).map((r) => r.quote_number as string);
}

// --- devices --------------------------------------------------------------

/**
 * Ask the database for this browser's offline series code (D1, D2, …). Done
 * once per browser while online; codes are never reused.
 */
export async function registerDevice(rep: string): Promise<string> {
  const client = requireClient();
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 300) : "";
  const { data, error, status } = await withTimeout(
    async () =>
      await client.from("devices").insert({ first_rep: rep, user_agent: userAgent }).select("code").single(),
    10_000
  );
  if (error) throw serverError(error, status);
  return String((data as { code: string }).code);
}
