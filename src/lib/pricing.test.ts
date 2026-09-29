import { describe, it, expect } from "vitest";
import {
  netBasic,
  lineFigures,
  computeTotals,
  round2,
  toPaisa,
  clampDiscount,
  coerceQty,
  type Rounding,
} from "./pricing";
import type { LineInputs } from "../data/types";

/** Figures for each line, as the reducer stores them when a line is set. */
function priced(items: LineInputs[], rounding: Rounding) {
  return items.map((l) => ({ ...l, ...lineFigures(l, rounding) }));
}

function line(partial: Partial<LineInputs>): LineInputs {
  return {
    id: "x",
    isCustom: false,
    sectionId: "s",
    category: "UGD_FOAM",
    description: "",
    qty: 1,
    unit: "MTR",
    listPrice: 0,
    priceUnitBasis: "PER_LENGTH_6M",
    discountPct: 0,
    markupPct: 0,
    ...partial,
  };
}

// Acceptance tests — spec §3. Must pass exactly.
describe("pricing formula (spec §3 acceptance rows)", () => {
  const cases = [
    {
      name: "110MM SN8 foam core (Q269)",
      listPrice: 345,
      unit: "LENGTH" as const,
      disc: 45,
      qty: 50,
      expectedNetBasic: 1139,
      expectedAmount: 56950,
    },
    {
      name: "160MM SN8 foam core (Q269)",
      listPrice: 692,
      unit: "LENGTH" as const,
      disc: 45,
      qty: 65,
      expectedNetBasic: 2284,
      expectedAmount: 148460,
    },
    {
      name: "110MM SN8 foam core (Q252)",
      listPrice: 345,
      unit: "LENGTH" as const,
      disc: 52,
      qty: 100,
      expectedNetBasic: 994,
      expectedAmount: 99400,
    },
    {
      name: "110MM SN8 solid wall (Q259)",
      listPrice: 365,
      unit: "MTR" as const,
      disc: 54,
      qty: 600,
      expectedNetBasic: 168,
      expectedAmount: 100800,
    },
    {
      name: "160MM 4KG agri (Q257)",
      listPrice: 560,
      unit: "LENGTH" as const,
      disc: 50,
      qty: 115,
      expectedNetBasic: 1680,
      expectedAmount: 193200,
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const nb = netBasic(c.listPrice, c.unit, c.disc, undefined, undefined, 0, "up");
      expect(nb).toBe(c.expectedNetBasic);
      const amt = lineFigures(line({ listPrice: c.listPrice, unit: c.unit, discountPct: c.disc, qty: c.qty }), "up").amount;
      expect(amt).toBe(c.expectedAmount);
    });
  }
});

describe("totals", () => {
  it("computes CGST/SGST 9% and grand total to 2dp", () => {
    const items = [
      line({ listPrice: 345, unit: "LENGTH", discountPct: 45, qty: 50 }), // 56950
      line({ listPrice: 692, unit: "LENGTH", discountPct: 45, qty: 65 }), // 148460
    ];
    const t = computeTotals(priced(items, "up"), 0, "up");
    expect(t.subTotal).toBe(205410);
    expect(t.cgst).toBe(round2(205410 * 0.09));
    expect(t.sgst).toBe(round2(205410 * 0.09));
    // Issued quotes go out at a whole rupee — 242383.80 is presented as 242384
    // with the 0.20 shown on its own ROUND OFF line.
    expect(t.grandTotal).toBe(Math.round(205410 + t.cgst + t.sgst));
  });

  it("empty quote yields 0 totals (no NaN)", () => {
    const t = computeTotals(priced([], "up"), 0, "up");
    expect(t).toEqual({
      subTotal: 0,
      additionalDiscountPct: 0,
      afterDiscount: 0,
      cgst: 0,
      sgst: 0,
      roundOff: 0,
      grandTotal: 0,
    });
  });

  it("rounds the grand total to a whole rupee and shows the difference", () => {
    // 205410 + 9% + 9% = 242383.80 -> 242384, round off +0.20
    const items = [
      line({ listPrice: 345, unit: "LENGTH", discountPct: 45, qty: 50 }),
      line({ listPrice: 692, unit: "LENGTH", discountPct: 45, qty: 65 }),
    ];
    const t = computeTotals(priced(items, "up"), 0, "up");
    expect(t.grandTotal).toBe(242384);
    expect(t.roundOff).toBe(0.2);
    expect(Number.isInteger(t.grandTotal)).toBe(true);
  });

  describe("against the issued quote Minimines Cleantech Solutions 64", () => {
    // One line standing in for that quote's whole item list, so the totals chain
    // can be checked end to end against a document actually sent to a customer.
    const items = [line({ listPrice: 2358400, unit: "NOS", discountPct: 0, qty: 1 })];

    it("applies the additional discount after the category discounts", () => {
      const t = computeTotals(priced(items, "up"), 10, "up");
      expect(t.subTotal).toBe(2358400);
      expect(t.afterDiscount).toBe(2122560);
    });

    it("charges GST on the discounted figure, not the sub total", () => {
      const t = computeTotals(priced(items, "up"), 10, "up");
      expect(t.cgst).toBe(191030.4);
      expect(t.sgst).toBe(191030.4);
    });

    it("reaches the printed grand total of 25,04,621", () => {
      const t = computeTotals(priced(items, "up"), 10, "up");
      expect(t.roundOff).toBe(0.2);
      expect(t.grandTotal).toBe(2504621);
    });

    it("leaves the sub total untouched when no additional discount is given", () => {
      const t = computeTotals(priced(items, "up"), 0, "up");
      expect(t.afterDiscount).toBe(t.subTotal);
      expect(t.additionalDiscountPct).toBe(0);
    });
  });
});

