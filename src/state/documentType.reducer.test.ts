// Quotation or proforma invoice, as the editor holds and saves it.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { makeInitialState, persistedQuote, quoteReducer, type PersistedQuote } from "./quoteReducer";
import { toQuotePayload } from "../lib/quotePayload";
import { quoteDocument } from "../lib/quoteDocument";
import { applyQuoteFilters, activeFilterCount, NO_FILTERS, type FilterableQuote } from "../lib/quoteFilters";

const { config } = loadSeed();
const fresh = () => makeInitialState(config);

describe("document type in the editor", () => {
  it("a new document is a quotation", () => {
    expect(fresh().docType).toBe("quotation");
  });

  it("can be switched to a proforma invoice and back", () => {
    let s = quoteReducer(fresh(), { type: "SET_DOC_TYPE", docType: "proforma" });
    expect(s.docType).toBe("proforma");
    s = quoteReducer(s, { type: "SET_DOC_TYPE", docType: "quotation" });
    expect(s.docType).toBe("quotation");
  });

  it("is saved with the quote", () => {
    const s = quoteReducer(fresh(), { type: "SET_DOC_TYPE", docType: "proforma" });
    expect(toQuotePayload(persistedQuote(s), "MUKESH").document_type).toBe("proforma");
    expect(toQuotePayload(persistedQuote(fresh()), "MUKESH").document_type).toBe("quotation");
  });

  it("comes back as saved when a quote is opened", () => {
    const saved = { ...persistedQuote(fresh()), docType: "proforma" as const };
    const s = quoteReducer(fresh(), { type: "RESTORE", payload: saved });
    expect(s.docType).toBe("proforma");
    expect(quoteDocument(persistedQuote(s)).docType).toBe("proforma");
  });

  it("a quote issued before the choice existed opens with none, and prints as it was issued", () => {
    const old = { ...persistedQuote(fresh()), docType: undefined } as unknown as PersistedQuote;
    const s = quoteReducer(fresh(), { type: "RESTORE", payload: old });
    expect(s.docType).toBeNull();
    // Held as-is while it is only being looked at, so it compares equal to how
    // it was opened…
    expect(persistedQuote(s).docType).toBeNull();
    // …and anything saved files it as a quotation, matching what the editor's
    // header shows for it.
    expect(toQuotePayload(persistedQuote(s), "MUKESH").document_type).toBe("quotation");
  });

  it("ignores junk from a hand-edited draft", () => {
    const junk = { ...persistedQuote(fresh()), docType: "receipt" } as unknown as PersistedQuote;
    expect(quoteReducer(fresh(), { type: "RESTORE", payload: junk }).docType).toBeNull();
  });
});

describe("Past quotes: Type", () => {
  const q = (t: string | null | undefined): FilterableQuote => ({
    company: "PPF",
    status: "draft",
    customerName: "ABC",
    createdBy: "RIYA",
    createdAt: "2026-08-01T10:00:00Z",
    grandTotal: 1,
    documentType: t,
  });
  const NOW = new Date("2026-08-14T12:00:00Z");
  const rows = [q("quotation"), q("proforma"), q(null), q(undefined)];

  it("counts a quote with no type as a quotation", () => {
    const only = applyQuoteFilters(rows, { ...NO_FILTERS, type: ["quotation"] }, NOW);
    expect(only).toHaveLength(3);
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, type: ["proforma"] }, NOW)).toHaveLength(1);
    expect(applyQuoteFilters(rows, { ...NO_FILTERS, type: ["proforma", "quotation"] }, NOW)).toHaveLength(4);
  });

  it("counts as a filter in use", () => {
    expect(activeFilterCount({ ...NO_FILTERS, type: ["proforma"] })).toBe(1);
  });
});
