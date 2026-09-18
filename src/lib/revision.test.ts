// The rules for re-issuing an archived quote. The one that matters most is that
// a second revision does NOT append a second marker — that would produce a
// duplicate quote number and fail on quotes_number_unique, losing the edits.
import { describe, it, expect } from "vitest";
import { canRevise, isRevision, reviseQuote, REVISED_MARKER } from "./revision";

const TODAY = "03.08.2026";

describe("isRevision", () => {
  it("recognises a marked quote number", () => {
    expect(isRevision("PPF /1/2026-27 REVISED")).toBe(true);
  });

  it("is case-insensitive and tolerates trailing space", () => {
    expect(isRevision("PPF /1/2026-27 revised  ")).toBe(true);
  });

  it("does not match an unmarked number", () => {
    expect(isRevision("PPF /1/2026-27")).toBe(false);
  });

  it("only matches the marker at the end, not anywhere in the string", () => {
    // A customer-facing number that merely mentions the word isn't a revision.
    expect(isRevision("REVISED SCOPE /7/2026-27")).toBe(false);
  });
});

describe("first revision", () => {
  it("marks the number, moves the date, and files it as a new record", () => {
    const r = reviseQuote("PPF /1/2026-27", TODAY);
    expect(r.quoteNumber).toBe(`PPF /1/2026-27 ${REVISED_MARKER}`);
    expect(r.date).toBe(TODAY);
    expect(r.detach).toBe(true);
  });

  it("handles an unnumbered quote without a leading space", () => {
    expect(reviseQuote("", TODAY).quoteNumber).toBe(REVISED_MARKER);
  });
});

describe("revising again", () => {
  it("updates only the date, leaving the number alone", () => {
    const once = reviseQuote("PPF /1/2026-27", TODAY);
    const twice = reviseQuote(once.quoteNumber, "10.08.2026");

    expect(twice.quoteNumber).toBe(once.quoteNumber);
    expect(twice.date).toBe("10.08.2026");
  });

  it("updates in place rather than spawning another record", () => {
    // Otherwise every re-revision inserts a duplicate-numbered row.
    expect(reviseQuote("PPF /1/2026-27 REVISED", TODAY).detach).toBe(false);
  });

  it("never stacks a second marker, however many times it runs", () => {
    let n = "PPF /1/2026-27";
    for (let i = 0; i < 5; i++) n = reviseQuote(n, TODAY).quoteNumber;
    expect(n).toBe(`PPF /1/2026-27 ${REVISED_MARKER}`);
  });

  it("normalises a lowercase marker rather than treating it as unmarked", () => {
    expect(reviseQuote("PPF /1/2026-27 revised", TODAY).quoteNumber).toBe(
      "PPF /1/2026-27 revised"
    );
  });
});

describe("canRevise", () => {
  it("is not offered for a quote dated today — changing it is just editing", () => {
    expect(canRevise(TODAY, TODAY)).toBe(false);
    expect(canRevise(` ${TODAY} `, TODAY)).toBe(false);
  });

  it("is offered for a quote from an earlier day", () => {
    expect(canRevise("01.08.2026", TODAY)).toBe(true);
  });

  it("stays on offer when the date is blank or unreadable", () => {
    expect(canRevise("", TODAY)).toBe(true);
  });
});