describe("markup (a line priced from someone else's cost, marked up rather than discounted)", () => {
  it("adds the percentage on top of list price, not off it", () => {
    // 600 + 30% = 780, per the worked example this was built from.
    expect(netBasic(600, "NOS", 0, "PER_PIECE", undefined, 30, "up")).toBe(780);
  });

  it("composes with lengthFactor the same way discount does", () => {
    // 100/mtr at the 6m default length, +25% = 100*6*1.25 = 750.
    expect(netBasic(100, "LENGTH", 0, "PER_LENGTH_6M", undefined, 25, "up")).toBe(750);
  });

  it("is 0 by default — an existing line's price is unaffected", () => {
    expect(netBasic(600, "NOS", 0, "PER_PIECE", undefined, 0, "up")).toBe(600);
  });

  it("lineAmount reads markupPct off the line", () => {
    const marked = line({ listPrice: 600, unit: "NOS", priceUnitBasis: "PER_PIECE", markupPct: 30, qty: 2 });
    expect(lineFigures(marked, "up").amount).toBe(1560); // 780 * 2
  });

  it("composes with discount rather than picking one, if a line ever had both", () => {
    // Not a state the UI lets a rep reach (quoteReducer keeps the two
    // mutually exclusive), but the formula itself has to stay well-defined:
    // 600 * (1 - 0.10) * (1 + 0.30) = 702.
    expect(netBasic(600, "NOS", 10, "PER_PIECE", undefined, 30, "up")).toBe(702);
  });
});

// "up" is how every quote saved before rounding modes existed was priced, and
// how those quotes must keep pricing when reopened — so the whole suite above
// and this block pin it, unchanged. The "nearest" rules every new quote uses
// are further down.
describe("legacy \"up\" mode: every rounding rounds up, never to nearest", () => {
  it("round2 rounds up a fraction Math.round would have rounded down", () => {
    // 100.001 is nowhere near the next paisa — round-to-nearest would drop
    // it to 100.00. House rule: it goes out at 100.01.
    expect(round2(100.001)).toBe(100.01);
    expect(round2(100.009)).toBe(100.01);
    // A genuinely exact figure is never bumped up a paisa it isn't owed.
    expect(round2(100)).toBe(100);
    expect(round2(0)).toBe(0);
  });

  it("netBasic rounds up a fraction Math.round would have rounded down", () => {
    // raw = 10001 * 1 * (1 - 0.99) = 100.01 — round-to-nearest gives 100;
    // the house rule rounds up, to 101.
    expect(netBasic(10001, "MTR", 99, "PER_METER", undefined, 0, "up")).toBe(101);
    // A genuinely whole raw price is never bumped up a rupee it isn't owed.
    expect(netBasic(1001, "MTR", 0, "PER_METER", undefined, 0, "up")).toBe(1001);
  });

  it("the grand total rounds up, never down, however small the remainder", () => {
    // listPrice 100.02 -> netBasic ceils the per-unit price to 101 first (its
    // own rounding step), then +9%+9% GST on 101 lands at 119.18 before the
    // final rounding — a remainder round-to-nearest would floor to 119. The
    // house rule takes the whole rupee above instead.
    const items = [line({ listPrice: 100.02, unit: "NOS", priceUnitBasis: "PER_PIECE", qty: 1 })];
    const t = computeTotals(priced(items, "up"), 0, "up");
    expect(t.afterDiscount + t.cgst + t.sgst).toBe(119.18);
    expect(t.grandTotal).toBe(120);
    expect(t.grandTotal).toBeGreaterThan(Math.round(t.afterDiscount + t.cgst + t.sgst));
  });

  it("netBasic rounds per-unit BEFORE multiplying by qty", () => {
    // 345*6*0.55 = 1138.5 -> 1139, then *50 = 56950 (not 56925)
    expect(netBasic(345, "LENGTH", 45, undefined, undefined, 0, "up")).toBe(1139);
    expect(lineFigures(line({ listPrice: 345, unit: "LENGTH", discountPct: 45, qty: 50 }), "up").amount).toBe(
      56950
    );
  });

  it("clamps discount to 0..100", () => {
    expect(clampDiscount(-5)).toBe(0);
    expect(clampDiscount(150)).toBe(100);
    expect(clampDiscount(NaN)).toBe(0);
    expect(clampDiscount(45)).toBe(45);
  });

  it("coerces qty to integer >= 1", () => {
    expect(coerceQty(0)).toBe(1);
    expect(coerceQty(-3)).toBe(1);
    expect(coerceQty(2.9)).toBe(2);
    expect(coerceQty(NaN)).toBe(1);
  });
});

