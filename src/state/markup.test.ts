// A line's discountPct and markupPct are meant to be mutually exclusive —
// a line reads as either discounted off our own list price or marked up
// from someone else's, never both — and neither is ever shared across a
// category: each line's own value, touched one row at a time (a category
// discount used to fan out to every product in it; removed, since two
// products in the same category can genuinely need different discounts for
// the same customer). Covered here as reducer behaviour, since both rules
// live entirely in quoteReducer.ts.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { makeInitialState, quoteReducer, defaultDescription } from "./quoteReducer";
import { lineAmount } from "../lib/pricing";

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

  it("keeps the document's own wording even when a catalogue row matched", () => {
    // A trading list is someone else's document being transcribed, and the
    // match behind it is a best-effort guess — tested against a real 91-line
    // list, 31 plainly-PVC rows matched to PPR_FITTING. Printing catalogue
    // wording over that turns a wrong guess into a wrong product name at a
    // right-looking price, which is far harder to spot than an unmatched row.
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: hdpe,
      description: "hdpe pipe cheap rate 32mm class 11",
      qty: 1,
      unit: hdpe.unit,
      listPrice: 500,
      markupPct: 0,
    });
    expect(state.lines[0].description).toBe("hdpe pipe cheap rate 32mm class 11");
    // Still grouped by the match — only the wording comes from the document.
    expect(state.lines[0].category).toBe(hdpe.category);
    expect(state.lines[0].isCustom).toBe(false);
  });

  it("falls back to catalogue wording only when the document gave none", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: hdpe,
      description: "   ",
      qty: 1,
      unit: hdpe.unit,
      listPrice: 500,
      markupPct: 0,
    });
    expect(state.lines[0].description).toBe(defaultDescription(hdpe));
  });

  it("never rescales the document's price by a matched row's length basis", () => {
    // listPrice here is the document's own final per-unit price. Inheriting a
    // PER_LENGTH_6M row's basis would multiply a LENGTH line by six.
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: hdpe,
      description: "Some pipe sold by length",
      qty: 1,
      unit: "LENGTH",
      listPrice: 500,
      markupPct: 0,
    });
    expect(lineAmount(state.lines[0])).toBe(500);
  });

  it("never rescales an unmatched line's price by length either", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      row: null,
      description: "Some unmatched item sold by length",
      qty: 2,
      unit: "LENGTH",
      listPrice: 300,
      markupPct: 0,
    });
    expect(lineAmount(state.lines[0])).toBe(600);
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

  it("setting discountPct never touches other lines in the same category", () => {
    // The bug report this exists to close: two PVC fittings in the same
    // category can genuinely need different discounts for the same
    // customer, and editing one line's Disc % used to silently apply it to
    // every other line in that category too.
    let state = quoteWithTwoHdpeLines();
    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { discountPct: 12 },
    });
    expect(state.lines[0].discountPct).toBe(12);
    expect(state.lines[1].discountPct).toBe(0);
    expect(state.lines[1].markupPct).toBe(0);
  });

  it("setting discountPct on a line only clears that same line's markup", () => {
    let state = quoteWithTwoHdpeLines();
    state = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { markupPct: 40 },
    });
    state = quoteReducer(state, {
      // A discount on the OTHER line must not reach back and touch line 0's
      // markup — that's exactly the category-wide fan-out this removed.
      type: "UPDATE_LINE",
      id: state.lines[1].id,
      patch: { discountPct: 10 },
    });
    expect(state.lines[0].markupPct).toBe(40);
    expect(state.lines[0].discountPct).toBe(0);
    expect(state.lines[1].discountPct).toBe(10);
    expect(state.lines[1].markupPct).toBe(0);
  });
});
