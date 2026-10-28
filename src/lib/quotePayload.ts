// Translating a quote to and from the shape the save_quote RPC speaks.
//
// Separate from quotesRepo.ts so it carries no dependency on the Supabase client:
// this is the part worth unit-testing, and importing the client would drag a
// websocket runtime into the test process for no benefit.
import type { PersistedQuote } from "../state/quoteReducer";
import { COMPANIES, PRINT_LAYOUT } from "./companies";
import { DEFAULT_DOCUMENT_TYPE } from "./documentType";

export type SaveQuoteResult = { id: string; updatedAt: string };

/**
 * Someone else saved this quote while it was open. Carries who and when so the
 * UI can say so; the caller's own edits are untouched and still on screen.
 */
export class QuoteConflictError extends Error {
  readonly updatedAt: string;
  readonly createdBy: string;
  constructor(updatedAt: string, createdBy: string) {
    super("This quote was changed by someone else.");
    this.name = "QuoteConflictError";
    this.updatedAt = updatedAt;
    this.createdBy = createdBy;
  }
}

/**
 * The quote number is already on another quote (quotes_number_unique). Typed
 * separately so Generate can quietly take the next free number when the
 * number was assigned automatically, rather than asking the rep to fix a
 * collision they didn't cause.
 */
export class QuoteNumberTakenError extends Error {
  readonly quoteNumber: string;
  constructor(quoteNumber: string) {
    const n = quoteNumber.trim();
    super(
      `Quote number ${n ? `"${n}" ` : ""}is already used by another quote. ` +
        `Change the Quote No. and press Generate again.`
    );
    this.name = "QuoteNumberTakenError";
    this.quoteNumber = n;
  }
}

/**
 * The database refused to change a saved quote's number or company. They are
 * final once a quote is generated; the editor stops this before it gets here,
 * so seeing it means an older copy of the app was open.
 */
export class QuoteIdentityLockedError extends Error {
  constructor() {
    super(
      "A saved quote keeps its number and company, so this change wasn't saved. " +
        "To issue it under another company, use Duplicate. To re-issue it, use Revise."
    );
    this.name = "QuoteIdentityLockedError";
  }
}

/** The number's prefix (PPF, RISHI, PTEL) isn't the company's own. */
export class QuoteNumberCompanyError extends Error {
  constructor(quoteNumber: string) {
    super(
      `The number ${quoteNumber ? `"${quoteNumber.trim()}" ` : ""}belongs to a different company than the one chosen, ` +
        "so it wasn't saved. Change the company, or let the app give the next number."
    );
    this.name = "QuoteNumberCompanyError";
  }
}

/** The whole quote — header, sections and lines — as one jsonb payload. */
export function toQuotePayload(
  quote: PersistedQuote,
  createdBy: string
): Record<string, unknown> {
  // Exactly what the quote shows — stored figures, never re-derived for saving.
  const totals = quote.totals;
  return {
    quote_number: quote.quoteNumber,
    company: quote.company,
    quote_date: quote.customer.date ?? "",
    customer_name: quote.customer.name ?? "",
    customer_kind_attn_title: quote.customer.kindAttnTitle ?? "",
    customer_kind_attn_name: quote.customer.kindAttnName ?? "",
    customer_address: quote.customer.address ?? "",
    customer_city: quote.customer.city ?? "",
    customer_state: quote.customer.state ?? "",
    customer_pincode: quote.customer.pincode ?? "",
    customer_mobile: quote.customer.mobile ?? "",
    customer_gst: quote.customer.gst ?? "",
    terms: quote.terms,
    signatory: quote.signatory,
    // The "Discount by category" settings, so an edited quote shows them
    // again. Each line's own discount_pct is still what prices it.
    discount_by_category: quote.discountByCategory ?? {},
    markup_by_category: quote.markupByCategory ?? {},
    additional_discount_pct: quote.additionalDiscountPct,
    notes: quote.notes ?? "",
    sub_total: totals.subTotal,
    after_discount: totals.afterDiscount,
    cgst: totals.cgst,
    sgst: totals.sgst,
    round_off: totals.roundOff,
    grand_total: totals.grandTotal,
    // The letterhead it's issued on is kept with it (see QuoteState.letterhead).
    // Only a quote being issued now is stamped with today's layout. One that
    // already has a stored letterhead (an edit of an issued quote) keeps it
    // exactly as it was, stamp or no stamp.
    letterhead: quote.letterhead ?? { ...COMPANIES[quote.company], layout: PRINT_LAYOUT },
    // Quotation or proforma invoice. An older draft with no choice files as a
    // quotation — what the editor was showing.
    document_type: quote.docType ?? DEFAULT_DOCUMENT_TYPE,
    created_by: createdBy,
    sections: quote.sections.map((s) => ({
      section_key: s.id,
      letter: s.letter,
      header: s.header,
    })),
    // Order is meaningful — the function turns array position into sort_order.
    lines: quote.lines.map((l) => ({
      section_key: l.sectionId,
      is_custom: l.isCustom,
      category: l.category,
      description: l.description,
      qty: l.qty,
      unit: l.unit,
      list_price: l.listPrice,
      discount_pct: l.discountPct,
      markup_pct: l.markupPct,
      price_unit_basis: l.priceUnitBasis,
      od_mm: l.odMM ?? null,
      disc_price: l.discPrice,
      amount: l.amount,
      unit_label: l.unitLabel,
    })),
  };
}

/**
 * Interpret the RPC's jsonb reply.
 *
 * Anything unrecognised throws. A save that appears to succeed when it didn't is
 * the worst outcome available here — the rep would believe the quote is archived.
 */
export function parseSaveResult(data: unknown): SaveQuoteResult {
  const r = data as
    | { status?: string; id?: string; updated_at?: string; created_by?: string }
    | null;
  if (!r || typeof r !== "object" || typeof r.status !== "string") {
    throw new Error("Unexpected reply from the server while saving.");
  }
  if (r.status === "conflict") {
    throw new QuoteConflictError(r.updated_at ?? "", r.created_by ?? "");
  }
  if (r.status === "ok" && r.id) {
    return { id: r.id, updatedAt: r.updated_at ?? "" };
  }
  throw new Error(`Unexpected save status "${r.status}".`);
}