// Schema v2 acceptance rows — SCHEMA_EXTENSION_v2.md §9.6. Must pass exactly.
describe("pricing formula (schema v2 — PriceUnitBasis)", () => {
  it("Casing 8\" CS = 7050/length — PER_LENGTH_10FT never re-multiplies", () => {
    expect(netBasic(7050, "LENGTH", 0, "PER_LENGTH_10FT", "CASING", 0, "up")).toBe(7050);
    expect(
      lineFigures(line({
          listPrice: 7050,
          unit: "LENGTH",
          priceUnitBasis: "PER_LENGTH_10FT",
          category: "CASING",
          qty: 2,
        }), "up").amount
    ).toBe(14100);
  });

  it("DWC drain 150 SN8 = 528/m at MTR (factor 1)", () => {
    expect(netBasic(528, "MTR", 0, "PER_METER", "DWC_DRAIN", 0, "up")).toBe(528);
  });

  it("DWC drain at LENGTH defaults to the 6m standard length for PER_METER", () => {
    // 430 * 6 = 2580 — same generalized default the old hardcoded ×6 used.
    expect(netBasic(430, "LENGTH", 0, "PER_METER", "DWC_DRAIN", 0, "up")).toBe(2580);
  });

  it("ASTM 4\" SCH80 = 903/m", () => {
    expect(netBasic(903, "MTR", 0, "PER_METER", "ASTM", 0, "up")).toBe(903);
  });

  it("PPH 110 PN16 = 3655/m", () => {
    expect(netBasic(3655, "MTR", 0, "PER_METER", "PPH", 0, "up")).toBe(3655);
  });

  it("MDPE Saddle 90 brass = 126 (PER_PIECE, factor 1 regardless of unit)", () => {
    expect(netBasic(126, "NOS", 0, "PER_PIECE", "MDPE_SADDLE", 0, "up")).toBe(126);
  });

  it("3-arg netBasic (no basis given) keeps the old hardcoded ×6 for LENGTH", () => {
    expect(netBasic(345, "LENGTH", 45, undefined, undefined, 0, "up")).toBe(1139); // same as the v1 Q269 row
  });
});

