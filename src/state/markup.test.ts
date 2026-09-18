// A line's discountPct and markupPct are meant to be mutually exclusive —
// a line reads as either discounted off our own list price or marked up
// from someone else's, never both — and markupPct is deliberately never
// shared across a category the way discountPct is. Covered here as reducer
// behaviour, since both rules live entirely in quoteReducer.ts.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { makeInitialState, quoteReducer, defaultDescription } from "./quoteReducer";

const { prices, config } = loadSeed();
const hdpe = prices.find((p) => p.category === "HDPE")!;
const anotherHdpe = prices.find((p) => p.category === "HDPE" && p !== hdpe)!;

function quoteWithTwoHdpeLines() {
  let state = makeInitialState(config);
  state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: hdpe.unit, qty: 1 });
  state = quoteReducer(state, { type: "ADD_LINE", row: anotherHdpe, unit: anotherHdpe.unit, qty: 1 });
  return state;
}

describe("ADD_TRADING_LINE", () => {
  it("uses the document's price, not the matched row's list price", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: hdpe,
      description: "HDPE Pipe PE100 32MM SDR11",
      qty: 5,
      unit: hdpe.unit,
      listPrice: 999, // deliberately not hdpe.listPricePerUnit
      markupPct: 0,
    });
    expect(state.lines[0].listPrice).toBe(999);
    expect(state.lines[0].category).toBe(hdpe.category);
    expect(state.lines[0].isCustom).toBe(false);
  });

  it("sets the batch markup as this line's own value, discount left at 0", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: hdpe,
      description: "x",
      qty: 1,
      unit: hdpe.unit,
      listPrice: 500,
      markupPct: 30,
    });
    expect(state.lines[0].markupPct).toBe(30);
    expect(state.lines[0].discountPct).toBe(0);
  });

  it("prints in our own standard wording when matched, not the document's phrasing", () => {
    // Same principle EnquiryOutcome documents: a quote reads the same
    // regardless of where the line came from, never the source's own words.
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: hdpe,
      description: "hdpe pipe cheap rate 32mm class 11",
      qty: 1,
      unit: hdpe.unit,
      listPrice: 500,
      markupPct: 0,
    });
    expect(state.lines[0].description).toBe(defaultDescription(hdpe));
  });

  it("falls back to a plain custom line when nothing matched — never drops the row", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: null,
      description: "Some item the catalogue has no match for",
      qty: 3,
      unit: "NOS",
      listPrice: 250,
      markupPct: 20,
    });
    expect(state.lines).toHaveLength(1);
    expect(state.lines[0].isCustom).toBe(true);
    expect(state.lines[0].listPrice).toBe(250);
    expect(state.lines[0].markupPct).toBe(20);
  });
});

describe("markup and discount are mutually exclusive on one line", () => {
  it("setting markupPct on a line zeroes that line's own discountPct", () => {
    let state = quoteWithTwoHdpeLines();
    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { discountPct: 15 },
    });
    expect(state.lines[0].discountPct).toBe(15);

    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { markupPct: 25 },
    });
    expect(state.lines[0].markupPct).toBe(25);
    expect(state.lines[0].discountPct).toBe(0);
  });

  it("setting markupPct never touches other lines in the same category", () => {
    // The whole point of markup being per-line: unlike discount, it must not
    // spread to every other product in the category.
    let state = quoteWithTwoHdpeLines();
    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { markupPct: 40 },
    });
    expect(state.lines[0].markupPct).toBe(40);
    expect(state.lines[1].markupPct).toBe(0);
    expect(state.lines[1].discountPct).toBe(0);
  });

  it("setting a category discount clears markupPct across the whole category", () => {
    let state = quoteWithTwoHdpeLines();
    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { markupPct: 40 },
    });
    expect(state.lines[0].markupPct).toBe(40);

    // A discount typed on the OTHER line applies category-wide (existing
    // behaviour) and must reclaim line 0's markup back to 0 in the process.
    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[1].id,
      patch: { discountPct: 10 },
    });
    expect(state.lines[0].markupPct).toBe(0);
    expect(state.lines[0].discountPct).toBe(10);
    expect(state.lines[1].discountPct).toBe(10);
  });

  it("SET_CATEGORY_DISCOUNT (the Discounts panel) also clears markup for the category", () => {
    let state = quoteWithTwoHdpeLines();
    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { markupPct: 40 },
    });
    state = quoteReducer(state, {
      type: "SET_CATEGORY_DISCOUNT",
      category: "HDPE",
      pct: 12,
    });
    expect(state.lines[0].markupPct).toBe(0);
    expect(state.lines[0].discountPct).toBe(12);
    expect(state.lines[1].discountPct).toBe(12);
  });
});
