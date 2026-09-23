// The rules for re-issuing an archived quote. The ones that matter most: every
// revision gets a number of its own (or it would collide on
// quotes_number_unique and overwrite nothing — the save fails), and the
// customer only ever sees "REVISED".
import { describe, it, expect } from "vitest";
import {
  isRevision,
  printedQuoteNumber,
  reviseQuote,
  revisionBase,
  revisionIndex,
} from "./revision";

const TODAY = "03.08.2026";

describe("isRevision / revisionBase / revisionIndex", () => {
  it("recognises REVISED and REVISED n, case-insensitively", () => {
    expect(isRevision("PPF /1/2026-27 REVISED")).toBe(true);
    expect(isRevision("PPF /1/2026-27 revised  ")).toBe(true);
    expect(isRevision("PPF /1/2026-27 REVISED 4")).toBe(true);
    expect(isRevision("PPF /1/2026-27")).toBe(false);
  });

  it("only matches the marker at the end", () => {
    expect(isRevision("REVISED SCOPE /7/2026-27")).toBe(false);
  });

  it("finds the original number and which revision this is", () => {
    expect(revisionBase("PPF /1/2026-27 REVISED 3")).toBe("PPF /1/2026-27");
    expect(revisionIndex("PPF /1/2026-27")).toBe(0);
    expect(revisionIndex("PPF /1/2026-27 REVISED")).toBe(1);
    expect(revisionIndex("PPF /1/2026-27 REVISED 3")).toBe(3);
  });

  it("works on the real archive's formats", () => {
    expect(revisionBase("PTEL 052/2026/27 REVISED")).toBe("PTEL 052/2026/27");
    expect(revisionBase("PPF/430/2026-27 REVISED")).toBe("PPF/430/2026-27");
  });
});

describe("reviseQuote", () => {
  it("first revision: marks the number and dates it today", () => {
    expect(reviseQuote("PPF /1/2026-27", TODAY)).toEqual({
      quoteNumber: "PPF /1/2026-27 REVISED",
      date: TODAY,
    });
  });

  it("revising a revision makes the next one, never the same number", () => {
    expect(reviseQuote("PPF /1/2026-27 REVISED", TODAY).quoteNumber).toBe(
      "PPF /1/2026-27 REVISED 2"
    );
    expect(reviseQuote("PPF /1/2026-27 REVISED 2", TODAY).quoteNumber).toBe(
      "PPF /1/2026-27 REVISED 3"
    );
  });

  it("five revisions in a row are five different numbers", () => {
    const seen = new Set<string>();
    let n = "PPF /1/2026-27";
    for (let i = 0; i < 5; i++) {
      n = reviseQuote(n, TODAY, [...seen]).quoteNumber;
      seen.add(n);
    }
    expect([...seen]).toEqual([
      "PPF /1/2026-27 REVISED",
      "PPF /1/2026-27 REVISED 2",
      "PPF /1/2026-27 REVISED 3",
      "PPF /1/2026-27 REVISED 4",
      "PPF /1/2026-27 REVISED 5",
    ]);
  });

  it("revising the original again skips revisions that already exist", () => {
    const taken = ["PPF /1/2026-27", "PPF /1/2026-27 REVISED", "PPF /1/2026-27 REVISED 2"];
    expect(reviseQuote("PPF /1/2026-27", TODAY, taken).quoteNumber).toBe(
      "PPF /1/2026-27 REVISED 3"
    );
    // …and so does revising an older revision.
    expect(reviseQuote("PPF /1/2026-27 REVISED", TODAY, taken).quoteNumber).toBe(
      "PPF /1/2026-27 REVISED 3"
    );
  });

  it("ignores other quotes whose numbers merely start the same way", () => {
    const taken = ["PPF /10/2026-27 REVISED 7"];
    expect(reviseQuote("PPF /1/2026-27", TODAY, taken).quoteNumber).toBe(
      "PPF /1/2026-27 REVISED"
    );
  });

  it("handles an unnumbered quote without a leading space", () => {
    expect(reviseQuote("", TODAY).quoteNumber).toBe("REVISED");
  });
});

describe("printedQuoteNumber", () => {
  it("shows every revision to the customer as plain REVISED", () => {
    expect(printedQuoteNumber("PPF /1/2026-27 REVISED 4")).toBe("PPF /1/2026-27 REVISED");
    expect(printedQuoteNumber("PPF /1/2026-27 REVISED")).toBe("PPF /1/2026-27 REVISED");
  });

  it("leaves other numbers as they are", () => {
    expect(printedQuoteNumber("PPF /1/2026-27")).toBe("PPF /1/2026-27");
    expect(printedQuoteNumber("REVISED SCOPE /7/2026-27")).toBe("REVISED SCOPE /7/2026-27");
  });
});