// The invariant a rep reads off every screen: the Amount column is always
// exactly qty x the Disc. Price column shown beside it — in the editor
// (LinesTable), the preview/printed quote (QuotationPrint) and the totals
// that Generate saves (computeTotals). All three call lineAmount/netBasic,
// so this pins the arithmetic those share rather than any one screen.
describe("amount is always qty x the discounted price shown", () => {
  const cases = [
    { label: "no discount, no markup", listPrice: 100, discountPct: 0, markupPct: 0, qty: 7 },
    { label: "discount only", listPrice: 155, discountPct: 10, markupPct: 0, qty: 3 },
    { label: "markup only", listPrice: 600, discountPct: 0, markupPct: 30, qty: 5 },
    { label: "discount with an odd figure", listPrice: 132, discountPct: 7.5, markupPct: 0, qty: 11 },
    { label: "price with paise", listPrice: 43.6, discountPct: 0, markupPct: 0, qty: 100 },
    { label: "full discount", listPrice: 250, discountPct: 100, markupPct: 0, qty: 4 },
  ];

  for (const c of cases) {
    it(c.label, () => {
      const row = line({
        listPrice: c.listPrice,
        discountPct: c.discountPct,
        markupPct: c.markupPct,
        qty: c.qty,
        unit: "NOS",
        priceUnitBasis: "PER_PIECE",
      });
      // What the Disc. Price column renders.
      const shown = netBasic(row.listPrice, row.unit, row.discountPct, row.priceUnitBasis, row.category, row.markupPct, "up");
      expect(lineFigures(row, "up").amount).toBe(shown * c.qty);
      // Rounded per unit and then multiplied — never the other way round,
      // which would make Amount disagree with qty x the printed price.
      expect(Number.isInteger(shown)).toBe(true);
    });
  }

  it("sub total is the sum of those same line amounts", () => {
    const rows = cases.map((c) =>
      line({
        listPrice: c.listPrice,
        discountPct: c.discountPct,
        markupPct: c.markupPct,
        qty: c.qty,
        unit: "NOS",
        priceUnitBasis: "PER_PIECE",
      })
    );
    const totals = computeTotals(priced(rows, "up"), 0, "up");
    expect(totals.subTotal).toBe(rows.reduce((s, r) => s + lineFigures(r, "up").amount, 0));
  });
});

