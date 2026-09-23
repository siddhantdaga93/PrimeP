// Translating a quote to and from the shape the save_quote RPC speaks.
//
// Separate from quotesRepo.ts so it carries no dependency on the Supabase client:
// this is the part worth unit-testing, and importing the client would drag a
// websocket runtime into the test process for no benefit.
import type { PersistedQuote } from "../state/quoteReducer";
import { COMPANIES } from "./companies";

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
    // discount_by_category was dropped client-side — each line carries its own
    // discountPct now, no per-category grouping. Not sent here at all; the
    // save_quote RPC coalesces the column to '{}' when the key is absent, so
    // no migration was needed to stop writing it.
    additional_discount_pct: quote.additionalDiscountPct,
    notes: quote.notes ?? "",
    sub_total: totals.subTotal,
    after_discount: totals.afterDiscount,
    cgst: totals.cgst,
    sgst: totals.sgst,
    round_off: totals.roundOff,
    grand_total: totals.grandTotal,
    // The letterhead it's issued on is kept with it (see QuoteState.letterhead).
    letterhead: quote.letterhead ?? COMPANIES[quote.company],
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
