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
import type { CompanyKey } from "./companies";
import { supabase } from "./supabase";
import { computeTotals } from "./pricing";

export type QuoteStatus = "draft" | "sent" | "won" | "lost";

/** One row of the quotes list — enough to display without loading the lines. */
export type QuoteSummary = {
  id: string;
  quoteNumber: string;
  company: CompanyKey;
  status: QuoteStatus;
  customerName: string;
  customerCity: string;
  grandTotal: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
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
};

function requireClient() {
  if (!supabase) {
    throw new Error("Supabase isn't configured — set VITE_SUPABASE_URL and key.");
  }
  return supabase;
}

// --- save -----------------------------------------------------------------

/**
 * Insert or update a quote with its sections and lines.
 *
 * Sections and lines are deleted and rewritten rather than diffed: they're a
 * small, wholly-owned child set, and rewriting keeps ordering exact after a
 * rep has reordered or removed rows.
 */
export async function saveQuote(input: SaveQuoteInput): Promise<string> {
  const client = requireClient();
  const { quote, createdBy, status = "draft", sourceText, id } = input;
  const totals = computeTotals(quote.lines, quote.additionalDiscountPct);

  const row = {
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
    discount_by_category: quote.discountByCategory,
    additional_discount_pct: quote.additionalDiscountPct,
    notes: quote.notes ?? "",
    sub_total: totals.subTotal,
    grand_total: totals.grandTotal,
    created_by: createdBy,
    ...(sourceText ? { source_text: sourceText } : {}),
  };

  let quoteId = id;
  if (quoteId) {
    // `status` is intentionally absent here — see SaveQuoteInput.
    const { error } = await client.from("quotes").update(row).eq("id", quoteId);
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await client
      .from("quotes")
      .insert({ ...row, status })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    quoteId = data.id as string;
  }

  await client.from("quote_sections").delete().eq("quote_id", quoteId);
  await client.from("quote_lines").delete().eq("quote_id", quoteId);

  if (quote.sections.length > 0) {
    const { error } = await client.from("quote_sections").insert(
      quote.sections.map((s, i) => ({
        quote_id: quoteId,
        section_key: s.id,
        letter: s.letter,
        header: s.header,
        sort_order: i,
      }))
    );
    if (error) throw new Error(error.message);
  }

  if (quote.lines.length > 0) {
    const { error } = await client.from("quote_lines").insert(
      quote.lines.map((l, i) => ({
        quote_id: quoteId,
        section_key: l.sectionId,
        sort_order: i,
        is_custom: l.isCustom,
        category: l.category,
        description: l.description,
        qty: l.qty,
        unit: l.unit,
        list_price: l.listPrice,
        discount_pct: l.discountPct,
        price_unit_basis: l.priceUnitBasis,
        od_mm: l.odMM ?? null,
      }))
    );
    if (error) throw new Error(error.message);
  }

  return quoteId;
}

// --- list -----------------------------------------------------------------

export async function listQuotes(search = ""): Promise<QuoteSummary[]> {
  const client = requireClient();
  let query = client
    .from("quotes")
    .select(
      "id,quote_number,company,status,customer_name,customer_city,grand_total,created_by,created_at,updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(200);

  const term = search.trim();
  if (term) {
    // Match either the customer or the quote number, so a rep can search by
    // whichever they happen to remember.
    query = query.or(`customer_name.ilike.%${term}%,quote_number.ilike.%${term}%`);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data ?? []).map((r) => ({
    id: r.id,
    quoteNumber: r.quote_number,
    company: r.company as CompanyKey,
    status: r.status as QuoteStatus,
    customerName: r.customer_name,
    customerCity: r.customer_city,
    grandTotal: Number(r.grand_total),
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

// --- load -----------------------------------------------------------------

export type LoadedQuote = { id: string; quote: PersistedQuote; status: QuoteStatus };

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

  const lines: LineItem[] = (lineRows ?? []).map((l, i) => ({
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
  }));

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
    discountByCategory: (q.discount_by_category ?? {}) as Record<string, number>,
    additionalDiscountPct: Number(q.additional_discount_pct),
    notes: q.notes ?? "",
  };

  return { id: q.id, quote, status: q.status as QuoteStatus };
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
  const { data, error } = await client.rpc("next_quote_number", { p_company: company });
  if (error) throw new Error(error.message);
  return String(data);
}