describe("\"nearest\" mode (every quote from now on): ordinary rounding", () => {
  const piece = (listPrice: number, extra: Partial<LineInputs> = {}) =>
    line({ listPrice, unit: "NOS", priceUnitBasis: "PER_PIECE", qty: 1, ...extra });

  it("Disc. Price: 27 less 10% = 24.30, kept to the paisa — not rounded to a whole rupee", () => {
    // Only the Grand Total rounds to a whole rupee now (owner instruction, 29
    // Sep 2026) — every earlier figure, including this one, keeps its real
    // paisa value. "up" is unchanged: it replays a retired build that did
    // round every line, and must keep matching that build's own arithmetic.
    expect(netBasic(27, "NOS", 10, "PER_PIECE", undefined, 0, "nearest")).toBe(24.3);
    expect(netBasic(27, "NOS", 10, "PER_PIECE", undefined, 0, "up")).toBe(25);
  });

  it("paisa-level ties round up, otherwise plain rounding", () => {
    // 100 * (1 - 0.33335) = 66.665 -> the paisa boundary, rounds up
    expect(netBasic(100, "NOS", 33.335, "PER_PIECE", undefined, 0, "nearest")).toBe(66.67);
    // 100 * (1 - 0.33336) = 66.664 -> below the boundary, rounds down
    expect(netBasic(100, "NOS", 33.336, "PER_PIECE", undefined, 0, "nearest")).toBe(66.66);
  });

  it("isn't fooled by float noise", () => {
    // 1.005 * 100 is 100.49999999999999 in floating point.
    expect(toPaisa(1.005, "nearest")).toBe(1.01);
    // 4053 * (1 - 0.1) = 3647.7000000000003 -> kept as 3647.70, not nudged
    // up by the float noise past it.
    expect(netBasic(4053, "NOS", 10, "PER_PIECE", undefined, 0, "nearest")).toBe(3647.7);
  });

  it("markup rounds the same way", () => {
    // 100 + 12.4% = 112.4, kept to the paisa (up mode would say 113)
    expect(netBasic(100, "NOS", 0, "PER_PIECE", undefined, 12.4, "nearest")).toBe(112.4);
  });

  it("grand total rounds DOWN with a minus round-off when under 50 paise", () => {
    // 101 + 9% + 9% = 119.18 -> 119, round off -0.18
    const t = computeTotals(priced([piece(101)], "nearest"), 0, "nearest");
    expect(t.afterDiscount + t.cgst + t.sgst).toBeCloseTo(119.18, 10);
    expect(t.grandTotal).toBe(119);
    expect(t.roundOff).toBe(-0.18);
  });

  it("grand total rounds UP with a plus round-off at 50 paise and over", () => {
    // Lines now keep their real paisa Disc. Price (1138.50 and 2283.60, not
    // rounded to 1139/2284 first) — sub total 205359, +18% = 242323.62 ->
    // 242324, round off +0.38.
    const t = computeTotals(priced([
        line({ listPrice: 345, unit: "LENGTH", discountPct: 45, qty: 50 }),
        line({ listPrice: 692, unit: "LENGTH", discountPct: 45, qty: 65 }),
      ], "nearest"), 0, "nearest");
    expect(t.grandTotal).toBe(242324);
    expect(t.roundOff).toBe(0.38);
  });

  it("exactly 50 paise goes up", () => {
    // 125 + 18% = 147.50 -> 148
    const t = computeTotals(priced([piece(125)], "nearest"), 0, "nearest");
    expect(t.grandTotal).toBe(148);
    expect(t.roundOff).toBe(0.5);
  });

  it("a whole-rupee total has no round-off at all", () => {
    const t = computeTotals(priced([piece(100)], "nearest"), 0, "nearest"); // 118.00
    expect(t.grandTotal).toBe(118);
    expect(t.roundOff).toBe(0);
    expect(Object.is(t.roundOff, -0)).toBe(false);
  });

  it("GST rounds to the nearest paisa", () => {
    // 1000.05 * 9% = 90.0045 -> 90.00 (up mode would say 90.01)
    const t = computeTotals(priced([piece(1000.05, { qty: 1 })], "nearest"), 0, "nearest");
    // Disc. Price keeps its real paisa value now: 1000.05, not rounded to 1000
    expect(t.subTotal).toBe(1000.05);
    const odd = computeTotals(priced([piece(1)], "nearest"), 0.005, "nearest"); // afterDiscount 0.99995 -> 1.00
    expect(odd.afterDiscount).toBe(1);
    // Direct check of the paisa rule
    expect(toPaisa(90.0045, "nearest")).toBe(90);
    expect(toPaisa(90.0045, "up")).toBe(90.01);
    expect(t.cgst).toBe(90);
  });

  it("the Minimines quote still totals 25,04,621 (its remainder was +0.20)", () => {
    const t = computeTotals(priced([line({ listPrice: 2358400, unit: "NOS", discountPct: 0, qty: 1 })], "nearest"), 10, "nearest");
    expect(t.cgst).toBe(191030.4);
    expect(t.roundOff).toBe(0.2);
    expect(t.grandTotal).toBe(2504621);
  });

  it("the quote in the bug report: PPF/445 line 4053 x 10 = 40,530 either way", () => {
    for (const mode of ["up", "nearest"] as Rounding[]) {
      expect(lineFigures(piece(4053, { qty: 10 }), mode).amount).toBe(40530);
    }
  });

  it("grand total always = before-rounding + round-off, to the paisa", () => {
    for (let lp = 1; lp < 400; lp += 7.37) {
      const t = computeTotals(priced([piece(lp, { qty: 3 })], "nearest"), 2.5, "nearest");
      const before = t.afterDiscount + t.cgst + t.sgst;
      expect(Math.abs(t.roundOff)).toBeLessThanOrEqual(0.5);
      expect(Math.round((before + t.roundOff) * 100) / 100).toBe(t.grandTotal);
    }
  });
});

describe("amount = qty x the price shown, in both modes", () => {
  const prices = [27, 43.6, 99.99, 132, 155, 600, 1000.5, 4053];
  for (const mode of ["up", "nearest"] as Rounding[]) {
    it(mode, () => {
      for (const listPrice of prices) {
        for (const [discountPct, markupPct] of [[0, 0], [10, 0], [7.5, 0], [0, 30], [0, 12.4]]) {
          const row = line({
            listPrice,
            discountPct,
            markupPct,
            qty: 11,
            unit: "NOS",
            priceUnitBasis: "PER_PIECE",
          });
          const shown = netBasic(listPrice, "NOS", discountPct, "PER_PIECE", undefined, markupPct, mode);
          // "up" still rounds every line to a whole rupee; "nearest" only
          // goes to the paisa, so it need not be an integer any more — just
          // no more than 2 decimal places (Number(...toPrecision) sidesteps
          // float noise from re-multiplying shown * 100 here in the test).
          if (mode === "up") expect(Number.isInteger(shown)).toBe(true);
          else
            expect(Number((shown * 100).toPrecision(12))).toBe(
              Math.round(Number((shown * 100).toPrecision(12)))
            );
          expect(lineFigures(row, mode).amount).toBe(shown * 11);
        }
      }
    });
  }
});
