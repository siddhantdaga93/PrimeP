// A quote's figures are worked out once, when a rep sets something, then
// stored and only ever read. These pin that down through every way a quote
// comes to be on screen: built in the editor, reopened from Past quotes,
// edited, revised, duplicated, refreshed.
import { describe, it, expect } from "vitest";
import {
  makeInitialState,
  persistedQuote,
  quoteReducer,
  type PersistedQuote,
  type QuoteState,
} from "./quoteReducer";
import { loadSeed } from "../data/sheet";
import { quoteDocument } from "../lib/quoteDocument";
import { COMPANIES } from "../lib/companies";
import type { LineItem } from "../data/types";
import type { Totals } from "../lib/pricing";

const { config, prices } = loadSeed();

/**
 * An issued quote as the archive hands it back, with figures from the old
 * "round up" rule: 27 less 10% stored as 25 (today's rule would say 24).
 */
const issuedLine: LineItem = {
  id: "c1",
  isCustom: true,
  sectionId: "CUSTOM",
  category: "CUSTOM",
  description: "WIDGET",
  qty: 2,
  unit: "NOS",
  listPrice: 27,
  discountPct: 10,
  markupPct: 0,
  priceUnitBasis: "PER_PIECE",
  discPrice: 25,
  amount: 50,
  unitLabel: "NOS",
};
const issuedTotals: Totals = {
  subTotal: 50,
  additionalDiscountPct: 0,
  afterDiscount: 50,
  cgst: 4.5,
  sgst: 4.5,
  roundOff: 0,
  grandTotal: 59,
};
function issued(): PersistedQuote {
  return {
    ...persistedQuote(makeInitialState(config)),
    quoteNumber: "PPF /900/2026-27",
    lines: [issuedLine],
    totals: issuedTotals,
    letterhead: { ...COMPANIES.PPF, gstNo: "GST-AS-ISSUED" },
  };
}
function open(q: PersistedQuote = issued()): QuoteState {
  return quoteReducer(makeInitialState(config), { type: "RESTORE", payload: q });
}

describe("new work: figures worked out when a line is set", () => {
  it("a catalogue line stores its Disc. Price and Amount the moment it's added", () => {
    const row = prices.find((p) => p.category === "HDPE_EF_FITTING")!;
    const s = quoteReducer(makeInitialState(config), { type: "ADD_LINE", row, unit: "NOS", qty: 3 });
    expect(s.lines[0].discPrice).toBe(Math.round(row.listPricePerUnit));
    expect(s.lines[0].amount).toBe(s.lines[0].discPrice * 3);
    expect(s.totals.subTotal).toBe(s.lines[0].amount);
  });

  it("uses ordinary rounding: 27 less 10% is 24.30, kept to the paisa", () => {
    let s = quoteReducer(makeInitialState(config), {
      type: "ADD_CUSTOM_LINE",
      patch: { listPrice: 27, qty: 1, unit: "NOS" },
    });
    s = quoteReducer(s, { type: "UPDATE_LINE", id: s.lines[0].id, patch: { discountPct: 10 } });
    expect(s.lines[0].discPrice).toBe(24.3);
    // 24.30 + 18% = 28.68 -> 29, round off +0.32
    expect(s.totals.grandTotal).toBe(29);
    expect(s.totals.roundOff).toBe(0.32);
  });

  it("a trading line is priced with its markup", () => {
    const s = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      description: "X",
      qty: 2,
      unit: "NOS",
      listPrice: 600,
      markupPct: 30,
    });
    expect(s.lines[0].discPrice).toBe(780);
    expect(s.lines[0].amount).toBe(1560);
  });
});

