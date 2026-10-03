// Everything QuotationPrint needs, derived from a saved quote.
//
// The preview screen derives these from live editor state; downloading from the
// archive has to derive them from a quote that was never loaded into the
// editor. Both go through here so a downloaded PDF can't drift from what the
// preview prints.
import type { Totals } from "./pricing";
import { COMPANIES, PRINT_LAYOUT, type CompanyInfo } from "./companies";
import { printedQuoteNumber } from "./revision";
import { parseDocumentType, type DocumentType } from "./documentType";
import {
  resolvedFreight,
  resolvedPayment,
  resolvedSignatory,
  type PersistedQuote,
} from "../state/quoteReducer";
import type { ResolvedTerms } from "../components/QuotationPrint";

export type QuoteDocument = {
  letterhead: CompanyInfo;
  customer: PersistedQuote["customer"];
  lines: PersistedQuote["lines"];
  totals: Totals;
  terms: ResolvedTerms;
  signatoryName: string;
  quoteNumber: string;
  notes: string;
  /** null = issued before the choice existed: prints its original wording. */
  docType: DocumentType | null;
  /** True for a quote issued before the current print layout: print it as it was sent. */
  legacyLayout: boolean;
};

export function quoteDocument(q: PersistedQuote): QuoteDocument {
  return {
    // Stored with the quote; only a quote not yet issued falls back to the
    // company's current details.
    letterhead: q.letterhead ?? COMPANIES[q.company ?? "PPF"],
    customer: q.customer,
    lines: q.lines,
    totals: q.totals,
    terms: {
      gst: q.terms.gst,
      freight: resolvedFreight(q.terms),
      insurance: q.terms.insurance,
      payment: resolvedPayment(q.terms),
      delivery: q.terms.delivery,
      inspection: q.terms.inspection,
      unload: q.terms.unload,
      // Quotes saved before validity existed have no such field.
      validity: q.terms.validity ?? "",
    },
    signatoryName: resolvedSignatory(q.signatory),
    quoteNumber: q.quoteNumber ?? "",
    notes: q.notes ?? "",
    docType: parseDocumentType(q.docType),
    legacyLayout: isLegacyLayout(q.letterhead),
  };
}

/**
 * The browser names a saved PDF after the page title, so this is the file name.
 * Slashes are the catch: quote numbers look like "PPF /12/2026-27", and a slash
 * in a file name is either rejected or silently mangled.
 */
export function downloadFileName(
  quotes: { quoteNumber: string; customerName: string; contactName?: string }[],
  today = new Date()
): string {
  const clean = (s: string) =>
    s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s*-\s*/g, "-").replace(/\s+/g, " ").trim();
  if (quotes.length === 1) {
    const [q] = quotes;
    // Named as printed — the customer sees the file name too.
    return (
      clean([printedQuoteNumber(q.quoteNumber), q.customerName.trim() || (q.contactName ?? "")].filter(Boolean).join(" ")) ||
      "Quotation"
    );
  }
  const date = today.toISOString().slice(0, 10);
  return `Quotations (${quotes.length}) ${date}`;
}

/**
 * A stored letterhead with no layout stamp was issued before layout 2. A quote
 * with no stored letterhead is not issued yet, so it gets the current layout.
 */
export function isLegacyLayout(letterhead: CompanyInfo | null | undefined): boolean {
  return letterhead != null && letterhead.layout !== PRINT_LAYOUT;
}
