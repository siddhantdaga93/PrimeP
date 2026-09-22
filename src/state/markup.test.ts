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
  // A trading row never touches the catalogue: no lookup, no match, no
  // category. It is someone else's document transcribed into our quote, so
  // every row lands as a plain custom line — which is also what leaves the
  // description, unit and price editable for the rep afterward.
  it("always lands as a custom line, whatever the row says", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      // Worded exactly like a catalogue item; still must not become one.
      description: defaultDescription(hdpe),
      qty: 5,
      unit: hdpe.unit,
      listPrice: 999,
      markupPct: 0,
    });
    expect(state.lines[0].isCustom).toBe(true);
    expect(state.lines[0].category).toBe("CUSTOM");
    expect(state.lines[0].sectionId).toBe("CUSTOM");
  });

  it("uses the document's price, never a catalogue one", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      description: "HDPE Pipe PE100 32MM SDR11",
      qty: 5,
      unit: hdpe.unit,
      listPrice: 999, // deliberately not hdpe.listPricePerUnit
      markupPct: 0,
    });
    expect(state.lines[0].listPrice).toBe(999);
    expect(state.lines[0].listPrice).not.toBe(hdpe.listPricePerUnit);
  });

  it("keeps the document's own wording verbatim", () => {
    // Tested against a real 91-line quote: 31 rows reading "COUPLER 2\"
    // (63MM)" / "ELBOW HW ..." were matched to PPR_FITTING when they were
    // plainly Spectra PVC fittings. Rewording a row into catalogue phrasing
    // turns a wrong guess into a wrong product name at a right-looking
    // price, which is far harder to spot.
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      description: "PVC COLLER 63MM ,6 Kg Pressure",
      qty: 1,
      unit: "NOS",
      listPrice: 75,
      markupPct: 0,
    });
    expect(state.lines[0].description).toBe("PVC COLLER 63MM ,6 Kg Pressure");
  });

  it("names a row the document left blank rather than dropping it", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      description: "   ",
      qty: 1,
      unit: "NOS",
      listPrice: 500,
      markupPct: 0,
    });
    expect(state.lines).toHaveLength(1);
    expect(state.lines[0].description).toBe("Item from price list");
  });

  it("sets the given markup as this line's own value, discount left at 0", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      description: "x",
      qty: 1,
      unit: hdpe.unit,
      listPrice: 500,
      markupPct: 30,
    });
    expect(state.lines[0].markupPct).toBe(30);
    expect(state.lines[0].discountPct).toBe(0);
  });

  it("never rescales the document's price by length", () => {
    // listPrice is the document's own final per-unit price. A PER_LENGTH_6M
    // basis would multiply a LENGTH line by six.
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      description: "Some pipe sold by length",
      qty: 2,
      unit: "LENGTH",
      listPrice: 300,
      markupPct: 0,
    });
    expect(lineAmount(state.lines[0])).toBe(600);
  });

  it("keeps a row priced 0 — a real row, not a missing one", () => {
    const state = quoteReducer(makeInitialState(config), {
      type: "ADD_TRADING_LINE",
      description: "MDPE Collar 25mm",
      qty: 30,
      unit: "NOS",
      listPrice: 0,
      markupPct: 0,
    });
    expect(state.lines).toHaveLength(1);
    expect(state.lines[0].listPrice).toBe(0);
    expect(lineAmount(state.lines[0])).toBe(0);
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
