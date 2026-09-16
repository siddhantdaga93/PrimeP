// Everything QuotationPrint needs, derived from a saved quote.
//
// The preview screen derives these from live editor state; downloading from the
// archive has to derive them from a quote that was never loaded into the
// editor. Both go through here so a downloaded PDF can't drift from what the
// preview prints.
import { computeTotals, type Totals } from "./pricing";
import {
  resolvedFreight,
  resolvedPayment,
  resolvedSignatory,
  type PersistedQuote,
} from "../state/quoteReducer";
import type { ResolvedTerms } from "../components/QuotationPrint";

export type QuoteDocument = {
  company: PersistedQuote["company"];
  customer: PersistedQuote["customer"];
  lines: PersistedQuote["lines"];
  totals: Totals;
  terms: ResolvedTerms;
  signatoryName: string;
  quoteNumber: string;
  notes: string;
};

export function quoteDocument(q: PersistedQuote): QuoteDocument {
  return {
    company: q.company ?? "PPF",
    customer: q.customer,
    lines: q.lines,
    totals: computeTotals(q.lines, q.additionalDiscountPct),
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
  };
}

/**
 * The browser names a saved PDF after the page title, so this is the file name.
 * Slashes are the catch: quote numbers look like "PPF /12/2026-27", and a slash
 * in a file name is either rejected or silently mangled.
 */
export function downloadFileName(
  quotes: { quoteNumber: string; customerName: string }[],
  today = new Date()
): string {
  const clean = (s: string) =>
    s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s*-\s*/g, "-").replace(/\s+/g, " ").trim();
  if (quotes.length === 1) {
    const [q] = quotes;
    return clean([q.quoteNumber, q.customerName].filter(Boolean).join(" ")) || "Quotation";
  }
  const date = today.toISOString().slice(0, 10);
  return `Quotations (${quotes.length}) ${date}`;
}