describe("a saved quote: nothing is worked out again", () => {
  it("opens with every figure exactly as stored", () => {
    const s = open();
    expect(s.lines[0].discPrice).toBe(25);
    expect(s.lines[0].amount).toBe(50);
    expect(s.totals).toEqual(issuedTotals);
    expect(s.letterhead?.gstNo).toBe("GST-AS-ISSUED");
  });

  it("prints (and bulk-downloads) exactly as stored", () => {
    const doc = quoteDocument(issued());
    expect(doc.lines[0].discPrice).toBe(25);
    expect(doc.totals).toEqual(issuedTotals);
    expect(doc.letterhead.gstNo).toBe("GST-AS-ISSUED");
  });

  it("changing wording only leaves every figure alone", () => {
    let s = open();
    s = quoteReducer(s, { type: "UPDATE_LINE", id: "c1", patch: { description: "NEW WORDS" } });
    s = quoteReducer(s, { type: "SET_NOTES", value: "note" });
    s = quoteReducer(s, { type: "SET_CUSTOMER", field: "name", value: "Someone" });
    s = quoteReducer(s, { type: "SORT_LINES", key: "description" });
    expect(s.lines[0].discPrice).toBe(25);
    expect(s.totals).toEqual(issuedTotals);
  });

  it("changing qty keeps the stored price: 25 x 3 = 75, not 24 x 3", () => {
    let s = open();
    s = quoteReducer(s, { type: "UPDATE_LINE", id: "c1", patch: { qty: 3 } });
    expect(s.lines[0].discPrice).toBe(25);
    expect(s.lines[0].amount).toBe(75);
    expect(s.totals.subTotal).toBe(75);
  });

  it("changing a line's price inputs prices that line afresh — only that line", () => {
    const other: LineItem = { ...issuedLine, id: "c2", description: "OTHER" };
    let s = open({ ...issued(), lines: [issuedLine, other] });
    s = quoteReducer(s, { type: "UPDATE_LINE", id: "c1", patch: { discountPct: 10.5 } });
    expect(s.lines[0].discPrice).toBe(24.17); // 27 x 0.895 = 24.165 -> 24.17 (paisa tie rounds up)
    expect(s.lines[1].discPrice).toBe(25); // untouched, as issued
    expect(s.lines[1].amount).toBe(50);
  });

  it("setting a value to what it already is changes nothing", () => {
    let s = open();
    s = quoteReducer(s, { type: "UPDATE_LINE", id: "c1", patch: { qty: 2, listPrice: 27 } });
    s = quoteReducer(s, { type: "SET_ADDITIONAL_DISCOUNT", pct: 0 });
    expect(s.lines[0].discPrice).toBe(25);
    expect(s.totals).toEqual(issuedTotals);
  });

  it("deleting a line or changing the additional discount re-totals", () => {
    const other: LineItem = { ...issuedLine, id: "c2" };
    let s = open({ ...issued(), lines: [issuedLine, other] });
    s = quoteReducer(s, { type: "DELETE_LINE", id: "c2" });
    expect(s.totals.subTotal).toBe(50);
    s = quoteReducer(s, { type: "SET_ADDITIONAL_DISCOUNT", pct: 10 });
    expect(s.totals.afterDiscount).toBe(45);
    expect(s.lines[0].discPrice).toBe(25); // the line itself is untouched
  });

  it("Revise keeps every figure and takes today's letterhead", () => {
    let s = open();
    s = quoteReducer(s, { type: "SET_LETTERHEAD", letterhead: null });
    expect(s.lines[0].discPrice).toBe(25);
    expect(s.totals).toEqual(issuedTotals);
    expect(s.letterhead).toBeNull();
  });

  it("Duplicate keeps every figure and takes today's letterhead", () => {
    const s = open({ ...issued(), quoteNumber: "", letterhead: null });
    expect(s.lines[0].amount).toBe(50);
    expect(s.totals).toEqual(issuedTotals);
    expect(s.letterhead).toBeNull();
  });

  it("switching company drops the stored letterhead; re-picking the same one doesn't", () => {
    let s = open();
    s = quoteReducer(s, { type: "SET_COMPANY", company: "PPF" });
    expect(s.letterhead?.gstNo).toBe("GST-AS-ISSUED");
    s = quoteReducer(s, { type: "SET_COMPANY", company: "RISHI" });
    expect(s.letterhead).toBeNull();
    expect(s.lines[0].discPrice).toBe(25);
  });

  it("Reset starts clean", () => {
    const s = quoteReducer(open(), { type: "RESET" });
    expect(s.lines).toEqual([]);
    expect(s.totals.grandTotal).toBe(0);
    expect(s.letterhead).toBeNull();
  });
});

describe("drafts from the previous build (no stored figures)", () => {
  it("are filled in the way that build showed them: rounding up", () => {
    const { discPrice: _d, amount: _a, ...bare } = issuedLine;
    const old = { ...issued(), lines: [bare], letterhead: null } as unknown as PersistedQuote;
    delete (old as Partial<PersistedQuote>).totals;
    const s = open(old);
    expect(s.lines[0].discPrice).toBe(25);
    expect(s.totals.grandTotal).toBe(59);
  });
});
