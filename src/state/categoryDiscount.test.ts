// "Discount by category": setting 25% for PPR gives every PPR line 25%; one
// line can then be changed on its own without touching the rest.
import { describe, it, expect } from "vitest";
import { makeInitialState, persistedQuote, quoteReducer, type QuoteState } from "./quoteReducer";
import { loadSeed } from "../data/sheet";
import { toPaisa } from "../lib/pricing";

const { config, prices } = loadSeed();
const ppr = prices.filter((p) => p.category === "PPR").slice(0, 5);
const other = prices.find((p) => p.category === "HDPE")!;

function quoteWithFivePpr(): QuoteState {
  let s = makeInitialState(config);
  for (const row of ppr) s = quoteReducer(s, { type: "ADD_LINE", row, unit: "MTR", qty: 10 });
  return quoteReducer(s, { type: "ADD_LINE", row: other, unit: "MTR", qty: 10 });
}
const pprLines = (s: QuoteState) => s.lines.filter((l) => l.category === "PPR");

describe("discount by category", () => {
  it("25% on PPR goes on all five PPR lines, re-priced, and nothing else", () => {
    const s = quoteReducer(quoteWithFivePpr(), { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 25 });
    expect(pprLines(s).map((l) => l.discountPct)).toEqual([25, 25, 25, 25, 25]);
    pprLines(s).forEach((l, i) => {
      // Kept to the paisa now, not rounded to a whole rupee (owner
      // instruction, 29 Sep 2026 — see pricing.ts's Rounding type).
      expect(l.discPrice).toBe(toPaisa(ppr[i].listPricePerUnit * 0.75));
      expect(l.amount).toBe(l.discPrice * 10);
    });
    expect(s.lines.find((l) => l.category === "HDPE")!.discountPct).toBe(0);
    expect(s.totals.subTotal).toBe(s.lines.reduce((a, l) => a + l.amount, 0));
  });

  it("changing one line afterwards changes that line only", () => {
    let s = quoteReducer(quoteWithFivePpr(), { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 25 });
    const id = pprLines(s)[2].id;
    s = quoteReducer(s, { type: "UPDATE_LINE", id, patch: { discountPct: 30 } });
    expect(pprLines(s).map((l) => l.discountPct)).toEqual([25, 25, 30, 25, 25]);
    expect(s.discountByCategory.PPR).toBe(25);
  });

  it("setting the category again applies to all of them, including the one set separately", () => {
    let s = quoteReducer(quoteWithFivePpr(), { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 25 });
    s = quoteReducer(s, { type: "UPDATE_LINE", id: pprLines(s)[0].id, patch: { discountPct: 30 } });
    s = quoteReducer(s, { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 20 });
    expect(pprLines(s).map((l) => l.discountPct)).toEqual([20, 20, 20, 20, 20]);
  });

  it("a PPR line added later starts at the category's discount", () => {
    let s = quoteReducer(quoteWithFivePpr(), { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 25 });
    s = quoteReducer(s, { type: "ADD_LINE", row: prices.filter((p) => p.category === "PPR")[6], unit: "MTR", qty: 1 });
    expect(s.lines[s.lines.length - 1].discountPct).toBe(25);
  });

  it("clears a line's markup, since a line is discounted or marked up, never both", () => {
    let s = quoteWithFivePpr();
    s = quoteReducer(s, { type: "UPDATE_LINE", id: pprLines(s)[0].id, patch: { markupPct: 10 } });
    s = quoteReducer(s, { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 5 });
    expect(pprLines(s)[0]).toMatchObject({ discountPct: 5, markupPct: 0 });
  });

  it("is kept with the quote: saved, reopened, duplicated", () => {
    const s = quoteReducer(quoteWithFivePpr(), { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 25 });
    const reopened = quoteReducer(makeInitialState(config), { type: "RESTORE", payload: persistedQuote(s) });
    expect(reopened.discountByCategory).toEqual({ PPR: 25 });
    expect(reopened.lines).toEqual(s.lines);
  });

  it("an old draft without it opens with none set", () => {
    const { discountByCategory: _d, ...old } = persistedQuote(quoteWithFivePpr());
    void _d;
    const s = quoteReducer(makeInitialState(config), { type: "RESTORE", payload: old as never });
    expect(s.discountByCategory).toEqual({});
  });
});

describe("markup by category", () => {
  it("mirrors discount by category: applies to the group, clears any discount", () => {
    let s = quoteWithFivePpr();
    s = quoteReducer(s, { type: "UPDATE_LINE", id: pprLines(s)[0].id, patch: { discountPct: 10 } });
    s = quoteReducer(s, { type: "SET_CATEGORY_MARKUP", group: "PPR", pct: 8 });
    expect(pprLines(s).map((l) => l.markupPct)).toEqual([8, 8, 8, 8, 8]);
    expect(pprLines(s).map((l) => l.discountPct)).toEqual([0, 0, 0, 0, 0]);
    expect(s.markupByCategory.PPR).toBe(8);
    expect(s.discountByCategory.PPR).toBeUndefined();
  });

  it("setting a discount after a markup clears the markup for that group", () => {
    let s = quoteReducer(quoteWithFivePpr(), { type: "SET_CATEGORY_MARKUP", group: "PPR", pct: 8 });
    s = quoteReducer(s, { type: "SET_CATEGORY_DISCOUNT", group: "PPR", pct: 15 });
    expect(pprLines(s).map((l) => l.discountPct)).toEqual([15, 15, 15, 15, 15]);
    expect(pprLines(s).map((l) => l.markupPct)).toEqual([0, 0, 0, 0, 0]);
    expect(s.discountByCategory.PPR).toBe(15);
    expect(s.markupByCategory.PPR).toBeUndefined();
  });
});

describe("discount by category — custom lines grouped by first word", () => {
  function quoteWithCustomLines(): QuoteState {
    let s = makeInitialState(config);
    s = quoteReducer(s, { type: "ADD_CUSTOM_LINE", patch: { description: "FRP Flange 100mm" } });
    s = quoteReducer(s, { type: "ADD_CUSTOM_LINE", patch: { description: "FRP Elbow" } });
    s = quoteReducer(s, { type: "ADD_CUSTOM_LINE", patch: { description: "PPC Valve" } });
    return s;
  }
  const byDesc = (s: QuoteState, description: string) =>
    s.lines.find((l) => l.description === description)!;

  it("a discount set for one word's group leaves a different word's group untouched", () => {
    let s = quoteReducer(quoteWithCustomLines(), {
      type: "SET_CATEGORY_DISCOUNT",
      group: "CUSTOM:FRP",
      pct: 12,
    });
    expect(byDesc(s, "FRP Flange 100mm").discountPct).toBe(12);
    expect(byDesc(s, "FRP Elbow").discountPct).toBe(12);
    expect(byDesc(s, "PPC Valve").discountPct).toBe(0);
  });

  it("a custom line added with a description already in a discounted group starts with it", () => {
    let s = quoteReducer(quoteWithCustomLines(), {
      type: "SET_CATEGORY_DISCOUNT",
      group: "CUSTOM:FRP",
      pct: 12,
    });
    s = quoteReducer(s, { type: "ADD_CUSTOM_LINE", patch: { description: "FRP Tee" } });
    expect(byDesc(s, "FRP Tee").discountPct).toBe(12);
  });
});
