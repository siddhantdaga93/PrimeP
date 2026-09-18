// The pure edges of the quote archive: what gets sent to save_quote, and how its
// reply is read.
//
// Deliberately no Supabase mocking. Whether the save is atomic is a property of
// the database function, not of this code, and a mocked PostgREST builder chain
// would only ever test the mock. That half is verified against the real database.
import { describe, it, expect } from "vitest";
import type { PersistedQuote } from "../state/quoteReducer";
import { makeInitialState } from "../state/quoteReducer";
import { loadSeed } from "../data/sheet";
import { toQuotePayload, parseSaveResult, QuoteConflictError } from "./quotePayload";

const { config, prices } = loadSeed();

function blank(): PersistedQuote {
  const { config: _c, ...rest } = makeInitialState(config);
  return rest;
}

const hdpe = prices.find((p) => p.category === "HDPE")!;

describe("toQuotePayload", () => {
  it("carries a signatory as an object, not a flattened string", () => {
    // The initial schema stored signatory as text; a migration changed it to
    // jsonb precisely so a "{custom}" choice plus its typed name survive a
    // round-trip. Flattening it would lose the distinction.
    const q = { ...blank(), signatory: { choice: "{custom}", custom: "R. SHARMA" } };
    const payload = toQuotePayload(q, "LALITHA");
    expect(payload.signatory).toEqual({ choice: "{custom}", custom: "R. SHARMA" });
  });

  it("distinguishes an absent category discount from an explicit zero", () => {
    // Absent means "blank" in the UI; 0 means a rep deliberately typed zero.
    // Collapsing them would change what a reopened quote shows.
    const absent = toQuotePayload(blank(), "LALITHA");
    expect(absent.discount_by_category).toEqual({});

    const explicitZero = toQuotePayload(
      { ...blank(), discountByCategory: { HDPE: 0 } },
      "LALITHA"
    );
    expect(explicitZero.discount_by_category).toEqual({ HDPE: 0 });
    expect(Object.keys(explicitZero.discount_by_category as object)).toContain("HDPE");
  });

  it("sends an absent odMM as null, not as a missing key", () => {
    const q: PersistedQuote = {
      ...blank(),
      lines: [
        {
          id: "l1",
          isCustom: false,
          sectionId: "HDPE||",
          category: "HDPE",
          description: "PE100 110MM",
          qty: 3,
          unit: "MTR",
          listPrice: 100,
          discountPct: 0,
          markupPct: 0,
          priceUnitBasis: hdpe.priceUnitBasis,
          odMM: undefined,
        },
      ],
    };
    const lines = toQuotePayload(q, "LALITHA").lines as Record<string, unknown>[];
    expect(lines[0].od_mm).toBeNull();
  });

  it("computes the stored totals rather than trusting a caller", () => {
    const q: PersistedQuote = {
      ...blank(),
      lines: [
        {
          id: "l1",
          isCustom: true,
          sectionId: "CUSTOM",
          category: "CUSTOM",
          description: "WIDGET",
          qty: 2,
          unit: "NOS",
          listPrice: 100,
          discountPct: 0,
          markupPct: 0,
          priceUnitBasis: "PER_PIECE",
        },
      ],
    };
    const payload = toQuotePayload(q, "LALITHA");
    expect(payload.sub_total).toBe(200);
    expect(Number(payload.grand_total)).toBeGreaterThan(200); // GST added
  });

  it("preserves line order, which the database turns into sort_order", () => {
    const line = (desc: string) => ({
      id: desc,
      isCustom: true,
      sectionId: "CUSTOM",
      category: "CUSTOM",
      description: desc,
      qty: 1,
      unit: "NOS" as const,
      listPrice: 1,
      discountPct: 0,
      markupPct: 0,
      priceUnitBasis: "PER_PIECE" as const,
    });
    const q: PersistedQuote = { ...blank(), lines: [line("C"), line("A"), line("B")] };
    const lines = toQuotePayload(q, "X").lines as Record<string, unknown>[];
    expect(lines.map((l) => l.description)).toEqual(["C", "A", "B"]);
  });
});

describe("parseSaveResult", () => {
  it("reads a successful save", () => {
    expect(
      parseSaveResult({ status: "ok", id: "abc", updated_at: "2026-07-30T11:00:00Z" })
    ).toEqual({ id: "abc", updatedAt: "2026-07-30T11:00:00Z" });
  });

  it("throws QuoteConflictError carrying who and when", () => {
    try {
      parseSaveResult({
        status: "conflict",
        id: "abc",
        updated_at: "2026-07-30T11:52:19Z",
        created_by: "RIYA",
      });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(QuoteConflictError);
      expect((err as QuoteConflictError).createdBy).toBe("RIYA");
      expect((err as QuoteConflictError).updatedAt).toBe("2026-07-30T11:52:19Z");
    }
  });

  it("treats anything unrecognised as an error, never a silent success", () => {
    // A save that quietly appears to succeed is the worst outcome here: the rep
    // would believe the quote is archived when it isn't.
    expect(() => parseSaveResult(null)).toThrow();
    expect(() => parseSaveResult({})).toThrow();
    expect(() => parseSaveResult({ status: "weird" })).toThrow();
    expect(() => parseSaveResult({ status: "ok" })).toThrow(); // ok but no id
    expect(() => parseSaveResult("ok")).toThrow();
  });
});
