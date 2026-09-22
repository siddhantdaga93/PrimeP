import { describe, it, expect } from "vitest";
import {
  netBasic,
  lineAmount,
  computeTotals,
  round2,
  clampDiscount,
  coerceQty,
} from "./pricing";
import type { LineItem } from "../data/types";

function line(partial: Partial<LineItem>): LineItem {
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
      const nb = netBasic(c.listPrice, c.unit, c.disc);
      expect(nb).toBe(c.expectedNetBasic);
      const amt = lineAmount(
        line({ listPrice: c.listPrice, unit: c.unit, discountPct: c.disc, qty: c.qty })
      );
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
    const t = computeTotals(items);
    expect(t.subTotal).toBe(205410);
    expect(t.cgst).toBe(round2(205410 * 0.09));
    expect(t.sgst).toBe(round2(205410 * 0.09));
    // Issued quotes go out at a whole rupee — 242383.80 is presented as 242384
    // with the 0.20 shown on its own ROUND OFF line.
    expect(t.grandTotal).toBe(Math.round(205410 + t.cgst + t.sgst));
  });

  it("empty quote yields 0 totals (no NaN)", () => {
    const t = computeTotals([]);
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
    const t = computeTotals(items);
    expect(t.grandTotal).toBe(242384);
    expect(t.roundOff).toBe(0.2);
    expect(Number.isInteger(t.grandTotal)).toBe(true);
  });

  describe("against the issued quote Minimines Cleantech Solutions 64", () => {
    // One line standing in for that quote's whole item list, so the totals chain
    // can be checked end to end against a document actually sent to a customer.
    const items = [line({ listPrice: 2358400, unit: "NOS", discountPct: 0, qty: 1 })];

    it("applies the additional discount after the category discounts", () => {
      const t = computeTotals(items, 10);
      expect(t.subTotal).toBe(2358400);
      expect(t.afterDiscount).toBe(2122560);
    });

    it("charges GST on the discounted figure, not the sub total", () => {
      const t = computeTotals(items, 10);
      expect(t.cgst).toBe(191030.4);
      expect(t.sgst).toBe(191030.4);
    });

    it("reaches the printed grand total of 25,04,621", () => {
      const t = computeTotals(items, 10);
      expect(t.roundOff).toBe(0.2);
      expect(t.grandTotal).toBe(2504621);
    });

    it("leaves the sub total untouched when no additional discount is given", () => {
      const t = computeTotals(items);
      expect(t.afterDiscount).toBe(t.subTotal);
      expect(t.additionalDiscountPct).toBe(0);
    });
  });
});

describe("markup (a line priced from someone else's cost, marked up rather than discounted)", () => {
  it("adds the percentage on top of list price, not off it", () => {
    // 600 + 30% = 780, per the worked example this was built from.
    expect(netBasic(600, "NOS", 0, "PER_PIECE", undefined, 30)).toBe(780);
  });

  it("composes with lengthFactor the same way discount does", () => {
    // 100/mtr at the 6m default length, +25% = 100*6*1.25 = 750.
    expect(netBasic(100, "LENGTH", 0, "PER_LENGTH_6M", undefined, 25)).toBe(750);
  });

  it("is 0 by default — an existing line's price is unaffected", () => {
    expect(netBasic(600, "NOS", 0, "PER_PIECE")).toBe(600);
  });

  it("lineAmount reads markupPct off the line", () => {
    const marked = line({ listPrice: 600, unit: "NOS", priceUnitBasis: "PER_PIECE", markupPct: 30, qty: 2 });
    expect(lineAmount(marked)).toBe(1560); // 780 * 2
  });

  it("composes with discount rather than picking one, if a line ever had both", () => {
    // Not a state the UI lets a rep reach (quoteReducer keeps the two
    // mutually exclusive), but the formula itself has to stay well-defined:
    // 600 * (1 - 0.10) * (1 + 0.30) = 702.
    expect(netBasic(600, "NOS", 10, "PER_PIECE", undefined, 30)).toBe(702);
  });
});

describe("every rounding favours the seller (rounds up, never to nearest)", () => {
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
    expect(netBasic(10001, "MTR", 99, "PER_METER")).toBe(101);
    // A genuinely whole raw price is never bumped up a rupee it isn't owed.
    expect(netBasic(1001, "MTR", 0, "PER_METER")).toBe(1001);
  });

  it("the grand total rounds up, never down, however small the remainder", () => {
    // listPrice 100.02 -> netBasic ceils the per-unit price to 101 first (its
    // own rounding step), then +9%+9% GST on 101 lands at 119.18 before the
    // final rounding — a remainder round-to-nearest would floor to 119. The
    // house rule takes the whole rupee above instead.
    const items = [line({ listPrice: 100.02, unit: "NOS", priceUnitBasis: "PER_PIECE", qty: 1 })];
    const t = computeTotals(items);
    expect(t.afterDiscount + t.cgst + t.sgst).toBe(119.18);
    expect(t.grandTotal).toBe(120);
    expect(t.grandTotal).toBeGreaterThan(Math.round(t.afterDiscount + t.cgst + t.sgst));
  });

  it("netBasic rounds per-unit BEFORE multiplying by qty", () => {
    // 345*6*0.55 = 1138.5 -> 1139, then *50 = 56950 (not 56925)
    expect(netBasic(345, "LENGTH", 45)).toBe(1139);
    expect(lineAmount(line({ listPrice: 345, unit: "LENGTH", discountPct: 45, qty: 50 }))).toBe(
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
    expect(netBasic(7050, "LENGTH", 0, "PER_LENGTH_10FT", "CASING")).toBe(7050);
    expect(
      lineAmount(
        line({
          listPrice: 7050,
          unit: "LENGTH",
          priceUnitBasis: "PER_LENGTH_10FT",
          category: "CASING",
          qty: 2,
        })
      )
    ).toBe(14100);
  });

  it("DWC drain 150 SN8 = 528/m at MTR (factor 1)", () => {
    expect(netBasic(528, "MTR", 0, "PER_METER", "DWC_DRAIN")).toBe(528);
  });

  it("DWC drain at LENGTH defaults to the 6m standard length for PER_METER", () => {
    // 430 * 6 = 2580 — same generalized default the old hardcoded ×6 used.
    expect(netBasic(430, "LENGTH", 0, "PER_METER", "DWC_DRAIN")).toBe(2580);
  });

  it("ASTM 4\" SCH80 = 903/m", () => {
    expect(netBasic(903, "MTR", 0, "PER_METER", "ASTM")).toBe(903);
  });

  it("PPH 110 PN16 = 3655/m", () => {
    expect(netBasic(3655, "MTR", 0, "PER_METER", "PPH")).toBe(3655);
  });

  it("MDPE Saddle 90 brass = 126 (PER_PIECE, factor 1 regardless of unit)", () => {
    expect(netBasic(126, "NOS", 0, "PER_PIECE", "MDPE_SADDLE")).toBe(126);
  });

  it("3-arg netBasic (no basis given) keeps the old hardcoded ×6 for LENGTH", () => {
    expect(netBasic(345, "LENGTH", 45)).toBe(1139); // same as the v1 Q269 row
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
      const shown = netBasic(
        row.listPrice,
        row.unit,
        row.discountPct,
        row.priceUnitBasis,
        row.category,
        row.markupPct
      );
      expect(lineAmount(row)).toBe(shown * c.qty);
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
    const totals = computeTotals(rows, 0);
    expect(totals.subTotal).toBe(rows.reduce((s, r) => s + lineAmount(r), 0));
  });
});
