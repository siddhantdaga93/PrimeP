// "1 NO" / "2 NOS", stored with the line like its prices; and the default
// terms for a new quote.
import { describe, it, expect } from "vitest";
import { makeInitialState, persistedQuote, quoteReducer, resolvedFreight, resolvedPayment } from "./quoteReducer";
import { loadSeed } from "../data/sheet";
import { printedUnit } from "../lib/units";
import type { LineItem } from "../data/types";

const { config, prices } = loadSeed();
const fitting = prices.find((p) => p.category === "HDPE_EF_FITTING")!;

describe("printedUnit", () => {
  it("pieces: NO for one, NOS otherwise; other units unchanged", () => {
    expect(printedUnit("NOS", 1)).toBe("NO");
    expect(printedUnit("NOS", 2)).toBe("NOS");
    expect(printedUnit("MTR", 1)).toBe("MTR");
    expect(printedUnit("LENGTH", 5)).toBe("LENGTH");
    expect(printedUnit("LTR", 1)).toBe("LTR");
  });
});

describe("unit label on a line", () => {
  it("catalogue, custom and trading lines all get it when added", () => {
    let s = quoteReducer(makeInitialState(config), { type: "ADD_LINE", row: fitting, unit: "NOS", qty: 1 });
    s = quoteReducer(s, { type: "ADD_CUSTOM_LINE", patch: { qty: 4 } });
    s = quoteReducer(s, {
      type: "ADD_TRADING_LINE",
      description: "X",
      qty: 1,
      unit: "NOS",
      listPrice: 10,
      markupPct: 0,
    });
    expect(s.lines.map((l) => l.unitLabel)).toEqual(["NO", "NOS", "NO"]);
  });

  it("follows qty and unit changes", () => {
    let s = quoteReducer(makeInitialState(config), { type: "ADD_CUSTOM_LINE" });
    const id = s.lines[0].id;
    expect(s.lines[0].unitLabel).toBe("NO");
    s = quoteReducer(s, { type: "UPDATE_LINE", id, patch: { qty: 3 } });
    expect(s.lines[0].unitLabel).toBe("NOS");
    s = quoteReducer(s, { type: "UPDATE_LINE", id, patch: { unit: "MTR" } });
    expect(s.lines[0].unitLabel).toBe("MTR");
    s = quoteReducer(s, { type: "UPDATE_LINE", id, patch: { unit: "NOS", qty: 1 } });
    expect(s.lines[0].unitLabel).toBe("NO");
  });

  it("a quote issued as 1 NOS keeps printing NOS when opened or edited; Revise/Duplicate re-word it", () => {
    const old = {
      ...persistedQuote(makeInitialState(config)),
      lines: [
        {
          id: "a",
          isCustom: true,
          sectionId: "CUSTOM",
          category: "CUSTOM",
          description: "W",
          qty: 1,
          unit: "NOS",
          listPrice: 5,
          priceUnitBasis: "PER_PIECE",
          discountPct: 0,
          markupPct: 0,
          discPrice: 5,
          amount: 5,
          unitLabel: "NOS",
        } as LineItem,
      ],
    };
    let s = quoteReducer(makeInitialState(config), { type: "RESTORE", payload: old });
    expect(s.lines[0].unitLabel).toBe("NOS");
    s = quoteReducer(s, { type: "UPDATE_LINE", id: "a", patch: { description: "W2" } });
    expect(s.lines[0].unitLabel).toBe("NOS");
    s = quoteReducer(s, { type: "RELABEL_UNITS" });
    expect(s.lines[0].unitLabel).toBe("NO");
    expect(s.lines[0].discPrice).toBe(5);
  });

  it("a draft saved before labels existed prints its unit as it did", () => {
    const draft = persistedQuote(
      quoteReducer(makeInitialState(config), { type: "ADD_LINE", row: fitting, unit: "NOS", qty: 1 })
    );
    const { unitLabel: _drop, ...bare } = draft.lines[0];
    void _drop;
    const s = quoteReducer(makeInitialState(config), {
      type: "RESTORE",
      payload: { ...draft, lines: [bare as LineItem] },
    });
    expect(s.lines[0].unitLabel).toBe("NOS");
  });
});

describe("default terms for a new quote", () => {
  it("freight extra to your account, payment 100% advance", () => {
    const { terms } = makeInitialState(config);
    expect(resolvedFreight(terms)).toBe("EXTRA TO YOUR ACCOUNT");
    expect(resolvedPayment(terms)).toBe("100% ADVANCE ALONG WITH ORDER");
  });

  it("the same for every company", () => {
    for (const company of ["PPF", "RISHI", "PTEL"] as const) {
      const { terms } = quoteReducer(makeInitialState(config), { type: "SET_COMPANY", company });
      expect(resolvedFreight(terms)).toBe("EXTRA TO YOUR ACCOUNT");
      expect(resolvedPayment(terms)).toBe("100% ADVANCE ALONG WITH ORDER");
    }
  });
});
