import { describe, it, expect } from "vitest";
import {
  buildQuoteNumber,
  checkChosenNumber,
  companyLockedReason,
  fyStartYear,
  identityIsFinal,
  numberForRestoredDraft,
  numberMatchesCompany,
  parseQuoteNumber,
  retargetNumber,
} from "./quoteNumbering";

describe("reading a number", () => {
  it("splits prefix, sequence and year, in any spelling", () => {
    expect(parseQuoteNumber("RISHI/389/2026-27")).toMatchObject({ prefix: "RISHI", seq: 389, fy: "2026-27", revised: false });
    expect(parseQuoteNumber("PPF /224/2026-27 REVISED")).toMatchObject({ prefix: "PPF", seq: 224, revised: true });
    expect(parseQuoteNumber("PTEL / 67 / 2026 - 27")).toMatchObject({ prefix: "PTEL", seq: 67 });
    expect(parseQuoteNumber("RPPL/300/2026/27")).toMatchObject({ prefix: "RPPL", seq: 300 });
    expect(parseQuoteNumber("PTEL 052/2026/27")).toMatchObject({ prefix: "PTEL", seq: 52 });
  });

  it("an offline number has no plain sequence", () => {
    expect(parseQuoteNumber("RISHI/D3-1/2026-27")).toMatchObject({ offline: true, seq: null });
  });

  it("a bare number or nothing is not a number", () => {
    expect(parseQuoteNumber("")).toBeNull();
    expect(parseQuoteNumber("28")).toBeNull();
  });
});

describe("a number must fit its company", () => {
  it("each company owns its own prefix", () => {
    expect(numberMatchesCompany("PPF/557/2026-27", "PPF")).toBe(true);
    expect(numberMatchesCompany("RISHI/570/2026-27", "RISHI")).toBe(true);
    expect(numberMatchesCompany("PTEL/95/2026-27", "PTEL")).toBe(true);
  });

  it("the two real incidents: PPF/557 under RISHI, RISHI/570 under PTEL", () => {
    expect(numberMatchesCompany("PPF/557/2026-27", "RISHI")).toBe(false);
    expect(numberMatchesCompany("RISHI/570/2026-27", "PTEL")).toBe(false);
  });

  it("older Rishi numbers say RPPL and still count as Rishi's", () => {
    expect(numberMatchesCompany("RPPL/336/2026/27", "RISHI")).toBe(true);
    expect(numberMatchesCompany("RPPL/336/2026/27", "PPF")).toBe(false);
  });

  it("a revision and an offline number follow the same rule", () => {
    expect(numberMatchesCompany("PPF/557/2026-27 REVISED", "RISHI")).toBe(false);
    expect(numberMatchesCompany("RISHI/D3-1/2026-27", "RISHI")).toBe(true);
    expect(numberMatchesCompany("RISHI/D3-1/2026-27", "PPF")).toBe(false);
  });
});

describe("switching company on a quote nobody has been given yet", () => {
  it("a number the rep set follows the company", () => {
    expect(retargetNumber("PPF/587/2026-27", "PPF", "RISHI")).toBe("RISHI/587/2026-27");
    expect(retargetNumber("RISHI/386/2026-27", "RISHI", "PTEL")).toBe("PTEL/386/2026-27");
  });

  it("leaves an auto (blank) number alone", () => {
    expect(retargetNumber("", "PPF", "RISHI")).toBe("");
  });

  it("never rewrites a revision, an offline number or a number of another shape", () => {
    expect(retargetNumber("PPF/557/2026-27 REVISED", "PPF", "RISHI")).toBe("PPF/557/2026-27 REVISED");
    expect(retargetNumber("PPF/D3-1/2026-27", "PPF", "RISHI")).toBe("PPF/D3-1/2026-27");
    expect(retargetNumber("RPPL/309/2026/27", "PPF", "RISHI")).toBe("RPPL/309/2026/27");
  });

  it("building a number joins the parts", () => {
    expect(buildQuoteNumber("RISHI", 390, "2026-27")).toBe("RISHI/390/2026-27");
  });
});

