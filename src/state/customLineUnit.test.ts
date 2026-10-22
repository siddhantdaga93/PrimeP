// A custom line's price is the price for one unit, whatever the unit says.
//
// PPF/549: two custom lines for 5-metre pipe, unit LENGTH, typed price 3,544
// and 4,664. Custom lines used to default to "price is per 6 metre length", so
// the typed price was multiplied by 6 (21,264 and 27,984) and the quote came
// out about 90 lakh too high.
import { describe, it, expect } from "vitest";
import { makeInitialState, quoteReducer, type QuoteState } from "./quoteReducer";
import { loadSeed } from "../data/sheet";
import type { LineItem } from "../data/types";

const { config } = loadSeed();

function addCustom(state: QuoteState, patch: Partial<LineItem>): QuoteState {
  return quoteReducer(state, { type: "ADD_CUSTOM_LINE", patch });
}

describe("a custom line is priced per unit, never times six", () => {
  it("LENGTH with a typed price: Disc. Price is the typed price (PPF/549)", () => {
    let s = addCustom(makeInitialState(config), {
      description: "50MM SCH-40 5MTR",
      qty: 220,
      unit: "LENGTH",
      listPrice: 3544,
    });
    expect(s.lines[0].discPrice).toBe(3544);
    expect(s.lines[0].amount).toBe(779680);

    s = addCustom(s, { description: "50MM SCH-80 5MTR", qty: 220, unit: "LENGTH", listPrice: 4664 });
    expect(s.lines[1].discPrice).toBe(4664);
    expect(s.lines[1].amount).toBe(1026080);
    expect(s.totals.subTotal).toBe(1805760);
  });

  it("choosing LENGTH on the '+ Add custom line' button's line does not multiply", () => {
    let s = quoteReducer(makeInitialState(config), { type: "ADD_CUSTOM_LINE" });
    const id = s.lines[0].id;
    s = quoteReducer(s, { type: "UPDATE_LINE", id, patch: { listPrice: 500 } });
    s = quoteReducer(s, { type: "UPDATE_LINE", id, patch: { unit: "LENGTH" } });
    expect(s.lines[0].discPrice).toBe(500);
  });

  it("a discount still applies to the typed price, and nothing else does", () => {
    const s = addCustom(makeInitialState(config), { qty: 10, unit: "LENGTH", listPrice: 1000 });
    const out = quoteReducer(s, {
      type: "UPDATE_LINE",
      id: s.lines[0].id,
      patch: { discountPct: 10 },
    });
    expect(out.lines[0].discPrice).toBe(900);
    expect(out.lines[0].amount).toBe(9000);
  });

  it("an older custom line still saved as 'per 6 metres' drops it once a unit is picked", () => {
    let s = addCustom(makeInitialState(config), { qty: 1, unit: "NOS", listPrice: 100 });
    const id = s.lines[0].id;
    // As the archive hands one back from before this change.
    s = {
      ...s,
      lines: s.lines.map((l) => ({ ...l, priceUnitBasis: "PER_LENGTH_6M" as const })),
    };
    s = quoteReducer(s, { type: "UPDATE_LINE", id, patch: { unit: "LENGTH" } });
    expect(s.lines[0].priceUnitBasis).toBe("PER_PIECE");
    expect(s.lines[0].discPrice).toBe(100);
  });

  it("an older line is left exactly as issued until someone touches its unit", () => {
    const s0 = addCustom(makeInitialState(config), { qty: 2, unit: "LENGTH", listPrice: 100 });
    const old: QuoteState = {
      ...s0,
      lines: s0.lines.map((l) => ({
        ...l,
        priceUnitBasis: "PER_LENGTH_6M" as const,
        discPrice: 600,
        amount: 1200,
      })),
    };
    // A quantity edit alone keeps the stored price.
    const s = quoteReducer(old, { type: "UPDATE_LINE", id: old.lines[0].id, patch: { qty: 3 } });
    expect(s.lines[0].discPrice).toBe(600);
    expect(s.lines[0].amount).toBe(1800);
  });
});