describe("who may change a number", () => {
  const free = { savedQuoteId: null, queued: false, intent: null } as const;

  it("a new quote and a duplicate are free", () => {
    expect(identityIsFinal(free)).toBe(false);
    expect(identityIsFinal({ ...free, intent: "duplicate" })).toBe(false);
  });

  it("final once generated, queued offline, or revising", () => {
    expect(identityIsFinal({ ...free, savedQuoteId: "abc" })).toBe(true);
    expect(identityIsFinal({ ...free, queued: true })).toBe(true);
    expect(identityIsFinal({ ...free, intent: "revise" })).toBe(true);
    expect(identityIsFinal({ ...free, intent: "edit", savedQuoteId: "abc" })).toBe(true);
  });

  it("explains itself differently for a revision", () => {
    expect(companyLockedReason("revise")).toMatch(/revision/i);
    expect(companyLockedReason("edit")).toMatch(/saved quote/i);
  });
});

describe("a restored draft", () => {
  it("keeps a number that fits, drops one that doesn't", () => {
    expect(numberForRestoredDraft("PPF/587/2026-27", "PPF", { savedQuoteId: null })).toBe("PPF/587/2026-27");
    expect(numberForRestoredDraft("PPF/587/2026-27", "RISHI", { savedQuoteId: null })).toBe("");
    expect(numberForRestoredDraft("28", "PPF", { savedQuoteId: null })).toBe("");
  });

  it("never touches a quote that is already saved", () => {
    expect(numberForRestoredDraft("PPF/557/2026-27", "RISHI", { savedQuoteId: "abc" })).toBe("PPF/557/2026-27");
  });
});

describe("year as people write it", () => {
  it("reads the first year of any spelling", () => {
    for (const s of ["2026-27", "2026/27", "26-27", "26/27", "202627", "2026", "2026-2027"]) {
      expect(fyStartYear(s)).toBe(2026);
    }
    expect(fyStartYear(null)).toBeNull();
  });
});

describe("checking a number the rep chose", () => {
  const base = { company: "RISHI" as const, suggestedNumber: "RISHI/390/2026-27", sameSequence: [] as string[] };

  it("nothing typed means the next free number is taken", () => {
    expect(checkChosenNumber({ ...base, typedNumber: "" })).toEqual({ kind: "auto" });
  });

  it("the suggestion itself is fine", () => {
    expect(checkChosenNumber({ ...base, typedNumber: "RISHI/390/2026-27" })).toEqual({ kind: "ok" });
  });

  it("a jump ahead says how many numbers it skips; a big one is flagged", () => {
    expect(checkChosenNumber({ ...base, typedNumber: "RISHI/393/2026-27" })).toMatchObject({ kind: "skip", skipped: 3, big: false });
    expect(checkChosenNumber({ ...base, typedNumber: "RISHI/558/2026-27" })).toMatchObject({ kind: "skip", skipped: 168, big: true });
  });

  it("a number behind the next one fills a gap", () => {
    expect(checkChosenNumber({ ...base, typedNumber: "RISHI/389/2026-27" })).toMatchObject({ kind: "gap" });
  });

  it("a sequence already used is refused, whatever its spelling", () => {
    const r = checkChosenNumber({ ...base, typedNumber: "RISHI/380/2026-27", sameSequence: ["RISHI /380/2026-27"] });
    expect(r).toMatchObject({ kind: "used", usedBy: "RISHI /380/2026-27", seq: 380 });
  });

  it("a revision of that sequence counts as using it", () => {
    const r = checkChosenNumber({ ...base, typedNumber: "RISHI/380/2026-27", sameSequence: ["RISHI/380/2026-27 REVISED"] });
    expect(r.kind).toBe("used");
  });

  it("the same sequence in last year's series is not a clash", () => {
    const r = checkChosenNumber({ ...base, typedNumber: "RISHI/380/2026-27", sameSequence: ["RISHI/380/2025-26"] });
    expect(r.kind).not.toBe("used");
  });

  it("another company's number with the same digits is not a clash", () => {
    const r = checkChosenNumber({ ...base, typedNumber: "RISHI/380/2026-27", sameSequence: ["PPF/380/2026-27"] });
    expect(r.kind).not.toBe("used");
  });

  it("a number with another company's prefix is refused", () => {
    expect(checkChosenNumber({ ...base, typedNumber: "PPF/557/2026-27" })).toMatchObject({ kind: "mismatch", suggested: "RISHI/390/2026-27" });
  });

  it("rubbish is not a number", () => {
    expect(checkChosenNumber({ ...base, typedNumber: "abc" }).kind).toBe("invalid");
    expect(checkChosenNumber({ ...base, typedNumber: "RISHI/0/2026-27" }).kind).toBe("invalid");
  });
});
